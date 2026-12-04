# AdLens PK v2 — Application Security & Compliance Audit

> **Audit Date:** 2026-11-27 (Live Pre-Merge Verification updated 2026-11-28)  
> **Branch:** `security-compliance-audit` (branched from `main` @ `c26f446`, not merged, not pushed, no SQL applied)  
> **Scope:** Current repository only (`adlens-pk`: `web/`, `pipeline/`, `supabase/`, `.github/`, `legacy/`)  
> **Database Context:** Dedicated Supabase PostgreSQL project (owner confirmed NOT shared with other apps)  
> **Overall Risk Rating:** **MEDIUM** *(down from **HIGH** after branch hardening; remaining high items are your 2 post-merge dashboard steps in Supabase & Vercel + ongoing Meta scraping ToS awareness)*

---

## 1. Executive Summary & Top 5 Things You Must Do Now

AdLens PK v2 has clean separation between its static frontend, 6 Vercel Serverless API routes, GitHub Actions Playwright scraper, and RLS-enabled Supabase PostgreSQL database. **Zero live API/Supabase/Gemini keys were ever committed to git or bundled into client JS**, and **0 production npm dependencies** have known vulnerabilities.

Live read-only verification against your Supabase project (`505` ads, `372` brands, `2,256` snapshots, `13` runs) confirmed **12/12 `anon`-key read paths succeed**, proving that removing the `service_role` read fallback leaves zero empty views.

### Top 5 Actions for You Now (Exact Safe Order)
1. **Merge & Deploy `security-compliance-audit` -> `main` FIRST** *(CRITICAL: deploy new `web/api/pipeline.ts` BEFORE running SQL `004`, because old `main` ran `select=*` on `scrape_runs`)* — deploys PostgREST injection fixes, DB-backed Gemini budget logic, per-IP limiter, self-hosted fonts, `CSP-Report-Only`, and `/privacy` + `/terms` pages.
2. **Run Read-Only Pre-Flight SQL, then Apply Proposals `004` & `005` in Supabase SQL Editor SECOND** — run `proposals/004_preflight_check.sql`, apply `proposals/004_harden_rpc_and_rls.sql` (locks `refresh_brand_rollups()` and hides `scrape_runs.error_summary`) + `proposals/005_gemini_daily_budget.sql` (activates atomic 40/day global Gemini budget), then verify with `proposals/004_postverify_check.sql`.
3. **Add Vercel Firewall Rate Limit Rule on `POST /api/lab`** — Vercel **Hobby plan allows 1 rate-limiting rule per project** (1M free requests/month, IP/JA4 Fixed Window); spend that 1 rule on `POST /api/lab` (`10 req / 60s / IP`).
4. **Run [`MANUAL_TEST_CHECKLIST.md`](./MANUAL_TEST_CHECKLIST.md) across all 6 views + `/privacy` & `/terms`** — check browser DevTools console for zero `CSP-Report-Only` violations and confirm self-hosted `DM Sans` / `JetBrains Mono` render identically with zero requests to `fonts.googleapis.com`.
5. **Acknowledge Meta Ad Library Scraping ToS Risk & Monitor `muhammad.kamal.hq@gmail.com`** — Meta's official Ad Library API does **not** cover commercial (non-political) ads in Pakistan (see Section 6); monitor your opt-out inbox for any advertiser/sole-proprietor removal requests.

---

## 2. Feature Map & Audit Phase Coverage

| Feature | Present | Evidence | Phase | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Repo Recon & Data-Flow Map** | Yes | Full repo inspected | Phase 0 | **Ran** |
| **Secrets, `.env*`, Git History & Bundle** | Yes | 24+ commits, working tree, `web/dist/` | Phase 1 | **Ran** |
| **User Login / OAuth / Sessions** | **No** | No auth client, login UI, OAuth, or session cookies (`watchlists` is unused Phase 4 stub) | Phase 2 | **Skipped** (`user login not present`) |
| **Supabase PostgreSQL Database** | Yes | `supabase/migrations/001..003`, `web/api/_lib/supabase.ts`, `pipeline/storage/supabase_repo.py` | Phase 3 | **Ran** (+ live read-only `anon` probe) |
| **File Storage / Uploads** | **No** | No Supabase Storage buckets or upload endpoints | Phase 3/4 | **Skipped** (`file storage not present`) |
| **Server-Side API Functions** | Yes | `web/api/{pulse,ads,patterns,brands,lab,pipeline}.ts` | Phase 4 | **Ran** (+ 13 offline mocked tests) |
| **External Web Scraping** | Yes | `pipeline/scraper/{graphql_client,dom_fallback}.py` (fixed host `facebook.com`) | Phase 4 | **Ran** |
| **Third-Party APIs** | Yes | Google Gemini API (`web/api/lab.ts`), Supabase PostgREST; archived Meta API (`legacy/src/core/fetcher.py`) | Phase 4 | **Ran** |
| **Payments** | **No** | No payment processor | Phase 4 | **Skipped** (`payments not present`) |
| **Analytics / Non-Essential Cookies** | **No** | Zero analytics SDKs, zero cookies, zero `localStorage`/`sessionStorage`; fonts now self-hosted | Phase 5.3 | **Skipped** (`analytics/cookies not present`) |
| **Google OAuth Consent Screen** | **No** | Gemini uses a server-side API key, not OAuth | Phase 5.5 | **Skipped** (`Google OAuth not present`) |
| **Privacy Policy, Terms & License Check** | Yes | `web/src/components/LegalPages.tsx`, `LICENSE` | Phase 5 | **Ran** |
| **Build, Tests & Smoke Verification** | Yes | `pytest pipeline/tests/` (7/7), `npm --prefix web test` (18/18), `vite build` | Phase 6 | **Ran** |

---

## 3. Supabase Key & Route Access Audit (Item 1 & Item 2)

### A. Route-by-Route Key & Env Var Matrix After Removing `service_role` Read Fallback
Before `0b8fab3`, `web/api/_lib/supabase.ts` silently fell back to `SUPABASE_SERVICE_ROLE_KEY` on read routes whenever `NEXT_PUBLIC_SUPABASE_ANON_KEY` was unset. Every read route now strictly requires `NEXT_PUBLIC_SUPABASE_ANON_KEY` (and returns a clean generic HTTP 500 JSON error without crashing or leaking env var names if missing):

| API Route | Required Env Vars (Names Only) | Supabase Key Used | Tables / Views / RPCs Accessed | `anon` Grant in `003_grants.sql` | Live Read-Only `anon` Check (2026-11-28) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /api/pulse` | `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`), `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` only | `ads`, `ad_snapshots`, `scrape_runs` (4 safe cols) | `SELECT` granted + `public_read_*` RLS | **OK** (`505` ads, `2256` snapshots, `13` runs) |
| `GET /api/ads` | `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`), `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` only | `ads`, `ad_snapshots` | `SELECT` granted + `public_read_*` RLS | **OK** (`505` ads, `2256` snapshots) |
| `GET / POST /api/patterns` | `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`), `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` only | `ads` | `SELECT` granted + `public_read_ads` RLS | **OK** (`76` fashion rows) |
| `GET /api/brands` | `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`), `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` only | `v_brand_intelligence`, `ads` | `SELECT` granted + `security_invoker=on` | **OK** (`372` brands, `505` ads) |
| `GET /api/pipeline` | `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`), `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` only | `scrape_runs` (11 safe cols — NO `error_summary`), `ads`, `v_daily_volume` | `SELECT` granted (safe under `004` column grant) | **OK** (`13` runs, `505` ads, `7` daily points) |
| `POST /api/lab` (`grade`) | `NEXT_PUBLIC_SUPABASE_URL` (or `SUPABASE_URL`), `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` only | `ads` | `SELECT` granted | **OK** (`76` fashion rows) |
| `POST /api/lab` (`brief`) | Above + optional `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_DAILY_BUDGET` | `anon` for reads (`ads`, `ai_briefs`); **`service_role` ONLY** for writing shared cache (`ai_briefs` when `focus_note` is empty) & `rpc/consume_daily_budget` | Reads: `ads`, `ai_briefs`; Writes/RPC (`service_role`): `ai_briefs`, `rpc/consume_daily_budget` | Reads `anon`; writes/RPC `service_role` only | **OK** (`ads` 76, `ai_briefs` 0) |

### B. Whole-Repo Caller Audit (`refresh_brand_rollups` & `scrape_runs.error_summary`)
- **`refresh_brand_rollups()`:** Called in **1 place only** in production code: `pipeline/storage/supabase_repo.py:232` — uses **`SUPABASE_SERVICE_ROLE_KEY`** (GitHub Actions worker). Zero web routes call it. Revoking `PUBLIC`/`anon`/`authenticated` `EXECUTE` in `proposals/004_harden_rpc_and_rls.sql` has **zero impact on the web app**.
- **`scrape_runs.error_summary`:** Written in **1 place only**: `pipeline/storage/supabase_repo.py:110` via **`SUPABASE_SERVICE_ROLE_KEY`**. Previously read implicitly via `select=*` in `web/api/pipeline.ts` (never rendered in UI); fixed in `0b8fab3` to select only the 11 safe columns. **Zero live readers remain** once branch code is deployed!

---

## 4. Confirmed Findings Table

| ID | Severity | Location (`file:line`) | Issue | Status | How to Verify |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Medium | `legacy/docker-compose.yml:9,29` (git `8864a8a`) | Hardcoded local Postgres password (`POST****2024`) in legacy Compose file & git history (unused by Supabase). | **Fixed** (working tree) / **Manual action** (optional history scrub) | Inspect `legacy/docker-compose.yml` -> `${POSTGRES_PASSWORD:?...}`. |
| **SEC-02** | Low | Git `872afa2`, `5fe7dff` (`src/data/browser_state.json`, deleted `73da3e2`) | Anonymous Facebook anti-bot cookies (`rd_challenge`, `datr`, `wd`; **no** login cookies `c_user`/`xs`) in old git history. | **Manual action** (optional) | `git ls-files "*browser_state*"` is empty; `.gitignore` ignores `**/browser_state.json`. |
| **SEC-03** | **High** | `supabase/migrations/002_analytics_views.sql:6-31`, `003_grants.sql:12` | `public.refresh_brand_rollups()` is `SECURITY DEFINER` without `SET search_path` and `PUBLIC`/`anon`-executable by default (unauthenticated DB update DoS). | **Needs approval** (`proposals/004_harden_rpc_and_rls.sql`) | Run `004_preflight_check.sql` -> deploy code -> apply `004` -> run `004_postverify_check.sql`. |
| **SEC-04** | **High** | `web/api/lab.ts:231-246`, `001_initial_schema.sql:139-141` | Anonymous custom `focus_note` was persisted into public `ai_briefs` via `service_role`, exposing user notes/PII via `anon` key and allowing DB row spam. | **Fixed** (app code) + **Needs approval** (`proposals/004` RLS defense-in-depth) | `npm --prefix web test` verifies custom `focus_note` triggers 0 `POST ai_briefs` calls. |
| **SEC-05** | Medium | `supabase/migrations/003_grants.sql:15-24`, `web/api/pipeline.ts:43` | `anon` could `SELECT error_summary` on `scrape_runs` (internal error strings). | **Fixed** (API selects 11 safe cols) + **Needs approval** (`proposals/004` column grant) | `npm --prefix web test` confirms `/api/pipeline` never requests `error_summary`; apply `004` after deploy. |
| **SEC-06** | Low | `web/api/_lib/supabase.ts:16-19` | Read routes silently fell back to `SUPABASE_SERVICE_ROLE_KEY` if `NEXT_PUBLIC_SUPABASE_ANON_KEY` was unset. | **Fixed** | `npm --prefix web test` confirms missing anon key returns clean 500 and never uses `service_role`. |
| **SEC-07** | **High** | `web/api/{ads,brands,pulse,patterns}.ts`, `web/api/_lib/validation.ts` | PostgREST filter injection & unvalidated query params (`q`, `industry`, `id`, `page_id`, negative `price_pkr` stripped `-` sign). | **Fixed** | `npm --prefix web test` verifies injection strings, invalid IDs, and negative prices are sanitized/rejected (`400`). |
| **SEC-08** | **High** | `web/api/lab.ts`, `web/api/_lib/rateLimit.ts`, `proposals/005_gemini_daily_budget.sql` | Unthrottled paid Gemini endpoint + prompt injection surface (`force_refresh` bypassed 6h cache; raw `focus_note` in prompt; no global budget). | **Fixed** (app: 30m cache cooldown, `<user_focus>` delimiting, per-IP `5/15m` limit, DB budget hook `40/day` + `BUDGET_ENFORCED=1` fail-closed flag) + **Needs approval** (`proposals/005` SQL + Vercel Firewall rule) | `npm --prefix web test` verifies 429 on DB budget exhausted, 503 fail-closed under `BUDGET_ENFORCED=1`, & 6th per-IP burst request (0 Gemini calls). |
| **SEC-09** | Medium | `web/api/*.ts` `catch` blocks | Raw `err.message` (including Supabase PostgREST hints/status) returned to clients on HTTP 500. | **Fixed** | `sendServerError()` logs server-side and returns generic error JSON (verified by test). |
| **SEC-10** | Medium | `web/vercel.json`, `web/src/main.tsx`, `web/src/index.css` | Missing HTTP security headers + third-party Google Fonts requests leaking visitor IP. | **Fixed** (5 enforcing headers + `CSP-Report-Only` + self-hosted `@fontsource` fonts) / **Needs approval** (promote CSP to enforcing) | `curl -I https://<domain>/` + DevTools Network shows 0 requests to `fonts.googleapis.com`. |
| **SEC-11** | Medium | `web/src/App.tsx:232,660`, `web/api/ads.ts:68-105` | External `media_thumb_url` lacked `https:` check & `referrerPolicy="no-referrer"`; `link_url` lacked scheme check; external `<a>` lacked `noopener`. | **Fixed** | `npm --prefix web test` verifies `javascript:` URLs stripped to `null`. |
| **SEC-12** | Low | `web/package.json:23` (`@vercel/node` devDependency) | `pnpm audit`: **0 production vulnerabilities**; 24 advisories exclusively inside dev-only `@vercel/node` (type-only at build time, not bundled). | **Deliberately not changed** | `pnpm --dir web audit --prod` -> 0 vulnerabilities. |
| **SEC-13** | Medium | `.github/workflows/ingest.yml`, `pipeline/scraper/graphql_client.py`, `pipeline/storage/supabase_repo.py` | Missing `permissions: contents: read`, unpinned pip deps, unbounded GraphQL response read, temp cookie perms, unvalidated `in.(...)` IDs. | **Fixed** | `pytest pipeline/tests/` -> 7/7 passed. |
| **SEC-14** | **High** (Legal / ToS) | `pipeline/scraper/graphql_client.py`, `pipeline/enrich/extractor.py`, `web/api/_lib/validation.ts` | Automated scraping of `facebook.com/ads/library/` conflicts with Meta's Automated Data Collection Terms; public WhatsApp numbers may identify sole proprietors. | **Mitigated** (honest scraping disclosure, "not affiliated with Meta" banner, `muhammad.kamal.hq@gmail.com` takedown channel, **public phone masking** in APIs/drawer/Privacy Policy) | Owner acknowledged ToS risk; run `npm --prefix web test`. |
| **SEC-15** | Low | `.gitignore` | `.env.*` patterns (e.g., `.env.production`) and `.test-dist/` not ignored. | **Fixed** | Inspect `.gitignore`. |

---

## 5. Manual Actions for You (Exact Click-by-Click Steps)

### Action A — Deploy Code FIRST, Then Apply Supabase SQL Proposals SECOND
Follow the exact order in [`proposals/README.md`](./proposals/README.md):
1. **Pre-flight (read-only):** Open **Supabase Dashboard -> SQL Editor -> New query** -> run `proposals/004_preflight_check.sql`.
2. **Deploy code first:** Merge `security-compliance-audit` -> `main`, push, and wait until Vercel deployment is **Ready**.
3. **Run SQL second:** In Supabase SQL Editor:
   - Run `proposals/004_harden_rpc_and_rls.sql`.
   - Run `proposals/005_gemini_daily_budget.sql` *(activates the global **40 calls/day** Gemini cap, resetting at **00:00 UTC (05:00 Pakistan time)**)*.
   - In **Vercel -> Settings -> Environment Variables (Production)**, set **`BUDGET_ENFORCED=1`** and redeploy so missing `SUPABASE_SERVICE_ROLE_KEY` or RPC failures deny live Gemini calls (`HTTP 503`) instead of failing open (cached briefs stay available).
   - *(Inspect before optional cleanup)* Run the read-only `SELECT COUNT(*)` + `LIMIT 5` preview query in [`proposals/README.md`](./proposals/README.md) before `DELETE FROM public.ai_briefs WHERE focus_note IS NOT NULL;`
4. **Post-verify:** Run `proposals/004_postverify_check.sql`, check all 6 live views per [`MANUAL_TEST_CHECKLIST.md`](./MANUAL_TEST_CHECKLIST.md), and run 1 manual **GitHub Actions** workflow.
5. **Rollback ready:** Keep `proposals/004_harden_rpc_and_rls_rollback.sql` and `proposals/005_gemini_daily_budget_rollback.sql` handy if needed.

### Action B — Add Vercel Firewall Rate Limit Rule on `/api/lab` (Hobby Plan Compatible!)
- **Vercel Hobby Plan Limits Verified (2026):** Hobby **DOES** include Vercel Firewall Rate Limiting, restricted to **1 rate-limiting rule per project** (counts toward Hobby's 3-custom-rule cap), **Fixed Window** (10s–10m), **IP Address or JA4 Digest** keys only, and **1,000,000 free allowed requests/month**. Spend that 1 rule on `POST /api/lab`:
1. Open **Vercel Dashboard** -> your **AdLens PK** project -> **Firewall** (left sidebar) -> **Configure** -> **+ New Rule**.
2. **Rule Name:** `Rate limit Gemini Lab API`.
3. **If (Conditions):**
   - `Request Path` -> `Starts With` -> `/api/lab`
   - Click **+ Add Condition (AND)**: `Request Method` -> `Equals` -> `POST`
4. **Then (Action):** Select **Rate Limit**:
   - **Limit By:** `IP Address`
   - **Algorithm:** `Fixed Window`
   - **Timeframe:** `60` seconds (`1 minute`)
   - **Requests:** `10`
   - **Action when exceeded:** `Deny` (`HTTP 429`)
5. Click **Save Rule** -> **Publish Changes**.
6. *(Google AI Studio)*: Confirm your `GEMINI_API_KEY` stays on Free Tier or has a tight monthly billing alert cap.

### Action C — Verify Vercel Environment Variables
Confirm in **Vercel -> Settings -> Environment Variables**:
- `NEXT_PUBLIC_SUPABASE_URL` *(required)*
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` *(required — read routes no longer fall back to `service_role`!)*
- `SUPABASE_SERVICE_ROLE_KEY` *(server-only — shared brief cache + daily Gemini budget RPC)*
- `GEMINI_API_KEY` *(server-only)*
- `GEMINI_DAILY_BUDGET` *(optional, defaults to `40` calls/day, resets at `00:00 UTC` / `05:00 Pakistan time`)*
- `BUDGET_ENFORCED` *(keep unset/`0` on initial deploy before `005`; set to `1` in Vercel after running `proposals/005_gemini_daily_budget.sql` so missing `SUPABASE_SERVICE_ROLE_KEY` or RPC errors deny live Gemini calls cleanly)*

---

## 6. Meta Ad Library API Verification & Scraping ToS Risk (Plain-English — Not Legal Advice)

- **Does Meta's official Ad Library API cover commercial ads in Pakistan?**  
  **No.** Meta's official Graph API `ads_archive` endpoint restricts **commercial (non-political) ads** strictly to ads delivered to the **EU or UK** (required under the EU Digital Services Act). For **Pakistan (`ad_reached_countries=["PK"]`)**, the official API only returns ads classified under **Social Issues, Elections, or Politics** (even when `ad_type=ALL` is passed) and requires identity verification + a Meta Developer App token. Active commercial/e-commerce Pakistani ads are visible on the public web page (`facebook.com/ads/library/`), not via the API.
- **Plain-English ToS & Legal Risk of Scraping Meta Pages:**
  - **Terms of Service conflict:** Meta's Terms of Service and Automated Data Collection Terms prohibit automated scraping of `facebook.com` without prior written permission. Running scheduled headless Playwright scrapes violates Meta's ToS, which carries practical risks: IP/CI runner blocking, CAPTCHA/login walls breaking ingestion, account bans if an authenticated cookie (`META_STORAGE_STATE_B64`) is ever used, and (at scale or if monetized) potential cease-and-desist notices from Meta.
  - **Public business phone numbers (`ads.whatsapp_number` & inline numbers):** Full extracted numbers are retained **only** in the private Supabase database for funnel detection. Public visitors receive masked middle digits (e.g., `+92 300 ****901`) across `/api/ads`, `/api/brands`, `/api/lab` AI prompts, and the Ad Detail Drawer (documented in `/privacy`), alongside the responsive `muhammad.kamal.hq@gmail.com` removal channel.
  - **Practical posture for a side/portfolio project:** Never attach a personal Facebook login session cookie, keep crawl volume polite (current 8h cron, small queries), clearly state non-affiliation with Meta (done on `/privacy` & `/terms`), and do not monetize/resell scraped Meta media or personal phone lists without independent legal counsel. *(This summary is engineering risk guidance, not legal advice.)*

---

## 7. Items Deliberately NOT Changed & CSP Pre-Enforcement Checklist

1. **Enforcing `Content-Security-Policy` (Stays `Content-Security-Policy-Report-Only` for 7 days):**
   - **Shipped now in `web/vercel.json`:** `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: https://*.fbcdn.net; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`
   - **What to test before flipping `Content-Security-Policy-Report-Only` -> `Content-Security-Policy`:**
     1. Open DevTools Console on every view (`/`, `/explorer` + Ad Detail Drawer, `/patterns` + Price Checker, `/brands` + Brand Detail Drawer, `/lab` Grader & Playbook, `/pipeline`, `/privacy`, `/terms`) and confirm **0 CSP violation messages**.
     2. Confirm self-hosted `DM Sans` and `JetBrains Mono` load cleanly from `/assets/*.woff2` with zero visual regression.
     3. Confirm Meta ad thumbnails load cleanly (`https://*.fbcdn.net`); check if Meta uses any other thumbnail host (e.g., `*.cdninstagram.com`) on video/Instagram creatives — add that host to `img-src` BEFORE enforcing!
     4. Confirm dynamic inline `style={{ ... }}` bars & radial score ring render cleanly under `style-src 'self' 'unsafe-inline'`.
2. **Live Supabase SQL (`proposals/004` & `proposals/005`):** Not applied automatically; follow deploy-code-first order.
3. **Dev-only `@vercel/node` transitive advisories:** Zero prod impact; skipped breaking major overrides.

---

## 8. Commits Made, License Check & 30-Day Follow-Up

### Commits on `security-compliance-audit`
1. `9870dff` — `fix(security): harden .gitignore env rules and remove hardcoded legacy postgres password`
2. `6cbe62d` — `fix(pipeline): add 5MB GraphQL response cap, CI read-only permissions, and ID validation`
3. `0b8fab3` — `fix(api): prevent PostgREST injection, service_role read fallback, verbose errors, and public focus_note storage`
4. `b4ff9e4` — `fix(web): add non-breaking HTTP security headers and harden external links/media`
5. `9cf4d5b` — `feat(compliance): add Privacy Policy and Terms of Service pages linked from footer`
6. `5540632` — `docs(security): add Supabase SQL hardening proposals and SECURITY_AUDIT.md`
7. `99e83b2` — `docs(db): add read-only preflight/postverify SQL, deploy-first order, and Gemini daily budget proposal`
8. `c8375b1` — `fix(api): add DB-backed daily Gemini budget, per-IP rate limit, and negative price check`
9. `6b6a127` — `feat(web): self-host fonts, add CSP-Report-Only header, and add web test script`
10. `173de07` — `docs(legal): clarify Meta non-affiliation and honest Ad Library web-scraping source`
11. `84c75d6` — `test(web): add 13 offline mocked API tests, MANUAL_TEST_CHECKLIST, and update SECURITY_AUDIT`
12. *(Final commits)* — Public phone/WhatsApp masking (`+92 300 ****901`) across APIs/drawer/Privacy Policy, `05:00 Pakistan time` reset message, `ai_briefs` focus_note read-only inspect SQL, and expanded offline test suite.

### License Check
MIT License (`LICENSE`, Copyright © 2026 Muhammad Kamal). All direct production deps — including newly added `@fontsource/dm-sans` (OFL-1.1 / MIT) and `@fontsource/jetbrains-mono` (OFL-1.1 / MIT) — are permissive and compatible with MIT.

### 30-Day Follow-Up
- [ ] Day 1: Confirm Vercel env vars -> wait for green Vercel deploy -> inspect `ai_briefs` rows -> apply `004` & `005` -> run `004_postverify_check.sql` -> add Vercel Firewall rule on `POST /api/lab`.
- [ ] Day 3: Complete `MANUAL_TEST_CHECKLIST.md` on live Vercel URL; verify 0 `CSP-Report-Only` console violations (check for `*.cdninstagram.com` thumbnails).
- [ ] Day 7: Promote `Content-Security-Policy-Report-Only` -> `Content-Security-Policy` once clean.
- [ ] Day 30: Review `api_daily_usage` counts, Supabase DB storage (<500 MB), and `pnpm --dir web audit --prod`.
