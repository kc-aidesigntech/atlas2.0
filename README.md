# Atlas

Atlas is a care navigation workspace. Staff coordinate referrals, enrollee journeys and shifts; partner stations report service capacity. The web app uses React, Vite and Supabase. The Expo mobile app shares data contracts through [`packages/shared`](./packages/shared).

## Run the web app

From the repository root, install the locked dependencies and copy the web settings:

```sh
npm ci
cp env.template .env.local
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for your project. To test signed-in workspace flows on the development server, also set `VITE_ENABLE_SINGLEPANE_SUPABASE_BOOTSTRAP=true`. Production builds enable that bootstrap automatically when Supabase is configured. The older `VITE_SUPABASE_ANON_KEY` is a supported fallback; never put a Supabase secret or service-role key in the browser environment.

```sh
npm run dev
```

The public referral page is at `/`, the workspace at `/app`, and standalone partner surveys at `/z-code-surveys`. The older `/service-capacity-survey` address redirects to the service-capacity tab. `/demo` is a passcode-gated sample for partner narrative review. [Scribe](./docs/it/scribe.md) and [Fleet](./docs/it/fleet.md) also have dedicated routes. The [warm line](./docs/it/prayphone.md) opens the agent console on prayphone-server.

Use `npm run build` and `npm run preview` for a production build. If the ringtone prebuild reports a pointer instead of audio, run `git lfs pull` with Git Large File Storage (LFS) installed.

## Run the mobile app

Copy [`apps/mobile/.env.example`](./apps/mobile/.env.example) to `apps/mobile/.env`, fill in the project address and publishable key, then run `npm run mobile:start`. The `mobile:ios`, `mobile:android`, and `mobile:web` scripts start the corresponding Expo target.

## Find a guide

- [Documentation index](./docs/README.md) · [Staff and partner guides](./docs/users/README.md) · [Pilot walkthrough](./PILOT.md)
- [Commission a project](./docs/it/commissioning.md) · [Database and migrations](./docs/it/database.md) · [Production go-live gates](./docs/production-go-live-hard-gates.md)
- [Residency tiers and permissions](./docs/tiers.md) · [Work calendars](./docs/it/calendar-subscriptions.md)
- [Development and release checks](./docs/QA.md) · [Repository layout](./docs/repository-organization-standards.md) · [Writing standards](./docs/writing-standards.md)
