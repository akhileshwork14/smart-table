# Counter desktop app (Windows + macOS)

Electron + React + TypeScript. One login only: **Counter Login**. Manager and Waiter logins do not exist in this app.

## Run it (development)

1. Start the API (see the root README) and run `pnpm seed` in `apps/api` for demo data.
2. From the repo root:
   ```bash
   pnpm install
   pnpm --filter @smart-table/counter-desktop dev
   ```
3. Sign in with restaurant code `demo`, username `owner`, password `Demo@12345678`, then solve the captcha. With
   `OTP_DELIVERY=console` the 6-digit code is printed in the API's console window (nothing is emailed in development).
   The Server URL defaults to `http://localhost:3000/v1` (change it under "Server settings" on the login screen).

## Build installers

| Target | Command | Must be run on |
|---|---|---|
| macOS `.dmg` (Apple Silicon + Intel) | `pnpm --filter @smart-table/counter-desktop dist:mac` | a Mac |
| Windows `.exe` installer | `pnpm --filter @smart-table/counter-desktop dist:win` | Windows (or CI) |

`.github/workflows/counter-desktop.yml` builds both in GitHub Actions (run it manually or push a `counter-v*` tag) and
attaches the installers as artifacts. Add icons in `apps/counter-desktop/build/` (`icon.icns`, `icon.ico`, `icon.png`).
Builds are unsigned: macOS shows a Gatekeeper warning and Windows shows SmartScreen until you add code-signing certificates.

## Screens

Dashboard (stat cards and floor view of tables with LED dots; click a table to assign a waiter or close it), Orders
(KOT-style cards with Accept/Reject and a sound alert for new orders), Kitchen (read-only monitor with timers and late
items), Waiters and Assignment (workload, unassigned tables, history), Tables (add/edit/deactivate, printable QR),
Menu and Prices, Staff, Settings.

## How it is secured

- The web UI runs sandboxed with no Node access. It can only call a small bridge (`src/preload/index.ts`).
- Access and refresh tokens live in the Electron main process, never in the web UI. The refresh token is stored on disk
  encrypted with the OS keychain (macOS Keychain / Windows DPAPI) so the counter stays signed in after a restart.
- The bridge allows only GET, POST and PATCH, only to the configured server, and never to `/auth`, `/platform` or `/public`.
- Server URL must be https, except localhost or a private network address.
- Navigation, new windows and device permission requests are blocked. A second launch focuses the existing window.
- All real permission checks stay on the backend. A tampered app still cannot do more than the COUNTER role allows.

## Known gaps

- Screens refresh by polling every 3 to 10 seconds. Instant updates arrive with Phase 5 (Socket.IO).
- Payments, sales reports and waiter-call alerts are not built yet (Phases 5 and 10), so the dashboard shows the value of
  served orders instead of paid sales, and IoT device monitoring is not in the app yet.
- Not yet compiled or run on a real machine (see the root README).
