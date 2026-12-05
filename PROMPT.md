# PROMPT — HR SaaS: web app in React (dashboard + employee web check-in)

> Open your coding agent at the **root folder `hr/`** and paste everything below the line.
> The backend already exists in `hrapp/supabase/`. The Flutter Web dashboard in `Dashboard/` stays as it is until this React app replaces it (decision D18).

---

You are a senior React + TypeScript engineer. Build the **web app of a multi-tenant HR SaaS** in the folder **`web/`** (currently holds only `design/`, `docs/`, this prompt and `CLAUDE.md`). One React app, role-based:

| Who | Area | Routes |
|---|---|---|
| Every employee | **Employee portal**: check in / check out from the browser, my attendance, my leaves, notifications | `/me/*` |
| HR, company admin, executive (read-only) | **HR dashboard** (same scope as the Flutter `Dashboard/`) | `/hr/*` |
| Super Admin (`platform_admin`) | **SaaS admin**: tenants, plans | `/sa/*` |

HR people are employees too: they land on `/hr` and also see a "حضوري" link to `/me`.

## Read first (they are the spec)

1. `web/CLAUDE.md`, root `CLAUDE.md`, `web/docs/DECISIONS.md` (D18–D21 are the web decisions), `web/docs/OPEN_QUESTIONS.md`.
2. `hrapp/docs/ANALYSIS.ar.md` — §3 roles, §4 modules, §7 web screens, §8 non-functional.
3. `web/design/README.md`, `web/design/tokens.css`, `web/design/tokens.json`, `web/design/foundations.dc.html`.
4. Every screen in `web/design/screens/*.dc.html` — match layout, hierarchy, final Arabic copy, chips, tables, cards. Sample data in `renderVals()` is for previews/tests only. `WebCheckIn.dc.html` is the employee portal.
5. Backend contract: `hrapp/supabase/README.md`, **`hrapp/docs/BACKEND_API.md`** (tables, views, RPCs, Edge Functions, Realtime, Storage). Don't create a second backend. New tables/RPCs = migration in `hrapp/supabase/migrations/` + update `BACKEND_API.md` in the same change.
6. Reference implementation: `Dashboard/lib/features/*/data/` and `Dashboard/PROMPT.md` show how each dashboard page already calls the backend and what it does. **Port the behaviour, not the code.**

## Stack (locked — D19)

- **Vite + React 19 + TypeScript** (`strict`, `noUncheckedIndexedAccess`), package manager `pnpm` (or `npm` if pnpm is missing).
- **Tailwind CSS v4** with the tokens from `web/design/tokens.css` (copy to `src/styles/tokens.css`; map them in `@theme`, e.g. `--color-navy: var(--br)`, `--color-cta: var(--cta)`, `--color-ok: var(--ok)` …). Never hard-code hex values in components.
- **shadcn/ui** (Radix) components, restyled to the tokens (radius 12 controls / 16–20 cards, coral primary button with navy label, navy links/active states).
- **TanStack Query** (server state, cache keys per tenant), **TanStack Table** (server-side pagination/sort/filter), **React Router 7** (data/library mode, lazy routes), **React Hook Form + Zod**.
- **@supabase/supabase-js v2**; DB types generated with `supabase gen types typescript` (or `db.mjs`, D13) into `src/lib/database.types.ts`. JSON keys stay snake_case, identical to the mobile models (`hrapp/docs/SHARED_MODELS.md`).
- **i18next + react-i18next**: Arabic default (`ar`), English (`en`); `<html lang dir>` switches live; copy keys mirror the Flutter ARB keys where they exist. Numbers: **Western digits** (`Intl.NumberFormat('ar-EG-u-nu-latn')`), dates via `Intl.DateTimeFormat` in the tenant timezone.
- RTL: Tailwind logical utilities only (`ms-/me-/ps-/pe-/start-/end-`, `text-start`) — never `left/right` for layout.
- Fonts self-hosted: `@fontsource/readex-pro` (titles, numbers — `.num` class = Readex 700, `tabular-nums`, `direction:ltr; unicode-bidi:isolate`), `@fontsource/ibm-plex-sans-arabic` (body).
- Maps: **react-leaflet + OpenStreetMap** tiles (Q13). Charts: **Recharts** (follow the dataviz rules: status colours from tokens, dot + word legends). Excel: **exceljs** (import + export). PDF: Phase 2 (`@react-pdf/renderer` with bundled Arabic font, or a print stylesheet).
- Tests: **Vitest + Testing Library** (units/components), **Playwright** (smoke + e2e, ar/en, light/dark). Lint: ESLint (typescript-eslint, react-hooks, jsx-a11y) + Prettier.
- Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` in `web/.env.local` (git-ignored); commit `web/.env.example`. Never the service-role key.

## Architecture

```
web/src/
├── main.tsx, app/             # providers (QueryClient, i18n, theme, auth), router, guards (auth, role, tenant)
│   └── layouts/               # EmployeeShell (navy top bar — WebCheckIn.dc.html), HrShell (navy Sidebar — Sidebar.dc.html, mode hr), SaShell (Sidebar mode sa)
├── components/ui/             # shadcn components (restyled)
├── components/                # StatusChip (dot + word), KpiTile, PageHeader, FilterBar, DataTable, MapCard, Empty/Error/Skeleton, ConfirmDialog
├── lib/                       # supabase client, auth/claims, database.types.ts, format (digits, dates, durations), errors (SQLSTATE → Arabic message), geolocation
├── styles/                    # tokens.css, globals.css
└── features/
    ├── auth/                  # company code → tenant_by_code, sign in (email or phone + password), forgot password, invite acceptance
    ├── me/                    # employee portal: check-in/out, my attendance, my leaves, notifications
    ├── overview/  employees/  attendance/  leaves/  projects/  evaluations/  reports/  settings/
    └── super_admin/
```
Each feature: `api/` (query + mutation hooks against BACKEND_API), `components/`, `pages/`, `schemas.ts` (Zod).

## Auth & routing

- Login = company code → `tenant_by_code` → sign in → check `jwt.tenant_id == tenant.id` (else sign out with "الحساب ده مش تبع الشركة دي"). Claims from the JWT (`tenant_id`, `employee_id`, `roles`, `platform_admin`).
- After login: `platform_admin` → `/sa`; roles include `hr | company_admin | executive` → `/hr`; otherwise → `/me`. No tenant claim → "no access" page.
- RLS is the real guard; route guards only mirror it. Session refresh; sign-out clears the Query cache.

## Employee web check-in (new — D20, design `WebCheckIn.dc.html`)

Every active employee can check in and out from the browser (tenant setting `web_check_in_enabled`, default **on**; HR can turn it off in Settings → anti-cheat).

**Page `/me` (EmployeeShell):** greeting + date + shift; status pill (لسه ما سجّلتش / حاضر / انصرفت); main card with server clock, minutes to shift start, location result box, big coral button, "حدّث الموقع", privacy line; OSM map with the site circle (coral), office marker (navy) and "you" dot; checklist row (account active · server time · inside zone · accuracy OK); navy "الأسبوع ده" card; the states listed below.

**Flow**
1. First visit: show the location consent text (same text/version as mobile `LocationConsent`) → insert `location_consents` with `platform = 'web'`. Only after accept call the browser permission.
2. On "سجّل حضورك" / "سجّل انصرافك": `navigator.geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })` — **one read, no `watchPosition`**, nothing in the background.
3. Call `attendance_check` (via the `attendance-check` Edge Function if deployed, else the RPC) with `p_channel: 'web'`, `p_kind`, `p_lat`, `p_lng`, `p_accuracy`, `p_method: 'gps'`, `p_is_mock: false`, `p_device_hash: null`, `p_idempotency_key: crypto.randomUUID()` (keep it for retries of the same press), `p_platform: 'web'`, `p_device_model: <browser + OS>`, `p_exception_reason?`, `p_site_id?` (field employees pick a site).
4. Show the receipt (time, site, distance, status) and switch the button to "سجّل انصرافك" with a worked-time counter; the day row updates.
- Server clock: show server time (`server_time()` RPC → keep the offset, tick locally). Never trust the browser clock.

**States (all designed in the board):** permission not asked yet · permission denied (how to allow per browser) · position unavailable / timeout (retry) · outside zone (distance; if policy = exception → reason sheet → `pending_exception`; if reject → message) · accuracy too weak (desktop Wi-Fi positioning — suggest moving closer to Wi-Fi or using the phone) · remote day (location recorded, no circle) · already checked in / no check-in · web check-in disabled by company · offline (no queue on web — show "مفيش اتصال، حاول تاني"). Map every `reject_reason` to Arabic + English copy.

## Backend changes for web check-in (do these first — tasks `A-36…`)

Migration(s) in `hrapp/supabase/migrations/` + pgTAP tests + `BACKEND_API.md`:
1. `attendance_events.channel text not null default 'mobile' check (channel in ('mobile','web'))`; include it in Realtime and in `attendance_event_locations`.
2. `attendance_check(... , p_channel text default 'mobile')` (+ Edge Function field `channel`):
   - `web`: allowed only if the tenant's `web_check_in_enabled` is true (else reject `web_disabled`); **skip the device-binding step** (`device_id` null) and ignore `p_is_mock`; no offline window (`p_captured_offline_at` must be null); everything else is the same order (idempotency → work date → location required → sequence → geofence → accuracy → out-of-zone policy).
   - `mobile`: unchanged.
3. Tenant settings: `web_check_in_enabled boolean default true`, `web_accuracy_limit_m int null` (null = use the site/tenant limit).
4. Allow `platform = 'web'` in `location_consents`.
5. `server_time()` RPC (authenticated) → `now()`.
6. Simple abuse guard for both channels: max 10 `attendance_check` calls per employee per 5 minutes (`22023 too_many_attempts`).
7. pgTAP: web accepted inside zone; web rejected when disabled; web never creates a device request; idempotency on web; tenant isolation unchanged.
8. Dashboard + reports show the channel ("ويب" badge in LiveAttendance feed, EmployeeProfile log, monthly report column) so HR can review web check-ins.

## HR dashboard pages (same scope as `Dashboard/PROMPT.md`, build to the designs)

- **Overview**: navy hero "شغالين دلوقتي" with status bar + legend, KPI by status (dot + word), "الحضور حسب الفرع" rows, alerts (mock location, repeated absence, device change, **web check-ins outside normal pattern**), "مستني موافقتك" counters, 14-working-day on-time vs late chart, filters + Excel export.
- **Employees**: server-side table (search, sort, type segmented filter, department/branch, pagination 25/50/100), import from Excel (template → upload → validation preview with row errors → commit via `employees-import` → invites), invite, add/edit form.
- **EmployeeProfile**: header with live status, tabs (overview, attendance, leaves, projects, evaluations, audit), check-in log (place · distance · method · **channel** · status) with privacy note, balances, actions (edit, reset device binding — audited).
- **LiveAttendance**: map with geofence circles (coral) and today's points by result (Realtime, tenant + today filter, unsubscribe on leave), navy live feed with coral times, tabs live / monthly log / regularizations; approve/reject exceptions.
- **HRLeaves**: requests with bulk approve/reject (only manager-approved when the type needs HR), conflicts, month heatmap, holidays; balances (audited adjustments) and policies tabs.
- **Settings**: sites & geofences (list + map, drag centre, radius 50–300 m, methods, out-of-zone policy, accuracy limit), shifts (night shifts), leave policies, roles & permissions, **anti-cheat (incl. web check-in on/off + web accuracy limit)**, audit log, company profile.
- **Reports**: monthly attendance, lateness & absence, leave balances (MVP) with Excel export; more + PDF in Phase 2.
- **Super Admin** (`/sa`): tenants (KPIs, table, seats bar, status), tenant detail with support-access grants; plans in Phase 3.
- Phase 2/3 pages (HRProjects, HREvaluations, Plans) exactly as in `Dashboard/PROMPT.md`.

Employee portal extras (MVP, simple, same tokens — no board yet, follow the mobile screens' content): `/me/attendance` (month calendar + summary + regularization request), `/me/leaves` (balances, my requests, new request with live preview), `/me/notifications`.

## Layout, responsiveness, accessibility

- HR shell: navy sidebar on the right (start) 264 px; ≥1200 full, 800–1199 icon rail, <800 drawer; content max 1440, padding 28/32. Employee shell: navy top bar; on <800 the check-in card stacks above the map and the button sticks to the bottom.
- Every page: header (title, subtitle, actions), filters, content; skeleton, empty, error + retry, permission-denied.
- WCAG AA: real buttons/links, visible focus ring (navy), table headers, chart text summaries, status = dot + word (never colour alone), coral never as text on white, `prefers-reduced-motion` respected.

## Task breakdown first (resume-safe)

Before any code, **add a new step to the root `TASKS.md`**: `## Step 6 — React web app (web/, spec: web/PROMPT.md)` with tasks `A-36…` (backend changes above) and `W-01…` (one screen / one slice each, with `depends:`, `done when:`, files), and update the summary table. Suggested order:
1. A-36… backend for web channel (migrations, tests, BACKEND_API).
2. W-01 scaffold (Vite, TS strict, Tailwind v4 + tokens, shadcn, ESLint/Prettier, Vitest, Playwright, env, CI script) · W-02 i18n + RTL + digits/dates · W-03 supabase client + generated types + error mapping · W-04 auth (company code, sign in, guards, role redirect) · W-05 shells (EmployeeShell, HrShell + Sidebar, SaShell) + shared components.
3. **Employee portal first**: consent → check-in/out page with all states → my attendance → my leaves → notifications.
4. HR MVP pages in the order of `Dashboard/PROMPT.md` phase 1, then Super Admin tenants.
5. Integration: every flow in the root `PROMPT.md` "Live links between apps" passes with the web app in place of the Flutter dashboard, **plus**: employee checks in on the web → appears on LiveAttendance with the "ويب" badge; out-of-zone web check-in → manager approves on mobile.
6. Phase 2 / Phase 3 pages.
Show me the step summary and the first 10 W tasks, then wait for my OK. Then follow the root working rules (mark `[~]`/`[x]`, `PROGRESS.md`, commit `<TASK-ID>: <title>` after each task).

## Definition of done (each task)

- In `web/`: `pnpm typecheck && pnpm lint && pnpm test` green; `pnpm build` passes (report bundle size; lazy-load routes). Backend tasks: pgTAP green.
- Screens match their `.dc.html` (layout, copy, states) in Arabic and English, light and dark; Playwright smoke for the pages touched.
- No secrets committed; RLS is the boundary; location read only on the button press.
- `TASKS.md`, `PROGRESS.md` updated; new decisions → `docs/DECISIONS.md` in **all three** projects; unclear → ask me or add to `web/docs/OPEN_QUESTIONS.md` with the default used.
- Deployment notes in `web/README.md` (static hosting with SPA rewrite to `index.html`, cache headers; Q14).
