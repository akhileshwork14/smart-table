-- 001 declares orders.status default PENDING_ACCEPTANCE. This database had default READY,
-- so a new order skipped acceptance and the kitchen flow could not start.
alter table orders alter column status set default 'PENDING_ACCEPTANCE';
