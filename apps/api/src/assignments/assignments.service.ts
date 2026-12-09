import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import type { AuthUser } from '../auth/decorators';
import { chooseWaiter, type Cursor } from './assignment.logic';

interface Note {
  userId?: string;
  role?: 'MANAGER' | 'COUNTER';
  type: string;
  payload: Record<string, unknown>;
}

@Injectable()
export class AssignmentsService {
  constructor(private db: DbService) {}

  // ───────────────────────── automatic ─────────────────────────

  /** All assignment work for one restaurant is serialised by this lock, so counts are never stale. */
  private lock(c: PoolClient, restaurantId: string) {
    return c.query('select pg_advisory_xact_lock(hashtextextended($1::text, 0))', [restaurantId]);
  }

  /**
   * Called inside the transaction that opens a table session. Assigns the AVAILABLE waiter with the
   * lowest active workload (round-robin on ties). If nobody qualifies the session stays UNASSIGNED and
   * Manager + Counter are notified.
   */
  async autoAssign(c: PoolClient, restaurantId: string, tableId: string, sessionId: string): Promise<string | null> {
    await this.lock(c, restaurantId);
    const waiterId = await this.pick(c, restaurantId);
    if (!waiterId) {
      await this.notify(c, restaurantId, [
        { role: 'MANAGER', type: 'TABLE_UNASSIGNED', payload: { tableId, sessionId } },
        { role: 'COUNTER', type: 'TABLE_UNASSIGNED', payload: { tableId, sessionId } },
      ]);
      return null;
    }
    await this.insertAssignment(c, restaurantId, tableId, sessionId, waiterId, 'AUTOMATIC', null, null);
    await c.query(
      `update restaurant_assignment_state set last_assigned_waiter_id = $2, last_assigned_at = now() where restaurant_id = $1`,
      [restaurantId, waiterId],
    );
    await this.notify(c, restaurantId, [
      { userId: waiterId, type: 'TABLE_ASSIGNED', payload: { tableId, sessionId, method: 'AUTOMATIC' } },
      { role: 'MANAGER', type: 'TABLE_ASSIGNED', payload: { tableId, sessionId, waiterId, method: 'AUTOMATIC' } },
      { role: 'COUNTER', type: 'TABLE_ASSIGNED', payload: { tableId, sessionId, waiterId, method: 'AUTOMATIC' } },
    ]);
    return waiterId;
  }

  /** When a waiter becomes AVAILABLE, hand out any sessions that were left UNASSIGNED (oldest first). */
  async assignPending(c: PoolClient, restaurantId: string): Promise<number> {
    await this.lock(c, restaurantId);
    const open = await c.query(
      `select s.id, s.table_id from table_sessions s
        where s.restaurant_id = $1 and s.status = 'ACTIVE'
          and not exists (select 1 from waiter_assignments wa where wa.table_session_id = s.id and wa.status = 'ACTIVE')
        order by s.opened_at`,
      [restaurantId],
    );
    let n = 0;
    for (const s of open.rows) {
      if (await this.autoAssign(c, restaurantId, s.table_id, s.id)) n++;
      else break; // nobody left to take more
    }
    return n;
  }

  private async pick(c: PoolClient, restaurantId: string): Promise<string | null> {
    const rows = await c.query(
      `select u.id, u.created_at,
              (select count(*)::int from waiter_assignments wa
                 join table_sessions s on s.id = wa.table_session_id and s.status = 'ACTIVE'
                where wa.waiter_id = u.id and wa.restaurant_id = $1 and wa.status = 'ACTIVE') as load
         from users u join waiter_availability av on av.waiter_id = u.id
        where u.restaurant_id = $1 and u.role = 'WAITER' and u.is_active and av.status = 'AVAILABLE'`,
      [restaurantId],
    );
    const st = await c.query(
      `select u.id, u.created_at from restaurant_assignment_state s join users u on u.id = s.last_assigned_waiter_id
        where s.restaurant_id = $1`,
      [restaurantId],
    );
    const last: Cursor | null = st.rows[0] ? { id: st.rows[0].id, createdAt: new Date(st.rows[0].created_at).getTime() } : null;
    return chooseWaiter(
      rows.rows.map((r) => ({ id: r.id, createdAt: new Date(r.created_at).getTime(), load: r.load })),
      last,
    );
  }

  // ───────────────────────── manual ─────────────────────────

  /** Manual assign or reassign. Always wins over the automatic choice. Saved as MANUAL with the actor. */
  async manual(a: AuthUser, sessionId: string, waiterId: string, reason?: string) {
    return this.db.tx(async (c) => {
      await this.lock(c, a.restaurantId);

      const s = await c.query(
        `select id, table_id, status from table_sessions where id = $1 and restaurant_id = $2 for update`,
        [sessionId, a.restaurantId],
      );
      if (!s.rowCount) throw new NotFoundException('Table session not found');
      if (s.rows[0].status !== 'ACTIVE') throw new ConflictException('Session is closed');
      const tableId = s.rows[0].table_id as string;

      // Same-restaurant, active waiter account. Availability can be overridden by a manager.
      const w = await c.query(
        `select 1 from users where id = $1 and restaurant_id = $2 and role = 'WAITER' and is_active`,
        [waiterId, a.restaurantId],
      );
      if (!w.rowCount) throw new BadRequestException('Waiter not found or inactive');

      const cur = await c.query(
        `select id, waiter_id from waiter_assignments where table_session_id = $1 and status = 'ACTIVE' for update`,
        [sessionId],
      );
      const previous = (cur.rows[0]?.waiter_id as string | undefined) ?? null;
      if (previous === waiterId) throw new ConflictException('Table is already assigned to that waiter');

      if (cur.rowCount) {
        await c.query(`update waiter_assignments set status = 'REASSIGNED', ended_at = now() where id = $1`, [cur.rows[0].id]);
      }
      await this.insertAssignment(c, a.restaurantId, tableId, sessionId, waiterId, 'MANUAL', a.id, previous, reason);

      const notes: Note[] = [
        { userId: waiterId, type: 'TABLE_ASSIGNED', payload: { tableId, sessionId, method: 'MANUAL' } },
        { role: 'MANAGER', type: previous ? 'TABLE_REASSIGNED' : 'TABLE_ASSIGNED', payload: { tableId, sessionId, waiterId, previousWaiterId: previous, method: 'MANUAL' } },
        { role: 'COUNTER', type: previous ? 'TABLE_REASSIGNED' : 'TABLE_ASSIGNED', payload: { tableId, sessionId, waiterId, previousWaiterId: previous, method: 'MANUAL' } },
      ];
      if (previous) notes.push({ userId: previous, type: 'TABLE_REASSIGNED_AWAY', payload: { tableId, sessionId, toWaiterId: waiterId } });
      await this.notify(c, a.restaurantId, notes);

      return { sessionId, tableId, waiterId, previousWaiterId: previous, assignmentType: 'MANUAL' };
    });
  }

  // ───────────────────────── reads ─────────────────────────

  /** Workload is always COUNTED from live assignments, so it can never drift from the truth. */
  workload(restaurantId: string) {
    return this.db.query(
      `select u.id as "waiterId", u.full_name as "fullName", av.status as availability,
              count(s.id)::int as "activeTables",
              coalesce(json_agg(json_build_object('tableId', t.id, 'code', t.code, 'sessionId', s.id)
                                order by t.code) filter (where s.id is not null), '[]') as tables
         from users u
         join waiter_availability av on av.waiter_id = u.id
         left join waiter_assignments wa on wa.waiter_id = u.id and wa.restaurant_id = u.restaurant_id and wa.status = 'ACTIVE'
         left join table_sessions s on s.id = wa.table_session_id and s.status = 'ACTIVE'
         left join dining_tables t on t.id = s.table_id
        where u.restaurant_id = $1 and u.role = 'WAITER' and u.is_active
        group by u.id, av.status
        order by "activeTables", u.full_name`,
      [restaurantId],
    );
  }

  unassigned(restaurantId: string) {
    return this.db.query(
      `select s.id as "sessionId", t.id as "tableId", t.code, t.label, s.opened_at as "openedAt"
         from table_sessions s join dining_tables t on t.id = s.table_id
        where s.restaurant_id = $1 and s.status = 'ACTIVE'
          and not exists (select 1 from waiter_assignments wa where wa.table_session_id = s.id and wa.status = 'ACTIVE')
        order by s.opened_at`,
      [restaurantId],
    );
  }

  history(restaurantId: string, sessionId: string | undefined, limit: number) {
    return this.db.query(
      `select h.id, h.created_at as "createdAt", h.assignment_type as "assignmentType", h.reason,
              t.code as "tableCode", h.table_session_id as "sessionId",
              fw.full_name as "fromWaiter", tw.full_name as "toWaiter", au.full_name as "assignedBy"
         from assignment_history h
         join dining_tables t on t.id = h.table_id
         left join users fw on fw.id = h.from_waiter_id
         left join users tw on tw.id = h.to_waiter_id
         left join users au on au.id = h.actor_id
        where h.restaurant_id = $1 and ($2::uuid is null or h.table_session_id = $2::uuid)
        order by h.created_at desc, h.id desc limit $3`,
      [restaurantId, sessionId ?? null, limit],
    );
  }

  // ───────────────────────── helpers ─────────────────────────

  private async insertAssignment(
    c: PoolClient, restaurantId: string, tableId: string, sessionId: string, waiterId: string,
    type: 'MANUAL' | 'AUTOMATIC', assignedBy: string | null, from: string | null, reason?: string,
  ) {
    await c.query(
      `insert into waiter_assignments (restaurant_id, table_id, table_session_id, waiter_id, assignment_type, assigned_by)
       values ($1, $2, $3, $4, $5, $6)`,
      [restaurantId, tableId, sessionId, waiterId, type, assignedBy],
    );
    // History is append-only: nothing here is ever updated or deleted.
    await c.query(
      `insert into assignment_history (restaurant_id, table_id, table_session_id, from_waiter_id, to_waiter_id, assignment_type, actor_id, reason)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [restaurantId, tableId, sessionId, from, waiterId, type, assignedBy, reason ?? null],
    );
  }

  private async notify(c: PoolClient, restaurantId: string, notes: Note[]) {
    for (const n of notes) {
      await c.query(
        `insert into notifications (restaurant_id, recipient_user_id, recipient_role, type, payload)
         values ($1, $2, $3::user_role, $4, $5::jsonb)`,
        [restaurantId, n.userId ?? null, n.role ?? null, n.type, JSON.stringify(n.payload)],
      );
    }
  }
}
