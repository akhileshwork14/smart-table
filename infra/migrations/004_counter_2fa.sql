-- 004: Counter two-factor login (email OTP), failed-attempt lockout, and captcha.

alter table users add column email text;

-- Failed-attempt counter keyed by "restaurantCode|username". Keyed by the typed name (not the user id) so an
-- unknown username behaves exactly like a real one and accounts cannot be enumerated.
create table login_attempts (
  key text primary key,
  failures int not null default 0,
  last_failure_at timestamptz,
  locked_until timestamptz
);

-- One row per in-progress Counter login. Created only after the password is correct. Holds no tokens.
create table login_challenges (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id),
  user_id uuid not null references users(id),
  attempt_key text not null,
  otp_hash text,
  otp_expires_at timestamptz,
  otp_sent_count int not null default 0,
  last_sent_at timestamptz,
  otp_failures int not null default 0,
  ip text,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);
create index login_challenges_user_idx on login_challenges (user_id);

-- Single-use captchas. Only a keyed hash of the answer is stored.
create table captchas (
  id uuid primary key default gen_random_uuid(),
  answer_hash text not null,
  expires_at timestamptz not null,
  used_at timestamptz
);

-- Same lockdown as migration 002: no access through Supabase's Data API.
alter table login_attempts enable row level security;
alter table login_challenges enable row level security;
alter table captchas enable row level security;
