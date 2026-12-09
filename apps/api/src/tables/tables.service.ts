import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateTableDto, UpdateTableDto } from '@smart-table/shared';
import { DbService } from '../db/db.service';
import type { AuthUser } from '../auth/decorators';

const COLS = `t.id, t.code, t.label, t.capacity, t.state, t.led, t.is_active as "isActive"`;

@Injectable()
export class TablesService {
  constructor(private db: DbService) {}

  async create(actor: AuthUser, dto: CreateTableDto) {
    try {
      const r = await this.db.query(
        `insert into dining_tables (restaurant_id, code, label, capacity) values ($1, $2, $3, $4)
         returning id, code, label, capacity, state, is_active as "isActive"`,
        [actor.restaurantId, dto.code, dto.label, dto.capacity],
      );
      return r[0];
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Table code already exists');
      throw e;
    }
  }

  async update(actor: AuthUser, id: string, dto: UpdateTableDto) {
    const r = await this.db.query(
      `update dining_tables set
          label = coalesce($3, label), capacity = coalesce($4, capacity),
          is_active = coalesce($5, is_active), state = coalesce($6::table_state, state)
        where id = $1 and restaurant_id = $2
          -- a table with a live session cannot be deactivated or manually re-stated
          and not exists (select 1 from table_sessions s where s.table_id = dining_tables.id and s.status = 'ACTIVE')
        returning id, code, label, capacity, state, is_active as "isActive"`,
      [id, actor.restaurantId, dto.label ?? null, dto.capacity ?? null, dto.isActive ?? null, dto.state ?? null],
    );
    if (!r.length) throw new NotFoundException('Table not found, or it has an active session');
    return r[0];
  }

  /** Counter prints this as the table's QR code: `<customer-web>/t/<restaurantCode>/<qrToken>`. */
  async qr(actor: AuthUser, id: string) {
    const r = await this.db.query(
      `select t.qr_token as "qrToken", r.code as "restaurantCode", t.label
         from dining_tables t join restaurants r on r.id = t.restaurant_id
        where t.id = $1 and t.restaurant_id = $2`,
      [id, actor.restaurantId],
    );
    if (!r.length) throw new NotFoundException();
    return { ...r[0], path: `/t/${r[0].restaurantCode}/${r[0].qrToken}` };
  }

  /**
   * COUNTER / MANAGER: every table in their restaurant.
   * WAITER: only tables with an ACTIVE assignment to them. Enforced in SQL, not in the UI.
   */
  list(actor: AuthUser) {
    if (actor.role === 'WAITER') {
      return this.db.query(
        `select ${COLS}, s.id as "sessionId", wa.assignment_type as "assignmentType", wa.assigned_at as "assignedAt"
           from waiter_assignments wa
           join dining_tables t on t.id = wa.table_id and t.restaurant_id = wa.restaurant_id
           join table_sessions s on s.id = wa.table_session_id and s.status = 'ACTIVE'
          where wa.restaurant_id = $1 and wa.waiter_id = $2 and wa.status = 'ACTIVE'
          order by t.code`,
        [actor.restaurantId, actor.id],
      );
    }
    return this.db.query(
      `select ${COLS}, s.id as "sessionId", wa.waiter_id as "waiterId", wa.assignment_type as "assignmentType"
         from dining_tables t
         left join table_sessions s on s.table_id = t.id and s.status = 'ACTIVE'
         left join waiter_assignments wa on wa.table_session_id = s.id and wa.status = 'ACTIVE'
        where t.restaurant_id = $1
        order by t.code`,
      [actor.restaurantId],
    );
  }
}
