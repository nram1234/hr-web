# web — HR SaaS web app (React)

React + TypeScript (Vite) app for the HR dashboard (`/hr`), the Super Admin panel (`/sa`) and the employee portal with web check-in (`/me`). Spec: `PROMPT.md`. Backend: `../hrapp/supabase/`.

## Run

```sh
cp .env.example .env.local   # fill VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY (publishable key)
npm install                  # pnpm works too; npm is used while pnpm isn't installed on the dev machine
npm run dev                  # http://localhost:5173
```

Scripts: `typecheck`, `lint`, `test` (Vitest), `build`, `e2e` (Playwright — first time: `npx playwright install chromium`).
Gate before marking a task done: `../tool/web_check.sh` (add `--e2e` for Playwright).

Styling: `src/styles/tokens.css` is a copy of `design/tokens.css`, mapped to Tailwind utilities in `src/styles/globals.css`
(`bg-brand`, `bg-cta text-on-cta`, `text-tx2`, `bg-ok-bg text-ok-tx`, `rounded-card` …). No hex colours in components;
logical spacing only (`ms/me/ps/pe/start/end`) — ESLint fails on `ml-/mr-/pl-/pr-/left-/right-/text-left/text-right`.
