# Smart Table Staff (React Native, Android + iOS)

One app for **Waiter**, **Manager** and **Owner**. The sign-in screen has two tabs:

| Tab | Who | How |
|-----|-----|-----|
| Waiter / Manager | staff | restaurant code + username + password |
| Owner | Counter owner | password, then captcha, then a 6-digit code emailed to the owner (same 3-step 2FA and 15-minute lock as the desktop app) |

Screens: **Orders** (accept, reject, serve), **Tables** (LED colour, close table), **Team** (waiter workload, assign unassigned tables; managers and owner only), **Me** (waiters set their availability; sign out).
Kitchen accounts are not allowed in this app (they use the kitchen screen).

## Run

```bash
pnpm install                       # from the repo root
cd apps/mobile
pnpm start                         # then press a (Android), i (iOS simulator) or scan the QR in Expo Go
```

Start the API first (`pnpm --filter api dev`).

**Server URL.** Default is `http://10.0.2.2:3000/v1` on the Android emulator and `http://localhost:3000/v1` on the iOS simulator.
On a real phone use your computer's LAN address, e.g. `http://192.168.1.20:3000/v1` (phone and computer on the same Wi-Fi). Change it on the login screen under "Server settings". Use **https** in production.

## Dev OTP
With `OTP_DELIVERY=console` the owner's code is printed in the API terminal. Never use that in production.

## Notes
- The refresh token is stored in the OS keychain/keystore (`expo-secure-store`). The access token is kept in memory only.
- Data refreshes every 4 seconds while the app is open. Push notifications and realtime come in Phase 5.
- Not yet built or run on a device: please report any error you see.
- Store builds: `npx eas build -p android` / `-p ios` (needs an Expo account; iOS needs an Apple developer account).
