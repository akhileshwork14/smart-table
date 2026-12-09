import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import type { AuthUser } from '../auth/decorators';
import { ORDER_SELECT } from './order.queries';

@Injectable()
export class OrdersService {
  constructor(private db: DbService) {}

  /** COUNTER/MANAGER: all orders. WAITER: only orders of sessions actively assigned to them (SQL-enforced). */
  list(a: AuthUser, status?: string) {
    const params: unknown[] = [a.restaurantId, status ?? null];
    let waiterClause = '';
    if (a.role === 'WAITER') {
      params.push(a.id);
      waiterClause = `and exists (select 1 from waiter_assignments wa
                                   where wa.table_session_id = o.table_session_id and wa.status = 'ACTIVE' and wa.waiter_id = $3)`;
    }
    return this.db.query(
      `${ORDER_SELECT}
        where o.restaurant_id = $1 and ($2::order_status is null or o.status = $2::order_status) ${waiterClause}
        group by o.id, t.id order by o.created_at desc limit 200`,
      params,
    );
  }

  async accept(a: AuthUser, orderId: string) {
    return this.db.tx(async (c) => {
      if (a.role === 'WAITER') await this.assertWaiterMayAccept(c, a, orderId);
      const upd = await c.query(
        // The status condition makes acceptance atomic: only one concurrent request can win.
        `update orders set status = 'ACCEPTED', accepted_by = $3, accepted_at = now(), sent_to_kitchen_at = now()
          where id = $1 and restaurant_id = $2 and status = 'PENDING_ACCEPTANCE' returning id`,
        [orderId, a.restaurantId, a.id],
      );
      if (!upd.rowCount) await this.explainNoUpdate(c, a, orderId);
      await this.moveItems(c, a, orderId, 'ACCEPTED');
      return this.one(c, a, orderId);
    });
  }

  async reject(a: AuthUser, orderId: string, reason: string) {
    return this.db.tx(async (c) => {
      const upd = await c.query(
        `update orders set status = 'REJECTED', rejected_by = $3, rejected_at = now(), reject_reason = $4
          where id = $1 and restaurant_id = $2 and status = 'PENDING_ACCEPTANCE' returning id`,
        [orderId, a.restaurantId, a.id, reason],
      );
      if (!upd.rowCount) await this.explainNoUpdate(c, a, orderId);
      await this.moveItems(c, a, orderId, 'REJECTED');
      return this.one(c, a, orderId);
    });
  }

  private async assertWaiterMayAccept(c: PoolClient, a: AuthUser, orderId: string) {
    const assigned = await c.query(
      `select 1 from orders o join waiter_assignments wa
         on wa.table_session_id = o.table_session_id and wa.status = 'ACTIVE' and wa.waiter_id = $3
        where o.id = $1 and o.restaurant_id = $2`,
      [orderId, a.restaurantId, a.id],
    );
    if (!assigned.rowCount) throw new NotFoundException(); // not their table: indistinguishable from "no such order"
    const s = await c.query('select waiter_can_accept_orders as ok from restaurant_settings where restaurant_id = $1', [a.restaurantId]);
    if (!s.rows[0]?.ok) throw new ForbiddenException('Waiters are not allowed to accept orders in this restaurant');
  }

  private async explainNoUpdate(c: PoolClient, a: AuthUser, orderId: string): Promise<never> {
    const e = await c.query('select 1 from orders where id = $1 and restaurant_id = $2', [orderId, a.restaurantId]);
    if (!e.rowCount) throw new NotFoundException();
    throw new ConflictException('Order was already accepted or rejected');
  }

  /** Moves every still-pending item and writes the audit trail rows in the same transaction. */
  private async moveItems(c: PoolClient, a: AuthUser, orderId: string, to: 'ACCEPTED' | 'REJECTED') {
    await c.query(
      `insert into food_preparation_status (restaurant_id, order_id, order_item_id, from_status, to_status, actor_id, actor_role)
       select restaurant_id, order_id, id, 'PENDING_ACCEPTANCE'::item_status, $3::item_status, $4::uuid, $5::text
         from order_items where order_id = $1 and restaurant_id = $2 and status = 'PENDING_ACCEPTANCE'`,
      [orderId, a.restaurantId, to, a.id, a.role],
    );
    await c.query(
      `update order_items set status = $3::item_status where order_id = $1 and restaurant_id = $2 and status = 'PENDING_ACCEPTANCE'`,
      [orderId, a.restaurantId, to],
    );
    await c.query(
      `insert into activity_logs (restaurant_id, actor_id, action, entity, entity_id) values ($1, $2, $3, 'order', $4)`,
      [a.restaurantId, a.id, to === 'ACCEPTED' ? 'order.accepted' : 'order.rejected', orderId],
    );
  }

  private async one(c: PoolClient, a: AuthUser, orderId: string) {
    const r = await c.query(`${ORDER_SELECT} where o.id = $1 and o.restaurant_id = $2 group by o.id, t.id`, [orderId, a.restaurantId]);
    return r.rows[0];
  }
}
