import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { DbService } from '../db/db.service';
import type { AuthUser } from '../auth/decorators';

/**
 * The only allowed item transitions. Who may perform each is declared on the controller (@Roles);
 * the "from" state is enforced here by a conditional UPDATE, so a stale or duplicate request cannot win twice.
 * Kitchen can never serve and a waiter can never start or ready: those roles are not accepted on those routes.
 */
const STEPS = {
  start: { from: 'ACCEPTED', to: 'PREPARING', set: 'started_by = $3, started_at = now()' },
  ready: { from: 'PREPARING', to: 'READY', set: 'ready_by = $3, ready_at = now()' },
  serve: { from: 'READY', to: 'SERVED', set: 'served_by = $3, served_at = now()' },
} as const;
export type StepName = keyof typeof STEPS;

@Injectable()
export class ItemsService {
  constructor(private db: DbService) {}

  async step(a: AuthUser, itemId: string, name: StepName) {
    const step = STEPS[name];
    return this.db.tx(async (c) => {
      const ref = await c.query(
        `select oi.order_id, o.table_session_id, o.table_id
           from order_items oi join orders o on o.id = oi.order_id and o.restaurant_id = oi.restaurant_id
          where oi.id = $1 and oi.restaurant_id = $2`,
        [itemId, a.restaurantId],
      );
      if (!ref.rowCount) throw new NotFoundException();
      const { order_id: orderId, table_session_id: sessionId, table_id: tableId } = ref.rows[0];

      // A waiter may only serve items on a table currently assigned to them.
      if (name === 'serve' && a.role === 'WAITER') {
        const mine = await c.query(
          `select 1 from waiter_assignments where table_session_id = $1 and waiter_id = $2 and restaurant_id = $3 and status = 'ACTIVE'`,
          [sessionId, a.id, a.restaurantId],
        );
        if (!mine.rowCount) throw new NotFoundException(); // not their table: same answer as "no such item"
      }

      // Serialise all item changes of one order so the derived order status is never computed from stale rows.
      await c.query('select 1 from orders where id = $1 for update', [orderId]);

      const upd = await c.query(
        `update order_items set status = $4::item_status, ${step.set}
          where id = $1 and restaurant_id = $2 and status = $5::item_status returning id`,
        [itemId, a.restaurantId, a.id, step.to, step.from],
      );
      if (!upd.rowCount) throw new ConflictException(`Item must be ${step.from} to be marked ${step.to}`);

      await c.query(
        `insert into food_preparation_status (restaurant_id, order_id, order_item_id, from_status, to_status, actor_id, actor_role)
         values ($1, $2, $3, $4::item_status, $5::item_status, $6, $7)`,
        [a.restaurantId, orderId, itemId, step.from, step.to, a.id, a.role],
      );

      const orderStatus = await this.recomputeOrder(c, orderId);
      const led = await this.recomputeLed(c, a.restaurantId, tableId, sessionId);

      const item = await c.query(
        `select id, name_snapshot as name, quantity, status, started_at as "startedAt", ready_at as "readyAt", served_at as "servedAt", served_by as "servedBy"
           from order_items where id = $1`,
        [itemId],
      );
      return { item: item.rows[0], orderId, orderStatus, led };
    });
  }

  /** Order status is DERIVED from its live items (rejected/cancelled ones ignored); it is never set by hand. */
  private async recomputeOrder(c: PoolClient, orderId: string): Promise<string | null> {
    const r = await c.query(
      `select case when count(*) = 0 then null
                   when bool_and(status = 'SERVED') then 'SERVED'
                   when bool_and(status in ('READY','SERVED')) then 'READY'
                   when bool_or(status in ('PREPARING','READY','SERVED')) then 'PREPARING'
                   else 'ACCEPTED' end as st
         from order_items where order_id = $1 and status not in ('REJECTED','CANCELLED')`,
      [orderId],
    );
    const st = r.rows[0].st as string | null;
    if (st) await c.query(`update orders set status = $2::order_status where id = $1`, [orderId, st]);
    return st;
  }

  /**
   * LED for the table's live session:
   *   any item READY            -> GREEN      (food waiting to be collected)
   *   else any item PREPARING   -> RED_BLINK
   *   else anything SERVED      -> GREEN      (stays green until the session closes or new food starts)
   *   else                      -> RED_SOLID
   */
  private async recomputeLed(c: PoolClient, restaurantId: string, tableId: string, sessionId: string): Promise<string> {
    const r = await c.query(
      `select case when bool_or(oi.status = 'READY') then 'GREEN'
                   when bool_or(oi.status = 'PREPARING') then 'RED_BLINK'
                   when bool_or(oi.status = 'SERVED') then 'GREEN'
                   else 'RED_SOLID' end as led
         from order_items oi join orders o on o.id = oi.order_id
        where o.table_session_id = $1 and o.restaurant_id = $2`,
      [sessionId, restaurantId],
    );
    const led = r.rows[0].led as string;
    await c.query(`update dining_tables set led = $3::led_state where id = $1 and restaurant_id = $2`, [tableId, restaurantId, led]);
    await c.query(`update iot_devices set led = $3::led_state where table_id = $1 and restaurant_id = $2`, [tableId, restaurantId, led]);
    return led;
  }
}
