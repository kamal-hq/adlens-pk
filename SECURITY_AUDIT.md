# AdLens PK v2 — Application Security & Compliance Audit

> **Audit Date:** 2026-11-27  
> **Branch:** `security-compliance-audit` (branched from `main` @ `c26f446`, never pushed, `main` untouched)  
> **Scope:** Current repository only (`adlens-pk`: `web/`, `pipeline/`, `supabase/`, `.github/`, `legacy/`)  
> **Database Context:** Dedicated Supabase PostgreSQL project (owner confirmed not shared with other apps)  
> **Overall Risk Rating:** **MEDIUM** *(down from **HIGH** after branch fixes; remaining top risks require two 2-minute dashboard actions in Supabase & Vercel)*

---

## 1. Executive Summary & Top 5 Things You Must Do Now

AdLens PK v2 has a clean structural separation (static React/Vite frontend, 6 Vercel Serverless API functions, GitHub Actions Playwright ingestion worker, and RLS-enabled Supabase PostgreSQL) with **zero leaked production API keys in git history or client bundles** and **zero vulnerabilities in production npm dependencies**. However, the audit uncovered **4 High** and **6 Medium** security/compliance issues — including PostgREST filter injection in API routes, an unauthenticated `PUBLIC`-executable `SECURITY DEFINER` RPC function in Supabase, anonymous user inputs persisted into a publicly readable cache table via `service_role`, unthrottled paid Gemini calls, missing HTTP security headers, and Meta scraping ToS / public-phone-number compliance disclosures.

Safe, non-breaking code fixes and compliance pages have been committed on branch `security-compliance-audit`.

### Top 5 Actions for You Now
1. **Apply `proposals/004_harden_rpc_and_rls.sql` in Supabase SQL Editor** *(closes `SEC-03` High & `SEC-05` Medium)* — locks `search_path` on `refresh_brand_rollups()`, revokes `PUBLIC`/`anon` `EXECUTE` so outsiders cannot trigger full-table DB updates, and hides `scrape_runs.error_summary` from direct `anon` reads.
2. **Add a Vercel Firewall Rate Limit rule on `/api/lab`** *(closes `SEC-08` High)* — cap `POST /api/lab` at `10 requests / 60s / IP` so nobody can burn your `GEMINI_API_KEY` quota with custom `focus_note` requests.
3. **Review and merge branch `security-compliance-audit` -> `main` (and redeploy Vercel)** — deploys PostgREST filter sanitization, least-privilege `anon` read enforcement, safe error responses, HTTP security headers, `no-referrer` external thumbnails, and the new `/privacy` & `/terms` pages.
4. **Optionally approve & roll out enforcing Content-Security-Policy (CSP)** *(see Section 7)* — start in `Content-Security-Policy-Report-Only` mode first so Google Fonts and Meta `*.fbcdn.net` thumbnails are verified before enforcement.
5. **Acknowledge Meta Ad Library scraping ToS & opt-out inbox (`muhammad.kamal.hq@gmail.com`)** *(closes `SEC-14`)* — monitor your contact inbox for any Pakistani business/sole-proprietor takedown requests (especially regarding extracted WhatsApp numbers) and plan long-term migration if Meta opens non-political PK access in the official Ad Library API.

---

## 2. Feature Map & Audit Phase Coverage

| Feature | Present | Evidence | Phase | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Repo Recon & Data-Flow Map** | Yes | Full repo inspected | Phase 0 | **Ran** |
| **Secrets, `.env*`, Git History & Bundle** | Yes | 24 commits + working tree + `web/dist/` | Phase 1 | **Ran** |
| **User Login / OAuth / Sessions** | **No** | No auth client, login UI, OAuth, or session cookies (`watchlists` table is an unused Phase 4 stub) | Phase 2 | **Skipped** (`user login not present`) |
| **Supabase PostgreSQL Database** | Yes | `supabase/migrations/001..003`, `web/api/_lib/supabase.ts`, `pipeline/storage/supabase_repo.py` | Phase 3 | **Ran** |
| **File Storage / Uploads** | **No** | No Supabase Storage buckets or upload endpoints | Phase 3/4 | **Skipped** (`file storage not present`) |
| **Server-Side API Functions** | Yes | `web/api/{pulse,ads,patterns,brands,lab,pipeline}.ts` | Phase 4 | **Ran** |
| **External Web Scraping** | Yes | `pipeline/scraper/{graphql_client,dom_fallback}.py` (fixed host `facebook.com`) | Phase 4 | **Ran** |
| **Third-Party APIs** | Yes | Google Gemini API (`web/api/lab.ts`), Supabase PostgREST; archived Meta API (`legacy/src/core/fetcher.py`) | Phase 4 | **Ran** |
| **Payments** | **No** | No payment processor integrated | Phase 4 | **Skipped** (`payments not present`) |
| **Analytics / Non-Essential Cookies** | **No** | Zero analytics SDKs, zero cookies, zero `localStorage`/`sessionStorage` | Phase 5.3 | **Skipped** (`analytics/cookies not present`) |
| **Google OAuth Consent Screen** | **No** | Gemini uses a server-side API key, not OAuth | Phase 5.5 | **Skipped** (`Google OAuth not present`) |
| **Privacy Policy, Terms & License Check** | Yes | `web/src/components/LegalPages.tsx`, `LICENSE` | Phase 5 | **Ran** |
| **Build, Tests & Smoke Verification** | Yes | `pytest pipeline/tests/` + `tsc --noEmit && vite build` | Phase 6 | **Ran** |

---

## 3. Confirmed Findings Table

*(All entries below are **confirmed** with exact `file:line` evidence. No suspected/speculative padding included; one minor suspected operational consideration is separated at the bottom of Section 8.)*

| ID | Severity | Location (`file:line`) | Issue | Status | How to Verify |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **SEC-01** | Medium | `legacy/docker-compose.yml:9,29` (git `8864a8a`) | Hardcoded local Postgres password (`POST****2024`) committed in legacy Compose file and git history (not used by production Supabase). | **Fixed** (working tree) / **Manual action** (optional history scrub) | Inspect `legacy/docker-compose.yml` — now requires `${POSTGRES_PASSWORD:?...}`. |
| **SEC-02** | Low | Git commits `872afa2`, `5fe7dff` (`src/data/browser_state.json`, removed in `73da3e2`) | Anonymous Facebook anti-bot cookies (`rd_challenge`, `datr`, `wd`; **no** `c_user`/`xs` login session cookies) exist in old git history. Already deleted & gitignored (`**/browser_state.json`). | **Manual action** (optional) | Run `git ls-files "*browser_state*"` (empty); `.gitignore` blocks `**/browser_state.json`. |
| **SEC-03** | **High** | `supabase/migrations/002_analytics_views.sql:6-31`, `003_grants.sql:11` | `public.refresh_brand_rollups()` is `SECURITY DEFINER` without `SET search_path` and remains executable by `PUBLIC`/`anon` by default (allows unauthenticated DB full-table update DoS via `/rest/v1/rpc/refresh_brand_rollups`). | **Needs approval** (`proposals/004_harden_rpc_and_rls.sql`) | Apply proposal in Supabase SQL Editor, then run the `curl` checks in `proposals/README.md` (expect 401/403 for `anon`, 200 for `service_role`). |
| **SEC-04** | **High** | `web/api/lab.ts:211-227`, `supabase/migrations/001_initial_schema.sql:139-141` | Anonymous user-submitted `focus_note` was persisted into `public.ai_briefs` via `SUPABASE_SERVICE_ROLE_KEY` with `user_id = NULL`, making other visitors' private product notes/PII publicly readable via `anon` key and allowing unlimited DB row flooding. | **Fixed** (app code) + **Needs approval** (DB RLS defense-in-depth in `proposals/004`) | Call `POST /api/lab?action=brief` with a `focus_note` and verify no new row with `focus_note IS NOT NULL` is written to `public.ai_briefs`. |
| **SEC-05** | Medium | `supabase/migrations/003_grants.sql:14-24`, `web/api/pipeline.ts:43` | `anon` key had `SELECT *` on `public.scrape_runs`, exposing `error_summary` (internal stack/error messages) to direct PostgREST queries. (`web/api/pipeline.ts` also selected `*`.) | **Fixed** (API projection) + **Needs approval** (`proposals/004` column grant) | Apply `proposals/004_harden_rpc_and_rls.sql` and confirm `anon` `GET /rest/v1/scrape_runs?select=error_summary` returns 401/403 while `/api/pipeline` returns 200. |
| **SEC-06** | Low | `web/api/_lib/supabase.ts:16` | Read-only routes silently fell back to `SUPABASE_SERVICE_ROLE_KEY` if `NEXT_PUBLIC_SUPABASE_ANON_KEY` was missing, violating least privilege. | **Fixed** | Inspect `web/api/_lib/supabase.ts:14-21` — read calls strictly require `NEXT_PUBLIC_SUPABASE_ANON_KEY`. |
| **SEC-07** | **High** | `web/api/ads.ts:134-148`, `brands.ts:31-82`, `pulse.ts:45`, `patterns.ts:41` | PostgREST filter injection & unvalidated query interpolation: `industry`, `hook`, `lang`, `media`, `id`, `page_id` were interpolated directly into `eq.<val>`, and search `q` only stripped `(),`, allowing `.` / `*` / `%` operator manipulation inside `.or(...)`. | **Fixed** | Send `?q=a*,is_active.eq.false` or `?industry=foo.bar` to `/api/ads` and verify sanitization/allowlisting via `web/api/_lib/validation.ts` (`tsc --noEmit` green). |
| **SEC-08** | **High** | `web/api/lab.ts:118-205` | Unthrottled paid Gemini endpoint (`POST /api/lab?action=brief`): `force_refresh: true` bypassed the 6h cache on every request (quota burn DoS), and raw `focus_note` was interpolated directly into the LLM prompt without delimiting. | **Partially Fixed** (30-min cache-bust cooldown, length caps, `<user_focus>` delimiting) + **Manual action** (Vercel Firewall rate limit) | Confirm repeated `force_refresh: true` returns `cached: true` within 30 min; configure Vercel WAF rule in Section 5. |
| **SEC-09** | Medium | `web/api/{pulse,ads,patterns,brands,lab,pipeline}.ts` `catch` blocks | Raw `err.message` (including Supabase PostgREST status/hint strings) returned directly to HTTP clients in 500 responses. | **Fixed** | Trigger a server error or inspect `sendServerError()` in `web/api/_lib/validation.ts` — generic message returned to client, detail logged server-side. |
| **SEC-10** | Medium | `web/vercel.json` | Missing HTTP security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`, `CSP`). | **Fixed** (5 safe headers) / **Needs approval** (enforcing CSP) | After deploy, run `curl -I https://<your-vercel-domain>/` and confirm all 5 headers are present. |
| **SEC-11** | Medium | `web/src/App.tsx:232,660`, `web/api/ads.ts:55-84` | External `media_thumb_url` loaded without `https:` validation or `referrerPolicy="no-referrer"`, external `link_url` lacked scheme validation, and external `<a>` lacked `noopener`. | **Fixed** | Inspect `sanitizeHttpUrl()` in `web/api/ads.ts` and `referrerPolicy="no-referrer"` / `rel="noopener noreferrer"` in `web/src/App.tsx`. |
| **SEC-12** | Low | `web/package.json:23` (`@vercel/node` devDependency) | `pnpm audit` reported **0 production dependency vulnerabilities**, and 24 advisories (7 high, 13 moderate, 4 low) exclusively inside dev-only `@vercel/node` (`undici`, `path-to-regexp`, `ajv`, `@fastify/busboy`, `glob`, `minimatch`). Not shipped in production browser bundle; Vercel supplies its own runtime. | **Deliberately not changed** (no patch-level fix available without upstream `@vercel/node` update; zero prod impact) | Run `pnpm --dir web audit --prod` -> 0 vulnerabilities. |
| **SEC-13** | Medium | `.github/workflows/ingest.yml:22,44`, `pipeline/scraper/graphql_client.py:47,102`, `pipeline/storage/supabase_repo.py:122` | GitHub Actions workflow omitted explicit `permissions: contents: read` and used unpinned `pip install`; GraphQL response reader lacked a memory size cap; temp cookie file lacked `0600` mode; PostgREST `in.(...)` lacked ID format validation. | **Fixed** | Inspect `.github/workflows/ingest.yml`, `_MAX_GRAPHQL_RESPONSE_BYTES` in `graphql_client.py`, `_SAFE_AD_ID_RE` in `supabase_repo.py`, and run `pytest pipeline/tests/`. |
| **SEC-14** | **High** (Compliance / Legal) | `pipeline/scraper/graphql_client.py`, `pipeline/enrich/extractor.py:84-97` | Automated Playwright scraping of `facebook.com/ads/library/` conflicts with Meta's Automated Data Collection Terms; storing/displaying extracted Pakistani WhatsApp mobile numbers (`ads.whatsapp_number`) can expose sole-proprietor phone numbers. | **Mitigated** (disclosed + takedown email `muhammad.kamal.hq@gmail.com` in `/privacy` & `/terms`) + **Manual action** (monitor inbox / ToS review) | Visit `/privacy` and `/terms` in the web app and verify takedown contact & Meta non-affiliation notice. |
| **SEC-15** | Low | `.gitignore:29-31` | `.gitignore` matched `.env` and `.env*.local` but not `.env.production` / `.env.staging`. | **Fixed** | Inspect `.gitignore:29-33` — now ignores `.env.*` with `!.env.example`. |

---

## 4. Commits Made on `security-compliance-audit`

*(Branch created from `main` @ `c26f446`; `main` untouched; not pushed.)*

1. `9870dff` — `fix(security): harden .gitignore env rules and remove hardcoded legacy postgres password`
2. `6cbe62d` — `fix(pipeline): add 5MB GraphQL response cap, CI read-only permissions, and ID validation`
3. `0b8fab3` — `fix(api): prevent PostgREST injection, service_role read fallback, verbose errors, and public focus_note storage`
4. `b4ff9e4` — `fix(web): add non-breaking HTTP security headers and harden external links/media`
5. `9cf4d5b` — `feat(compliance): add Privacy Policy and Terms of Service pages linked from footer`
6. *(This commit)* — `docs(security): add Supabase SQL hardening proposals and SECURITY_AUDIT.md`

---

## 5. Manual Actions for You (Click-by-Click Dashboard Steps)

### Action A — Apply Proposed Supabase SQL Hardening (`SEC-03`, `SEC-04`, `SEC-05`)
1. Open **Supabase Dashboard** -> select your **AdLens PK** project -> **SQL Editor** -> **New query**.
2. Paste the contents of [`proposals/004_harden_rpc_and_rls.sql`](./proposals/004_harden_rpc_and_rls.sql) and click **Run**.
3. Follow the verification checklist in [`proposals/README.md`](./proposals/README.md) (confirm `anon` RPC call returns `401`/`403`, Vercel site loads all 6 pages normally, and GitHub Actions workflow still succeeds).
4. *(Optional)* If you previously tested custom `focus_note` briefs in production, run once in SQL Editor:
   `DELETE FROM public.ai_briefs WHERE focus_note IS NOT NULL;`

### Action B — Add Vercel Firewall Rate Limit on `/api/lab` (`SEC-08`)
1. Open **Vercel Dashboard** -> select your **AdLens PK** project -> **Firewall** (left sidebar) -> **Configure** -> **+ New Rule**.
2. Name: `Rate limit Gemini Lab API`.
3. **If**: `Request Path` -> `Starts With` -> `/api/lab` **AND** `Request Method` -> `Equals` -> `POST`.
4. **Then**: `Rate Limit` -> **10 requests** per **60 seconds** per **IP Address** -> Action: `Deny (429)`.
5. Click **Save Rule** -> **Publish Changes**.
6. *(Also in Google AI Studio -> API Keys)*: set a monthly/daily quota alert or free-tier cap on your `GEMINI_API_KEY` so unexpected traffic can never generate surprise charges.

### Action C — Verify Vercel Environment Variables (`SEC-06`)
Because `web/api/_lib/supabase.ts` no longer falls back to `SUPABASE_SERVICE_ROLE_KEY` for read queries, confirm all 4 env vars are set in **Vercel -> Project Settings -> Environment Variables** (Production & Preview):
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` *(Server-only)*
- `GEMINI_API_KEY` *(Server-only)*

### Action D — Optional Git History Cleanup (`SEC-01`, `SEC-02`)
**No production keys need rotation** (verified zero real API/Supabase/Gemini keys were ever committed). Only the legacy local dev password (`POST****2024` in `8864a8a`) and anonymous non-authenticated Facebook cookies (`src/data/browser_state.json` in `872afa2`/`5fe7dff`) exist in old history. If this repository is public and you want a spotless history:
1. Back up the repo first.
2. Install `git-filter-repo` and run:
   ```bash
   git filter-repo --path src/data/browser_state.json --invert-paths
   ```
3. Force-push and ask any collaborators to re-clone. *(Skip if you don't want to rewrite commit SHAs — neither item grants access to any live service.)*

### Action E — Merge & Deploy
When satisfied with the audit diff (`git diff main..security-compliance-audit`):
```bash
git checkout main
git merge --no-ff security-compliance-audit
git push origin main
```

---

## 6. Shared-Database Notes

- Owner confirmed this Supabase project is **dedicated exclusively to AdLens PK** (not shared with other apps).
- Per audit policy, SQL changes were still written as non-destructive proposals under [`proposals/`](./proposals/README.md) with an exact rollback script (`proposals/004_harden_rpc_and_rls_rollback.sql`) and were **not** applied automatically.

---

## 7. Items Deliberately NOT Changed (Risk of Breaking Existing Behavior)

1. **Enforcing `Content-Security-Policy` (CSP) — NEEDS APPROVAL:**
   - *Risk:* An overly strict CSP can block Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`), Meta CDN ad thumbnails (`https://*.fbcdn.net`), or Vite/Tailwind inline styles (`style={{ width: ... }}`).
   - *Recommended Safe Rollout:* Add as `Content-Security-Policy-Report-Only` first in `web/vercel.json`, verify zero console CSP violations across all 6 pages, then switch header name to `Content-Security-Policy`:
     ```text
     default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://*.fbcdn.net; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
     ```
2. **Live Supabase RLS / RPC Permissions (`SEC-03`, `SEC-05`) — NEEDS APPROVAL:**
   - Provided as `proposals/004_harden_rpc_and_rls.sql` + rollback + test plan rather than mutating production DB silently.
3. **Public Visibility of `ads.whatsapp_number` — NEEDS APPROVAL:**
   - Currently surfaced in Ad Explorer Detail Drawer as a core Pakistani D2C intelligence feature (43.9% of tracked ads use WhatsApp funnels). Removing or masking it would change existing app behavior; instead, it is transparently disclosed in `/privacy` with a direct removal inbox (`muhammad.kamal.hq@gmail.com`). If you ever want stronger privacy posture, consider masking the middle digits (`+92 300 ****901`) for unauthenticated visitors.
4. **Dev-Only `@vercel/node` Transitive Advisories (`SEC-12`):**
   - All 24 `pnpm audit` advisories live inside dev-only `@vercel/node` (`0` in production deps). Forcing major overrides on `@vercel/node` subdependencies can break Vercel TypeScript tooling with zero runtime security benefit.
5. **Cookie Consent Banner (Phase 5.3) & Google OAuth Consent Screen (Phase 5.5):**
   - Deliberately skipped because the app uses zero non-essential cookies, zero analytics trackers, and zero OAuth flows.

---

## 8. License Check, Remaining Risks & 30-Day Follow-Up

### License & Attribution Check (Phase 5.6)
- Repository license: **MIT License** (`LICENSE`, Copyright © 2026 Muhammad Kamal).
- Direct production dependencies verified compatible with MIT: `react` (MIT), `react-dom` (MIT), `lucide-react` (ISC), `@google/genai` (Apache-2.0), `tailwindcss` (MIT), `vite` (MIT), `pydantic` (MIT), `playwright` (Apache-2.0), `requests` (Apache-2.0). No GPL/AGPL contamination.

### Remaining Risks & Suspected Operational Considerations
- **Meta Automated Data Collection ToS (`SEC-14`):** Headless scraping of `facebook.com/ads/library/` may be rate-limited, challenged, or objected to by Meta at any time.
- **Unauthenticated Public API Scraping / Abuse:** Until Vercel Firewall rate limiting (Action B) is published, automated bots could call `/api/ads` or `/api/lab` repeatedly.
- **Suspected Future Risk (Phase 4 Auth Prep):** When you later enable Supabase Auth for `public.watchlists`, remember to audit redirect URI allowlists, PKCE flow, session cookies, and confirm `watchlists` RLS (`auth.uid() = user_id`) end-to-end before launch.
- **Suspected Minor Noise (`legacy/`):** `legacy/` still contains archived v1 code (unused in production) and `legacy/requirements.txt` lists deprecated `google-generativeai`. Keep `legacy/` excluded from Vercel deploys (Root Directory = `web` already isolates it).

### 30-Day Follow-Up Checklist
- [ ] Day 1: Run `proposals/004_harden_rpc_and_rls.sql` in Supabase SQL Editor and publish Vercel Firewall rate limit on `POST /api/lab`.
- [ ] Day 3: Merge `security-compliance-audit` -> `main`, verify live `/privacy` & `/terms`, and verify the 5 HTTP security headers via `curl -I`.
- [ ] Day 7: Test the proposed CSP in `Content-Security-Policy-Report-Only` mode on Preview deploy, then promote to enforcing `Content-Security-Policy`.
- [ ] Day 14: Decide whether to mask middle digits of `ads.whatsapp_number` for anonymous visitors or keep full public ad phone numbers with email takedown.
- [ ] Day 30: Re-run `pnpm --dir web audit --prod` and check Supabase free-tier DB size (`< 500 MB`) and GitHub Actions scrape failure rates.
