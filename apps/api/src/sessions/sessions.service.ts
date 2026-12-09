import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../db/db.service';
import type { AuthUser } from '../auth/decorators';

@Injectable()
export class SessionsService {
  constructor(private db: DbService) {}

  /** Ends a table session: customer token dies, assignment ends (workload drops), table becomes AVAILABLE. */
  async close(a: AuthUser, sessionId: string) {
    return this.db.tx(async (c) => {
      const s = await c.query(
        `select id, table_id, status from table_sessions where id = $1 and restaurant_id = $2 for update`,
        [sessionId, a.restaurantId],
      );
      if (!s.rowCount) throw new NotFoundException();
      if (s.rows[0].status !== 'ACTIVE') throw new ConflictException('Session is already closed');

      const busy = await c.query(
        `select 1 from order_items oi join orders o on o.id = oi.order_id
          where o.table_session_id = $1 and oi.status in ('ACCEPTED','PREPARING','READY') limit 1`,
        [sessionId],
      );
      if (busy.rowCount) throw new ConflictException('Food is still in progress; serve or cancel it before closing the table');

      // Orders nobody accepted yet are cancelled with the session.
      await c.query(
        `update order_items set status = 'CANCELLED' where status = 'PENDING_ACCEPTANCE'
            and order_id in (select id from orders where table_session_id = $1)`,
        [sessionId],
      );
      await c.query(`update orders set status = 'CANCELLED' where table_session_id = $1 and status = 'PENDING_ACCEPTANCE'`, [sessionId]);
      await c.query(
        `update waiter_assignments set status = 'ENDED', ended_at = now() where table_session_id = $1 and status = 'ACTIVE'`,
        [sessionId],
      );
      await c.query(`update table_sessions set status = 'COMPLETED', closed_at = now() where id = $1`, [sessionId]);
      await c.query(`update dining_tables set state = 'AVAILABLE', led = 'RED_SOLID' where id = $1`, [s.rows[0].table_id]);
      await c.query(`update iot_devices set led = 'RED_SOLID' where table_id = $1 and restaurant_id = $2`, [s.rows[0].table_id, a.restaurantId]);
      await c.query(
        `insert into activity_logs (restaurant_id, actor_id, action, entity, entity_id) values ($1, $2, 'session.closed', 'table_session', $3)`,
        [a.restaurantId, a.id, sessionId],
      );
      return { id: sessionId, status: 'COMPLETED' };
    });
  }
}
