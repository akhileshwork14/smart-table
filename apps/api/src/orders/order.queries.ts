/** Shared order read query. Callers append their own WHERE clause and `group by o.id, t.id`. */
export const ORDER_SELECT = `
  select o.id, o.order_no as "orderNo", o.status, o.priority,
         o.created_at as "createdAt", o.accepted_at as "acceptedAt", o.reject_reason as "rejectReason",
         t.id as "tableId", t.code as "tableCode", t.label as "tableLabel", o.table_session_id as "sessionId",
         coalesce(sum(oi.price_minor_snapshot * oi.quantity), 0)::int as "totalMinor",
         coalesce(json_agg(json_build_object(
           'id', oi.id, 'name', oi.name_snapshot, 'quantity', oi.quantity, 'priceMinor', oi.price_minor_snapshot,
           'status', oi.status, 'specialInstructions', oi.special_instructions)
           order by oi.name_snapshot) filter (where oi.id is not null), '[]') as items
    from orders o
    join dining_tables t on t.id = o.table_id and t.restaurant_id = o.restaurant_id
    left join order_items oi on oi.order_id = o.id and oi.restaurant_id = o.restaurant_id`;
