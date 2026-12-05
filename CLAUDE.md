# Working in web/ (React web app: HR dashboard + employee web check-in)

Read `PROMPT.md`, `docs/DECISIONS.md` and `docs/OPEN_QUESTIONS.md` before changing anything.

## Progress tracking (always)

The whole build is tracked in `../TASKS.md` (Step 6 = this app) and `../PROGRESS.md`. Before any work: read `../TASKS.md` and the last entries of `../PROGRESS.md`, continue from the task in progress or the next open one. After each task: tick it, log it, commit `<TASK-ID>: <title>`. Never start work that isn't a task there — add it first.

## Ground rules

- **Scope** comes from `../hrapp/docs/ANALYSIS.ar.md`. No modules listed as out of scope for v1 (full payroll, ATS, assets).
- **Designs**: `design/screens/*.dc.html` (+ `design/foundations.dc.html`). Match layout, copy and tokens. CSS vars (`--br`, `--cta`, `--tx` …) are the same names as `design/tokens.css` — see `design/README.md`.
- **Tokens**: never hard-code colours, font sizes, radii in components. Use `src/styles/tokens.css` through Tailwind theme utilities. A missing token → add it to `design/tokens.json` + `tokens.css` here **and** to `lib/core/theme` in `../hrapp` and `../Dashboard`.
- **Design rules (v2.1 navy + coral)**: primary buttons coral fill + navy label; navy for links, active states, hero cards, sidebar/top bar; coral never as text on white; titles & numbers Readex Pro, body IBM Plex Sans Arabic; Western digits.
- **RTL first**: Arabic default, English must work (LTR). Logical utilities only (`ms/me/ps/pe/start/end`).
- **Status = dot + word**, never colour alone.
- **Security**: tenant isolation is Postgres RLS — never filter by tenant only on the client. Time and geofence checks are on the server. Never the service-role key in the browser.
- **Privacy**: location is read once on the check-in/out button press. No `watchPosition`, no background tracking.
- Backend = `../hrapp/supabase/` (contract `../hrapp/docs/BACKEND_API.md`). Don't create another backend; schema changes = migration + doc update in the same task.
- Run `pnpm typecheck && pnpm lint && pnpm test` before saying a task is done.
- Ask before: changing the schema after migrations are applied, adding a paid service, changing a decision.
