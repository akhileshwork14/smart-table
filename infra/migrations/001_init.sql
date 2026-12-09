-- 001_init.sql : full schema. Every restaurant-owned row carries restaurant_id,
-- and cross-table references are composite (restaurant_id, id) so data can never
-- link across restaurants.
create extension if not exists pgcrypto;

create type user_role as enum ('COUNTER','MANAGER','WAITER','KITCHEN');
create type waiter_status as enum ('AVAILABLE','BUSY','ON_BREAK','OFFLINE');
create type table_state as enum ('AVAILABLE','OCCUPIED','RESERVED');
create type session_status as enum ('ACTIVE','COMPLETED','CANCELLED','CLOSED');
create type assignment_type as enum ('MANUAL','AUTOMATIC');
create type assignment_status as enum ('ACTIVE','REASSIGNED','ENDED');
create type item_status as enum ('PENDING_ACCEPTANCE','ACCEPTED','PREPARING','READY','SERVED','REJECTED','CANCELLED');
create type order_status as enum ('PENDING_ACCEPTANCE','ACCEPTED','PREPARING','READY','SERVED','REJECTED','CANCELLED');
create type payment_status as enum ('PENDING','COMPLETED','FAILED','REFUNDED');
create type payment_method as enum ('CASH','CARD','UPI','ONLINE');
create type led_state as enum ('RED_SOLID','RED_BLINK','GREEN');
create type call_status as enum ('OPEN','COMPLETED');

create table restaurants (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','SUSPENDED')),
  created_at timestamptz not null default now()
);

create table users (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id),
  role user_role not null,
  username text not null,
  full_name text not null,
  password_hash text not null,
  is_active boolean not null default true,
  permissions jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (restaurant_id, id)
);
create unique index users_username_uq on users (restaurant_id, lower(username));
-- exactly one COUNTER (owner) account per restaurant
create unique index users_one_counter_uq on users (restaurant_id) where role = 'COUNTER';

create table refresh_tokens (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  user_id uuid not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (restaurant_id, user_id) references users (restaurant_id, id)
);
create index refresh_tokens_user_idx on refresh_tokens (user_id);

create table waiter_availability (
  waiter_id uuid primary key,
  restaurant_id uuid not null,
  status waiter_status not null default 'OFFLINE',
  updated_at timestamptz not null default now(),
  foreign key (restaurant_id, waiter_id) references users (restaurant_id, id)
);

create table restaurant_assignment_state (
  restaurant_id uuid primary key references restaurants(id),
  last_assigned_waiter_id uuid,
  last_assigned_at timestamptz
);

create table restaurant_settings (
  restaurant_id uuid primary key references restaurants(id),
  waiter_can_accept_orders boolean not null default false,
  manager_can_edit_menu boolean not null default false,
  require_reject_reason boolean not null default true,
  default_prep_target_minutes int not null default 15,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id),
  code text not null,
  label text not null,
  capacity int not null default 4,
  state table_state not null default 'AVAILABLE',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, id),
  unique (restaurant_id, code)
);

create table table_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  table_id uuid not null,
  status session_status not null default 'ACTIVE',
  session_token_hash text,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  unique (restaurant_id, id),
  foreign key (restaurant_id, table_id) references dining_tables (restaurant_id, id)
);
-- only one live session per table
create unique index table_sessions_one_active_uq on table_sessions (table_id) where status = 'ACTIVE';

create table waiter_assignments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  table_id uuid not null,
  table_session_id uuid not null,
  waiter_id uuid not null,
  assignment_type assignment_type not null,
  assigned_by uuid,               -- null for AUTOMATIC
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  status assignment_status not null default 'ACTIVE',
  foreign key (restaurant_id, table_id) references dining_tables (restaurant_id, id),
  foreign key (restaurant_id, table_session_id) references table_sessions (restaurant_id, id),
  foreign key (restaurant_id, waiter_id) references users (restaurant_id, id),
  foreign key (restaurant_id, assigned_by) references users (restaurant_id, id)
);
-- a session can never be counted twice: one ACTIVE assignment per session
create unique index waiter_assignments_one_active_uq on waiter_assignments (table_session_id) where status = 'ACTIVE';
create index waiter_assignments_waiter_idx on waiter_assignments (waiter_id) where status = 'ACTIVE';

create table assignment_history (  -- append-only audit
  id bigserial primary key,
  restaurant_id uuid not null references restaurants(id),
  table_id uuid not null,
  table_session_id uuid not null,
  from_waiter_id uuid,
  to_waiter_id uuid,
  assignment_type assignment_type not null,
  actor_id uuid,
  reason text,
  created_at timestamptz not null default now()
);

create table menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id),
  name text not null,
  sort_order int not null default 0,
  is_active boolean not null default true,
  unique (restaurant_id, id)
);

create table menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  category_id uuid not null,
  name text not null,
  description text,
  price_minor int not null check (price_minor >= 0),
  prep_target_minutes int not null default 15,
  is_active boolean not null default true,
  sort_order int not null default 0,
  unique (restaurant_id, id),
  foreign key (restaurant_id, category_id) references menu_categories (restaurant_id, id)
);

create table orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  order_no bigint generated always as identity,
  table_id uuid not null,
  table_session_id uuid not null,
  status order_status not null default 'PENDING_ACCEPTANCE',
  priority int not null default 0,
  accepted_by uuid,
  accepted_at timestamptz,
  sent_to_kitchen_at timestamptz,
  rejected_by uuid,
  rejected_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now(),
  unique (restaurant_id, id),
  foreign key (restaurant_id, table_id) references dining_tables (restaurant_id, id),
  foreign key (restaurant_id, table_session_id) references table_sessions (restaurant_id, id)
);
create index orders_session_idx on orders (table_session_id);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  order_id uuid not null,
  menu_item_id uuid not null,
  name_snapshot text not null,
  price_minor_snapshot int not null,
  quantity int not null check (quantity > 0),
  special_instructions text,
  status item_status not null default 'PENDING_ACCEPTANCE',
  prep_target_minutes int not null default 15,
  started_by uuid, started_at timestamptz,
  ready_by uuid, ready_at timestamptz,
  served_by uuid, served_at timestamptz,
  unique (restaurant_id, id),
  foreign key (restaurant_id, order_id) references orders (restaurant_id, id),
  foreign key (restaurant_id, menu_item_id) references menu_items (restaurant_id, id)
);
create index order_items_order_idx on order_items (order_id);

create table food_preparation_status (  -- append-only item status transitions
  id bigserial primary key,
  restaurant_id uuid not null references restaurants(id),
  order_id uuid not null,
  order_item_id uuid not null,
  from_status item_status,
  to_status item_status not null,
  actor_id uuid,
  actor_role text,
  created_at timestamptz not null default now()
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  table_session_id uuid not null,
  amount_minor int not null check (amount_minor >= 0),
  method payment_method,
  status payment_status not null default 'PENDING',
  recorded_by uuid,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  foreign key (restaurant_id, table_session_id) references table_sessions (restaurant_id, id)
);

create table waiter_calls (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  table_id uuid not null,
  table_session_id uuid,
  waiter_id uuid,
  source text not null check (source in ('CUSTOMER','DEVICE')),
  status call_status not null default 'OPEN',
  created_at timestamptz not null default now(),
  completed_by uuid,
  completed_at timestamptz,
  foreign key (restaurant_id, table_id) references dining_tables (restaurant_id, id)
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id),
  recipient_user_id uuid,
  recipient_role user_role,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on notifications (restaurant_id, recipient_user_id, created_at desc);

create table iot_devices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  table_id uuid not null,
  credential_hash text not null,
  firmware_version text,
  led led_state not null default 'RED_SOLID',
  last_seen_at timestamptz,
  is_active boolean not null default true,
  unique (table_id),
  foreign key (restaurant_id, table_id) references dining_tables (restaurant_id, id)
);

create table activity_logs (
  id bigserial primary key,
  restaurant_id uuid references restaurants(id),
  actor_id uuid,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_restaurant_idx on activity_logs (restaurant_id, created_at desc);
