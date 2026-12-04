# AdLens PK v2 — Pre-Merge & Post-Deploy Manual Test Checklist

> **Branch:** `security-compliance-audit`  
> **Rule:** Every check below takes **under 2 minutes** and verifies live behavior without spending Gemini quota or mutating production data (except the optional marked Playbook check).  
> **Automated counterpart:** Run `npm --prefix web test` (18 offline mocked API/security tests — 0 Gemini calls, 0 real DB writes) and `pytest pipeline/tests/` (7 offline pipeline tests).

---

## Pre-Deploy Automated Gate (< 15 seconds locally)

- [ ] **Pipeline unit tests:** `.\.venv\Scripts\python.exe -m pytest pipeline/tests/ -p no:cacheprovider -v` -> `7 passed`.
- [ ] **Web mocked API & security tests:** `npm --prefix web test` -> `18 passed` (covers all 6 views, anon-key least privilege, missing env clean 500, PostgREST injection defense, phone/WhatsApp masking across APIs & drawer, 30-min cooldown, non-persisted brief UI, DB daily budget 429 + `BUDGET_ENFORCED=1` fail-closed 503, per-IP 429, `error_summary` exclusion, URL sanitization).
- [ ] **Web production build:** `npm --prefix web run build` -> 0 TypeScript errors, self-hosted `dm-sans-*.woff2` and `jetbrains-mono-*.woff2` emitted in `web/dist/assets/`.

---

## View-by-View Live Smoke Checks (Tagged by Commit · < 2 min each)

### 1. Market Pulse (`/`)
*Commits: `0b8fab3` (anon key least privilege & allowlist validation), `b4ff9e4` (HTTP headers), `6b6a127` (self-hosted fonts + `CSP-Report-Only`)*
- [ ] Open `/` on Vercel Preview (or live after merge).
- [ ] Confirm all **5 KPI cards** load real non-zero numbers (`Active PK ads`, `Tracked brands`, `COD adoption`, `WhatsApp funnels`, `30d+ survivors`).
- [ ] Switch timeframe tabs (`7D` / `30D` / `90D`) and top-bar **Global Industry Filter** (`All industries` -> `Fashion`) -> confirm KPIs and charts update without errors.
- [ ] Click a brand under **Top scaling brands** -> jumps cleanly to Brands with Brand Detail Drawer open.
- [ ] **Fonts & CSP check (DevTools -> Network + Console):** Confirm zero requests to `fonts.googleapis.com` / `fonts.gstatic.com`, `DM Sans` & `JetBrains Mono` render from your own domain, and zero CSP-Report-Only violations appear in Console.

### 2. Ad Explorer + Detail Drawer (`/explorer`)
*Commits: `0b8fab3` (PostgREST injection fix & URL sanitization), `b4ff9e4` (`no-referrer` thumbnails & `noopener noreferrer`)*
- [ ] Open **Ad explorer** -> confirm active Pakistani ad cards render with thumbnails (or clean monogram fallback).
- [ ] Toggle `COD`, `WhatsApp`, open `Filters` -> toggle `30d+ Survivors`, and switch Sort (`Longest running`, `Most variants`, `Newest`) -> confirm list updates cleanly.
- [ ] **Injection smoke test:** Type `lawn*,is_active.eq.false)` in the search box -> confirm **no 500 error** (returns clean 0 or normal filtered results).
- [ ] Click `Inspect ->` on any card -> **Ad Detail Drawer** slides open showing full copy, extracted PKR/COD/WhatsApp metadata, snapshot history sparkline, and **View on Meta Ad Library** button.
- [ ] **Phone masking check (Drawer + Network):** Confirm WhatsApp/phone numbers show masked middle digits (`+92 3XX ****XXX`) both in the Drawer (`WhatsApp` row and ad copy) and inside `/api/ads` JSON responses (zero full unmasked mobile digits exposed publicly).
- [ ] Inspect thumbnail `<img>` in DevTools -> `referrerpolicy="no-referrer"` present; Meta external link has `rel="noopener noreferrer"`.

### 3. Winning Patterns + PKR Price Checker (`/patterns`)
*Commits: `0b8fab3` (industry allowlist & JSON body validation), `c8375b1` (negative PKR price validation)*
- [ ] Open **Winning patterns** -> click 2–3 industry pills (`Fashion`, `Electronics`, `Beauty & Health`) -> confirm 4 survivor insight cards, honest survivor count badge, and 6-bucket PKR price bar chart render.
- [ ] Enter `2999` in **Where does your price sit?** -> click **Check market position** -> confirm percentile bar, tier label, and recommendation appear.
- [ ] Enter `-50` or `abc` -> confirm clean validation error (HTTP 400, no crash).

### 4. Brands Directory + Brand Detail Drawer (`/brands`)
*Commits: `0b8fab3` (`v_brand_intelligence` anon read, `page_id` validation, `page_url` sanitization)*
- [ ] Open **Brands** -> confirm directory table loads hundreds of Pakistani brands with active ads, max variants, survival days, COD %, and median PKR price.
- [ ] Type a brand name in **Find a Pakistani brand...** -> confirm smooth filtering without PostgREST errors.
- [ ] Click any brand row -> **Brand Detail Drawer** slides open with brand KPIs and tracked creatives list (any inline Pakistani phone numbers in tracked ad copy are masked as `+92 3XX ****XXX`).

### 5. Ad Copy Lab — Grader & AI Strategy Playbook (`/lab`)
*Commits: `0b8fab3` (non-persisted `focus_note`, 30-min cache-bust cooldown, prompt delimiting), `c8375b1` (DB daily Gemini budget + per-IP rate limit), `99e83b2` (`proposals/005`)*
- [ ] **Ad Copy Grader tab (0 Gemini calls):** Keep pre-filled Pakistani khaddar copy -> click **Score against winners** -> confirm score ring updates (`0–100`), badge says `Statistical Benchmark v1`, and recommendations render.
- [ ] **AI Strategy Playbook tab (cached check — 0 Gemini calls if cached):** Switch to **AI strategy playbook** -> confirm playbook loads (`Market Whitespace`, `Recommended Angle`, 3 copyable Roman-Urdu/EN hooks, `Offer & Funnel`, `Evidence` footer). Click **Copy hook** -> shows `Copied!`.
- [ ] **Custom focus note check (does NOT write to DB):** Enter a short product focus (`Unstitched summer lawn Rs 2499`) and click **Generate brief** -> confirm brief renders in UI cleanly even though nothing is saved to `public.ai_briefs`.
- [ ] **30-min cooldown check:** Leave focus note blank and click **Generate brief** twice within 30 minutes -> second call returns `Cached` cleanly without burning extra Gemini quota.

### 6. Pipeline Health (`/pipeline`)
*Commits: `0b8fab3` (11 safe columns only — `error_summary` excluded), `99e83b2` (proposal 004 rollout order)*
- [ ] Open **Pipeline health** -> confirm status banner (`All systems healthy`), Clean Ads count, Acceptance %, cumulative growth chart, 4 Quality Gate rejection bars, and **Recent scheduled runs** table all load cleanly.
- [ ] Confirm DevTools Network response for `/api/pipeline` does **not** include any `error_summary` field.

### 7. Compliance Pages (`/privacy` & `/terms`)
*Commits: `9cf4d5b` (legal routes & footer links), `173de07` (Meta non-affiliation & honest web-scraping disclosure)*
- [ ] Click **Privacy** in sidebar bottom bar (and **Privacy Policy** in page footer) -> URL updates to `/privacy`, page displays **"not affiliated with or endorsed by Meta"**, honest Meta Ad Library web-scraping disclosure, **public phone masking** notice (`+92 300 ****901`), self-hosted fonts note, and `mailto:muhammad.kamal.hq@gmail.com` removal link.
- [ ] Click **Terms** -> URL updates to `/terms`, displays non-affiliation notice, "as-is" disclaimer, MIT license note, and takedown email.
- [ ] Hard-refresh directly on `/privacy` and `/terms` -> Vercel SPA rewrite renders the legal page directly (no 404).

### 8. HTTP Security Headers & Post-SQL Verification (< 2 minutes)
*Commits: `b4ff9e4` (5 enforcing headers), `6b6a127` (`CSP-Report-Only`), `99e83b2` (`proposals/`)*
- [ ] Run `curl -I https://<your-vercel-domain>/` -> verify all 6 headers appear:
  - `x-content-type-options: nosniff`
  - `x-frame-options: DENY`
  - `referrer-policy: strict-origin-when-cross-origin`
  - `permissions-policy: camera=(), microphone=(), geolocation=(), interest-cohort=()`
  - `strict-transport-security: max-age=63072000; includeSubDomains; preload`
  - `content-security-policy-report-only: default-src 'self'; ...`
- [ ] **Deploy code FIRST, then run SQL SECOND, then set `BUDGET_ENFORCED=1`** per [`proposals/README.md`](./proposals/README.md):
  1. Run `proposals/004_preflight_check.sql` (read-only snapshot)
  2. Apply `proposals/004_harden_rpc_and_rls.sql` + `proposals/005_gemini_daily_budget.sql`
  3. Set `BUDGET_ENFORCED=1` in Vercel Production env vars and redeploy so budget RPC errors/missing key fail closed (cached briefs still serve)
  4. Run `proposals/004_postverify_check.sql` + re-check all 6 live views above
  5. Trigger 1 manual GitHub Actions crawl -> verify green!
