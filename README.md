# Yakap Bear (mobile)

**Care, in a familiar voice.**

Yakap Bear is a medication-reminder companion for older adults and the families who care for them. This Expo app is the family side of the system. It shares one account, one set of dose times, voice messages, history, alerts and clinician consent with the Web Bear simulator and the Clinic Dashboard, through the team's Rust (Axum) API.

> Yakap Bear is a reminder aid. It does not diagnose, give medical advice, monitor emergencies, or guarantee that medication was taken. Medication schedules should follow professional instructions.

## Run it on your phone

You need [Node.js](https://nodejs.org) 20 or newer and the latest **Expo Go** app. This project uses **Expo SDK 58**.

```bash
npm install
npx expo start
```

Scan the QR code with the Camera app on iPhone, or from inside Expo Go on Android. Your phone and computer must be on the same Wi-Fi network. If they cannot connect, use `npx expo start --tunnel`. If the app shows old content, use `npx expo start --clear`.

## Two ways to use the app

**Sign in (live).** Uses the shared server. Tap **Use the team demo account** on the sign-in screen to fill in the seeded caregiver (`family@yakap.demo`, Ana Santos, granddaughter of Lola Rosa), or create a new account. The free Render server can take 30 to 50 seconds to wake up; the app shows a "Waking up the Yakap server" message and retries on its own.

**Try the offline demo.** Everything stays on the phone, with a simulated Demo Bear and an optional labeled sample plan. Useful when there is no internet.

## How the live connection works

- **Server address:** `EXPO_PUBLIC_API_URL` in `.env` (see `.env.example`). It defaults to `https://yakap-api-a908.onrender.com`. The app never connects to Neon PostgreSQL directly and does not use Supabase.
- **Sign-in:** the server's httpOnly `yakap_family_session` cookie. Every request sends `credentials: "include"`, and the phone's own networking stores and sends the cookie. The app never reads the token.
- **Time:** the server runs a simulated demo clock. Statuses, countdowns and "today" come from the server's `now`, in Asia/Manila time, not from the phone's clock.
- **Errors:** the server's `{ error: { code, message, details } }` format is shown as plain messages, and field errors appear next to the right field.
- **Retries:** reads retry after connection failures, timeouts and gateway errors. Writes retry once, only after an outright connection failure, so a change is not saved twice.

| Screen | Endpoints |
| --- | --- |
| Sign in, sign up, sign out | `POST /api/auth/login`, `/signup`, `/logout`, `GET /api/auth/me` |
| Setup (new accounts) | `POST /api/patients`, contacts, schedules, voice upload |
| Home | `GET /api/patients/:id/today`, `GET /api/patients/:id` (bear status) |
| Schedule | `GET /api/patients/:id/schedules`, `GET /api/patients/:id/doses`, schedule create, edit and delete |
| Voice | `GET`/`POST /api/patients/:id/voice`, `PATCH`/`DELETE /api/voice/:id`, `GET /api/voice/:id/audio` |
| History | `GET /api/patients/:id/doses?from&to`, `POST /api/doses/:id/correct` |
| Alerts | `GET /api/patients/:id/alerts`, `POST /api/alerts/:id/ack`, `GET /api/patients/:id/sms` |
| Settings | patient profile, contacts, `/api/clinicians`, consents, access log, away periods |

### Notes for the backend team

- **Voice playback and the cookie.** Native audio players do not share the `fetch` cookie jar, so the app downloads each recording with `fetch` (which carries the cookie) and plays the local copy. It works today. Bearer token support in `backend/src/auth.rs` would let the app stream audio directly and would be more robust than cookies on phones.
- **Marking a dose as taken.** The API only lets families correct doses already logged as taken, late or missed. An upcoming dose can only be confirmed by the bear's paw hold, so the app explains this instead of offering "Mark as taken". A family-side confirm endpoint would be needed for that.
- **Password reset** has no endpoint yet, so the app explains how to get help instead.
- **Away periods** are returned under `periods` / `period` (the shared notes said `away`). The app follows the server.

## Phone reminders

- **Live mode:** the app sets one daily backup notification per dose time, using real time, not the demo clock. The bear plays the actual reminder.
- **Offline demo:** reminders are scheduled up to 14 days ahead, with follow-ups.

## Project structure

```
app/              Screens and navigation (Expo Router). Each screen shows its live or demo version.
components/live/  Live screens backed by the Yakap API
components/       Shared UI, mascot, dose, voice and onboarding components
lib/api/          API client, endpoint list and response types
stores/           liveStore (server data), careStore (offline demo), sessionStore (sign-in)
services/         Audio, notifications, SMS, demo bear, voice upload and download
utils/            Manila time, dose status mapping, scheduling, validation
__tests__/        Automated tests
```

## Developer commands

```bash
npm run typecheck   # TypeScript
npm test            # Logic, API client and state tests
npx expo-doctor     # Project health
```

Avoid `npm audit fix --force`. It tries to downgrade Expo to an older SDK, which stops the app from opening in Expo Go.
