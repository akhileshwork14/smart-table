# Smart Table: Restaurant IoT Management System

Monorepo (pnpm + Turborepo). Current status: **Phase 0 and Phase 1** complete (see Roadmap).

## Layout

```
apps/api              NestJS backend (auth, users, tables, menu, orders, kitchen, assignment, settings)
apps/counter-desktop  Electron + React Counter app for Windows and macOS (see its README)
packages/shared       Enums and zod schemas shared by every app
infra/                docker-compose (Postgres, Redis, EMQX), SQL migrations, migrate.mjs
```

Later phases add `apps/counter-desktop`, `apps/staff-mobile`, `apps/kitchen-web`, `apps/customer-web` and `firmware/`.

## Run locally

```bash
cp .env.example .env            # then set strong secrets: openssl rand -base64 48
docker compose -f infra/docker-compose.yml up -d
pnpm install
pnpm build
pnpm migrate                    # needs DATABASE_URL in your shell, e.g. node --env-file=.env infra/migrate.mjs
pnpm --filter @smart-table/api start
```

## Onboard a restaurant

```bash
curl -X POST localhost:3000/v1/platform/restaurants \
  -H "x-platform-key: $PLATFORM_ADMIN_KEY" -H "content-type: application/json" \
  -d '{"code":"spice-garden","name":"Spice Garden",
       "counter":{"username":"owner","fullName":"Owner","password":"a-long-password-123"}}'
```

## Using Supabase as the database

The backend talks to Postgres directly with a connection string. The publishable (anon) key is not used
and not needed. Migration `002` enables RLS with no policies on every table, so the Supabase Data API
cannot read or write any of this data with that key.

1. Supabase Dashboard > **Connect** > copy the **Session pooler** string (port 5432, works on IPv4 and
   supports the locks Phase 4 needs). Do not use the transaction pooler (port 6543).
2. Put it in your local `.env` as `DATABASE_URL`, with `DATABASE_SSL=true`. Never commit `.env` or paste the password in chat.
3. `node --env-file=.env infra/migrate.mjs` applies 001 and 002 to the Supabase database.
4. Use one Supabase project for development and a separate one for production.

## Phase 2 API (menu, customer QR, orders)

| Endpoint | Who |
|---|---|
| `GET /v1/menu` | COUNTER, MANAGER (includes inactive) |
| `POST/PATCH /v1/menu/categories`, `/v1/menu/items` | COUNTER |
| `GET /v1/tables/:id/qr` | COUNTER (returns the QR path `/t/<restaurantCode>/<qrToken>`) |
| `POST /v1/public/sessions` `{restaurantCode, qrToken}` | customer scan; returns a session token |
| `GET /v1/public/menu`, `POST/GET /v1/public/orders` | customer (session token) |
| `GET /v1/orders?status=` | COUNTER, MANAGER; WAITER sees only assigned tables |
| `POST /v1/orders/:id/accept` | COUNTER, MANAGER; WAITER only if enabled and assigned |
| `POST /v1/orders/:id/reject` `{reason}` | COUNTER, MANAGER |
| `POST /v1/sessions/:id/close` | COUNTER, MANAGER |

## Phase 3 API (kitchen and serving workflow)

| Endpoint | Who | Transition |
|---|---|---|
| `POST /v1/order-items/:id/start` | KITCHEN only | ACCEPTED to PREPARING |
| `POST /v1/order-items/:id/ready` | KITCHEN only | PREPARING to READY |
| `POST /v1/order-items/:id/serve` | assigned WAITER; COUNTER/MANAGER override | READY to SERVED |
| `GET /v1/kitchen/queue?section=new\|preparing\|ready\|served\|delayed` | KITCHEN, COUNTER, MANAGER | read-only |

- Each transition is one conditional UPDATE, so a duplicate or stale tap changes nothing and returns 409.
- `servedBy/servedAt` (and started/ready equivalents) are stored on the item, and every change is appended to `food_preparation_status`.
- Order status is derived from its items: all SERVED gives SERVED, all READY/SERVED gives READY, otherwise PREPARING or ACCEPTED. One item never changes another.
- Table LED (`led` on the table): any item READY gives GREEN; else any PREPARING gives RED_BLINK; else anything served gives GREEN (stays green); else RED_SOLID. Closing the session resets it to RED_SOLID.
- Realtime push (waiter "MARK SERVED" alerts, customer "Your food is ready!") arrives in Phase 5. Until then clients fetch `GET /v1/public/orders` or `GET /v1/orders`.

## Phase 4 API (waiter assignment)

| Endpoint | Who |
|---|---|
| `POST /v1/assignments/manual` `{sessionId, waiterId, reason?}` | COUNTER, MANAGER (assigns an unassigned table or reassigns an assigned one) |
| `GET /v1/assignments/workload` | COUNTER, MANAGER |
| `GET /v1/assignments/unassigned` | COUNTER, MANAGER |
| `GET /v1/assignments/history?sessionId=&limit=` | COUNTER, MANAGER |
| `PATCH /v1/me/availability` | WAITER (becoming AVAILABLE also picks up unassigned tables) |

- Automatic assignment runs inside the same transaction that opens the table session (QR scan). It picks the AVAILABLE waiter with the fewest active tables; ties rotate round-robin using `restaurant_assignment_state`.
- All assignment work for a restaurant takes `pg_advisory_xact_lock(restaurant)`, so two simultaneous scans or a scan plus a manual change never use stale counts. Locks are per restaurant and never cross restaurants.
- No available waiter: the session stays UNASSIGNED, and MANAGER and COUNTER get a `TABLE_UNASSIGNED` notification row.
- Manual assignment always wins: the old assignment is ended as REASSIGNED, a new MANUAL one is created with the actor, and both waiters plus Manager/Counter get notification rows. A manager may assign a waiter who is BUSY, ON_BREAK or OFFLINE; the account just has to be active.
- Workload is counted from live assignments each time, never stored, so it cannot drift. Closing a table ends its assignment.
- Notifications are saved in the `notifications` table now; live delivery and push arrive in Phase 5.
- Waiters now see their tables and orders: `GET /v1/tables` and `GET /v1/orders` return only what is assigned to them.

## Dummy data and automated API check (development only)

With the API running locally (`pnpm --filter @smart-table/api start`) and `.env` filled in:

```bash
cd apps/api
pnpm seed       # demo restaurant: owner, manager, 3 waiters, kitchen, 6 tables, 8 menu items, QR links
pnpm test:api   # ~100 checks across every phase, on a throw-away restaurant, prints PASS/FAIL
```

Logins from `pnpm seed` (all passwords `Demo@12345678`, restaurant code `demo`):
counter `owner` via `/auth/counter/login`; `manager1`, `waiter1-3` via `/auth/staff/login`; `kitchen1` via `/auth/kitchen/login`.

The script refuses to run against a non-local API unless `ALLOW_REMOTE=true`. Do not seed a production database.
The seed password is public, so never use these accounts outside development.
If you point the API at your Supabase development project, the data goes there.

## Auth

| Endpoint | Roles accepted |
|---|---|
| `POST /v1/auth/counter/login` | COUNTER only, step 1 of 3 (password). Returns a challenge and captcha, no tokens |
| `POST /v1/auth/counter/otp/send` | step 2: captcha answer, then a 6-digit code is emailed |
| `POST /v1/auth/counter/otp/verify` | step 3: the code; returns the tokens |
| `POST /v1/auth/captcha` | a fresh captcha image |
| `POST /v1/auth/staff/login` | MANAGER, WAITER (mobile app) |
| `POST /v1/auth/kitchen/login` | KITCHEN |
| `POST /v1/auth/refresh`, `/auth/logout` | rotating refresh tokens |

Login body: `{ restaurantCode, username, password }`.

## Counter two-factor sign-in

- Three steps: password, then captcha plus an emailed 6-digit code, then the code. Tokens are issued only after the last step.
- 3 wrong passwords or wrong codes lock that account for 15 minutes (HTTP 423, even for the correct password). The counter
  resets after a successful sign-in, when the lock expires, or if the last failure is over 15 minutes old.
- An unknown username locks exactly like a real one, so attackers cannot discover which accounts exist.
- Codes are single use, expire after 5 minutes, are stored only as keyed hashes, can be resent after 60 s (max 3 per sign-in),
  and every send needs a fresh captcha (single use, 3 minute expiry).
- The owner email is set when the restaurant is onboarded (`counter.email`). For older owners:
  `PATCH /v1/platform/restaurants/<code>/counter-email` with the platform key.
- Development: `.env` has `OTP_DELIVERY=console` (code printed in the API log) and `DEV_EXPOSE_SECRETS=true` (lets the test
  script read codes). In production set `NODE_ENV=production`, `OTP_DELIVERY=smtp`, `SMTP_URL`, `MAIL_FROM`; the API refuses to
  start in production with the dev switches on. Set `TRUST_PROXY` behind a load balancer.
- Limits to know: the lock is per account, so someone who knows an owner's username can lock them out for 15 minutes
  (the trade-off of any lockout). The built-in captcha stops casual scripts, not a determined attacker, so the lock and the
  code are the real protection. Per-IP rate limits are in memory per API instance (move to Redis when you run several).
  Staff (manager/waiter) and kitchen logins do not use the lock or the code yet.
- Run `node --env-file=.env infra/migrate.mjs` to apply migration 004.

## Security notes

- Deny by default: a route without `@Roles(...)` (or `@Public()`) is rejected.
- Role and active state are read from the database on every request, so deactivating a user takes effect immediately.
- `restaurantId` always comes from the verified token, never from the request.
- A waiter's table list is filtered by assignment in SQL.
- Refresh tokens are stored hashed. Reuse of a rotated token revokes all of that user's sessions.

## Roadmap

| Phase | Status |
|---|---|
| 0. Monorepo, DB schema, shared types | done |
| 1. Auth, roles, staff and table management | done |
| 2. Menu, customer QR sessions, orders (API) | done |
| 3. Order state machine and acceptance | done |
| 4. Assignment engine | done |
| 5. Realtime and push | |
| 6. Kitchen KDS | |
| 7. Counter desktop | first version written (screens use polling) |
| 8. Staff mobile | |
| 9. IoT firmware and MQTT | |
| 10. Payments, reports, hardening | |
