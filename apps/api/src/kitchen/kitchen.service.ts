import { Injectable } from '@nestjs/common';
import { DbService } from '../db/db.service';

@Injectable()
export class KitchenService {
  constructor(private db: DbService) {}

  /**
   * One row per food item of ACCEPTED orders (pending orders never reach the kitchen).
   * delayed = still ACCEPTED/PREPARING and older than its preparation target.
   */
  queue(restaurantId: string, section?: string) {
    return this.db.query(
      `select * from (
         select oi.id as "itemId", o.id as "orderId", o.order_no as "orderNo", o.priority,
                t.code as "tableCode", t.label as "tableLabel",
                oi.name_snapshot as name, oi.quantity, oi.special_instructions as "specialInstructions", oi.status,
                o.accepted_at as "acceptedAt", o.sent_to_kitchen_at as "sentToKitchenAt",
                oi.prep_target_minutes as "prepTargetMinutes",
                oi.started_at as "startedAt", oi.ready_at as "readyAt", oi.served_at as "servedAt",
                floor(extract(epoch from (coalesce(oi.ready_at, now()) - o.sent_to_kitchen_at)))::int as "elapsedSeconds",
                (oi.status in ('ACCEPTED','PREPARING')
                  and now() - o.sent_to_kitchen_at > make_interval(mins => oi.prep_target_minutes)) as "isDelayed"
           from order_items oi
           join orders o on o.id = oi.order_id and o.restaurant_id = oi.restaurant_id
           join dining_tables t on t.id = o.table_id and t.restaurant_id = o.restaurant_id
          where oi.restaurant_id = $1 and o.sent_to_kitchen_at is not null
            and (oi.status in ('ACCEPTED','PREPARING','READY')
                 or (oi.status = 'SERVED' and oi.served_at > now() - interval '2 hours'))
       ) q
       where $2::text is null
          or ($2 = 'new' and q.status = 'ACCEPTED')
          or ($2 = 'preparing' and q.status = 'PREPARING')
          or ($2 = 'ready' and q.status = 'READY')
          or ($2 = 'served' and q.status = 'SERVED')
          or ($2 = 'delayed' and q."isDelayed")
       order by q.priority desc, q."sentToKitchenAt" asc, q.name`,
      [restaurantId, section ?? null],
    );
  }
}
