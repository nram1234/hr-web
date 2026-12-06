# web — HR SaaS web app (React)

React + TypeScript (Vite) app for the HR dashboard (`/hr`), the Super Admin panel (`/sa`) and the employee portal with web check-in (`/me`). Spec: `PROMPT.md`.

**Pages.** `/hr`: overview, employees, attendance, leaves, projects & timesheet review, evaluations (cycles, calibration, publish), reports (7 + salaries, Excel/PDF), payroll (runs, payslips, base pay), settings. `/me`: check-in, my attendance, leaves, timesheet, my evaluation (self + rate my team + results), payslips, notifications.
**Who sees salaries:** HR / company admin see and edit everything. Executives see department totals only, read-only. Employees see their own pay and their own payslips from published runs. Managers and project managers see none. RLS enforces all of this on the server. Backend: Supabase, defined in the separate `hrapp` repo (`hrapp/supabase/`, contract `hrapp/docs/BACKEND_API.md`).

## Run

```sh
cp .env.example .env.local   # fill VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (publishable key)
npm ci                       # exact versions from package-lock.json
npm run dev                  # http://localhost:5173
```

Scripts: `typecheck`, `lint`, `test` (Vitest), `build`, `e2e` (Playwright — first time: `npx playwright install chromium`).
Gate before a release: `npm run typecheck && npm run lint && npm test && npm run build`.

## Standalone repo and the backend

This repo was split out of the monorepo with its history (`git subtree split --prefix=web`). It needs nothing from
`hrapp` to build or deploy. Backend tooling stays in `hrapp`; three dev-only things use it when it's checked out next to
this repo (`../hr/hrapp`) or at `HRAPP_DIR`:

- `npm run gen-types` — regenerates `src/lib/database.types.ts` (DB credentials stay in `hrapp/supabase/.env`).
- `src/lib/errors.test.ts` — checks every documented/raised error code has copy; **skipped with a notice** without hrapp.
- `e2e/attendance.spec.ts` live write probe (`E2E_LIVE_WRITE=1`) — cleans up through hrapp's DB script.

Schema, migrations and Edge Functions change only in `hrapp` (then run `gen-types` here).

## Deploy (Vercel)

`vercel.json` sets the Vite build (`npm ci`, `npm run build`, `dist`), SPA fallback to `index.html`, long cache for
`/assets/*` and basic security headers.

1. Import the repo in Vercel (framework: Vite is detected from `vercel.json`).
2. Environment variables (Production + Preview): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key only —
   the app refuses `sb_secret_…` / `service_role` keys at start-up).
3. Supabase → Authentication → URL Configuration: add the Vercel domain to **Redirect URLs**
   (`https://<domain>/set-password` is used by password reset and invites); set **Site URL** to the production domain.

Styling: `src/styles/tokens.css` is a copy of `design/tokens.css`, mapped to Tailwind utilities in `src/styles/globals.css`
(`bg-brand`, `bg-cta text-on-cta`, `text-tx2`, `bg-ok-bg text-ok-tx`, `rounded-card` …). No hex colours in components;
logical spacing only (`ms/me/ps/pe/start/end`) — ESLint fails on `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right`.
