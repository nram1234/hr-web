# Open questions

Answers change the build. Until answered, the prompts use the **default** in the last column and keep it configurable.

## From the analysis (§11) — still open

| # | Question | Default used in prompts |
|---|----------|------------------------|
| Q1 | Employees per company, branches/sites per company? (drives plans and limits) | Plans: Starter ≤20, Growth ≤50, Business ≤200, Enterprise custom. |
| Q2 | Pricing model (per employee/month vs fixed plans) and target markets (Egypt, Gulf?) | Per employee / month; prices are `[PRICE]` placeholders; currency per tenant. |
| Q3 | Geofence default radius; behavior with weak GPS or outside the circle (reject vs exception with manager approval) | 100 m default (50–300 allowed); accuracy limit ±50 m; outside = "exception needs manager approval" (configurable per tenant to "reject"). |
| Q4 | Real leave and shift policies (days, holidays, weekend Fri+Sat?) | Everything is policy data per tenant, nothing hardcoded. Seed values only: weekend Fri+Sat, annual 21, casual 6 — **must be checked by HR/legal against the labor law in force (Egypt issued a new labor law in 2025) and each Gulf country's law**. |
| Q5 | Evaluation criteria and weights — fixed or per company? | Per company; default 40/25/20/15 (projects / KPIs / discipline / behavior). |
| Q6 | Payroll in scope later? | Out of v1; Phase 3 = payroll **export** only. |
| Q7 | Languages | Arabic + English. |
| Q8 | Integrations (fingerprint devices, ERP, Slack/Email) | Email only (Supabase Auth + transactional email). Others Phase 3. |

## New questions found while preparing the build

| # | Question | Default used in prompts |
|---|----------|------------------------|
| Q9 | Product name, logo, app icon? (designs use "HR SaaS" as a placeholder) | "HR SaaS" placeholder; app name configurable. |
| Q10 | Payment gateway: Stripe doesn't onboard Egyptian merchants directly — Paymob / Fawry / Tap / Moyasar? | Abstract `PaymentProvider` interface; Phase 3. |
| Q12 | Push notifications: Firebase Cloud Messaging OK? (needs a Firebase project just for FCM) | FCM via `firebase_messaging`; sending from a Supabase Edge Function. |
| Q13 | Maps provider for web/mobile maps: Google Maps (needs billing key) or OpenStreetMap (`flutter_map`, free)? | `flutter_map` + OpenStreetMap tiles (swap later). |
| Q14 | Hosting for the web dashboard (Vercel/Netlify/Firebase Hosting/own server) and domain per tenant (`company.app.com`) or one domain? | One domain, tenant chosen at login by company code. |
| Q15 | Who creates employee accounts — invite by email/SMS, or HR sets passwords? Login by email, phone, or both? | HR imports/creates → invite link by email; login with company code + email or phone + password. |
| Q16 | Is QR / Wi-Fi check-in needed in MVP, or GPS only? | MVP: GPS only; QR & Wi-Fi in Phase 2. |
| Q17 | Data residency: any client requiring data inside KSA/UAE? | Single Supabase region (Frankfurt `eu-central-1`). |

## Found while building the backend (3 Dec 2026)

| # | Question | Default used |
|---|----------|--------------|
| Q18 | Can one person belong to two companies (consultants)? | No — one tenant per auth user; a second company needs a second account. |
| Q19 | Offline check-in window | 12 h (`settings.offline_window_hours`, per tenant). |
| Q20 | Support-access grant maximum length | 7 days. |
| Q21 | Leave requests that cross a year boundary | Counted against the start date's year (not split). |
| Q22 | "Team" for leave conflicts / minimum presence | Same department (active employees). |
| Q23 | Suspended tenant / suspended employee | Token has no tenant claims → no data access (both apps show "no access"). |
| Q24 | Missing check-out auto-close time | Shift end + 4 h (flexible / no shift: local midnight + 4 h). |
| Q25 | Seeded holidays and leave days | Seed values only (Egypt 2026–27, Islamic dates approximate) — HR/legal must confirm. |
| Q26 | Deleting a tenant | Not possible by design: the append-only audit log references the tenant, so a delete is refused. Tenants are **cancelled** (`sa_set_tenant_status`), not deleted. A GDPR-style purge would need a dedicated, audited platform procedure. |
| Q27 | Map tiles in production (Q13) | OpenStreetMap's public tile server is for light use only; production needs a tile provider (MapTiler/Stadia/own server) — URL is in one place (`HrMap`). |
| Q28 | "Today" on the Employees table | Uses the browser's date (other pages use the tenant timezone from the server). Fine while HR sits in the company's timezone; switch to the server date if tenants span timezones. |

## Web app (React) — new

| # | Question | Default used in prompts |
|---|----------|------------------------|
| Q29 | Desktop browsers locate by Wi-Fi/IP and are often less accurate than phones. Separate accuracy limit for web check-ins? | `web_accuracy_limit_m` = null → same limit as the site/tenant (±50 m); HR can raise it in Settings → anti-cheat. |
| Q30 | Should HR be able to block web check-in per employee (not only per company)? | Company-level switch only in MVP; per-employee override later if asked. |
| Q31 | Hosting for the React app (Vercel / Netlify / Cloudflare Pages / own server)? | Any static host with SPA rewrite; one domain, tenant chosen by company code (Q14). |
| Q32 | Idle sign-out on the web app — how long, and the same for HR and employees? | 30 minutes without input in any tab → sign out with "الجلسة خلصت" (W-04, `IDLE_MINUTES`). |
