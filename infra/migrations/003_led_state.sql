-- 003: table LED state (computed by the backend, published to the IoT device in Phase 9) + queue index.
alter table dining_tables add column led led_state not null default 'RED_SOLID';
create index order_items_restaurant_status_idx on order_items (restaurant_id, status);
