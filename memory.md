# AdLens PK — Project Memory & Decision Log

> **Purpose:** Persistent engineering memory across sessions. Record architectural decisions, empirical benchmarks, discovered Meta Ad Library quirks, and lessons learned so we never regress or repeat solved mistakes.

---

## 1. v1 Empirical Audit Baseline (2026-11-22)

Before starting the v2 revamp, we audited `adlens_local.db` (`3,298` total rows: `3,245` `playwright_scrape`, `51` `curated_seed`, `2` `live_api`) and the full v1 codebase. These numbers serve as our **before** benchmark:

| Metric | v1 Baseline (Broken) | v2 Target (Phase 1–2) |
| :--- | :--- | :--- |
| Nested-div / substring duplicates | **70.0%** (280/400 sample); 855 exact dupes | **0%** |
| Fake unstable `fb_<hash>` IDs | **47.7%** (1,574 rows) | **0%** (100% real `ad_archive_id`) |
| Missing `days_active` (`NULL`) | **63.4%** (2,091 rows) | **< 5%** |
| Meta UI chrome leaked into `ad_copy` | **44.6%** (1,448/3,245 scraped rows) | **0%** |
| Suspect/broken `page_name` (`Unknown` 162x, `Video player` 151x) | **10.0%** (331 rows) | **0%** |
| Hook classifier skewed to `Problem-Agitation` fallback | **89.7%** (2,959/3,298 rows) | Realistic balanced distribution (<55% max) |
| Industry label fragmentation | **20** inconsistent strings (`fashion` vs `Fashion`, etc.) | **8** strict enum slugs |
| Survival ML accuracy (`status.json`) | **51.48%** (coin flip, disconnected from `predictor.py`) | Honest `statistical_v1` until >=2,000 clean longitudinal ads & ROC-AUC >= 0.70 |
| Historical depth | 5 days only (Aug 29 – Sep 3, 2026), no daily snapshots | Continuous 8h GitHub Actions cron + `ad_snapshots` |

---

## 2. Locked Architectural Decisions (v2 Revamp — 2026-11-22)

- **DEC-001 (Database):** Standardize on **Supabase PostgreSQL (500 MB free tier)** as the single production database. Automatically stays active (avoiding 7-day free-tier pause) via scheduled GitHub Actions ingestion writes. 500 MB holds ~150k–220k clean text ads + longitudinal snapshots.
- **DEC-002 (Runtime & Hosting):** Deploy **Next.js (App Router, TypeScript)** on **Vercel (free Hobby tier)** for both frontend and `/api/*` Route Handlers; run the **Python Playwright GraphQL scraper + enricher** on **GitHub Actions Cron (free)** writing directly to Supabase. Eliminates maintaining/waking a separate Python backend server.
- **DEC-003 (Frontend Workflow):** User builds the 6-screen web UI in **Figma Pro** using the master prompt in `design.md` and drops the exported code folder into `web/`. Assistant does NOT rewrite UI from scratch; assistant wires typed API routes and real Supabase/Gemini data into `web/`.
- **DEC-004 (Access Model):** Launch as a **public read-only intelligence dashboard** first (RLS enforcing read-only `anon` access); gate personal Competitor Watchlists and Saved Briefs behind Supabase Auth in Phase 4.
- **DEC-005 (Governance):** Maintain 5 canonical root docs (`architecture.md`, `rule.md`, `phase-doc.md`, `design.md`, `memory.md`) and execute strictly phase-by-phase.
- **DEC-006 (Product Scope Reduction):** Consolidate v1's 16 fragmented PyQt6 pages + Streamlit app into **6 high-signal web views**: Market Pulse, Ad Explorer, Winning Patterns & Pricing, Brands, Ad Copy Lab, and Pipeline Health.

---

## 3. Known Technical Traps (Do Not Repeat)

1. **Meta DOM Scraping Is Fundamentally Broken for Ad Library:** Iterating `document.querySelectorAll('div')` extracts parent, child, and grandchild containers of the same ad with different prefixes, bypassing prefix-based deduplication and losing `Library ID` / `start_date` on child nodes. Always intercept `/api/graphql/` network responses first.
2. **Python `hash()` Breaks Cross-Run Dedup:** Python randomizes `hash()` per process (`PYTHONHASHSEED`). Always use `hashlib.sha256` for content hashes.
3. **Inactive Ad Duration Inflation:** Meta Ad Library shows `21 May 2024 - 6 Nov 2025` for inactive ads. Computing `now - start_date` produces fake `600+` day survivors. Always compute `end_date - start_date` when inactive, and default live ingestion to `active_status=active`.
4. **`country=PK` Still Returns Global/Foreign Ads:** Global advertisers targeting worldwide (EU transparency notices, China state media `CGTN`, Indian/European retail) appear under `country=PK`. Must run an explicit Pakistan Relevance Gate before DB insertion.
5. **Lunar Calendar Drift (`season_tagger.py`):** Ramzan and Eid shift ~11 days earlier every Gregorian year (Ramzan 2026 started mid-Feb, not March–April). Use explicit 2025–2028 date lookup tables instead of fixed month integers.
6. **Trainer/Predictor Drift:** v1 `trainer.py` wrote `gbc_model_<timestamp>.pkl` while `predictor.py` only loaded hardcoded `adlens_classifier.pkl`. Any Phase 4 ML pipeline must share one manifest path.
7. **Gemini SDK Migration:** `google-generativeai` and `gemini-1.5-flash` are deprecated/retired. Use `google-genai` (Python) / `@google/genai` (Node/TS) with `gemini-2.5-flash`.
8. **`batch_collect.py` Dict Bug:** `get_all_ads()` returned dicts, while `generate_dynamic_terms()` used `getattr(ad, 'industry', None)` — silently returning `[]` every time. Use strict Pydantic models or typed schemas end-to-end.
9. **Unicode Bold Fonts in Pakistani Ad Copy (Confirmed in Spike 2026-11-22):** Local advertisers heavily use Unicode math bold/sans-serif text (`𝗣𝗥𝗜𝗖𝗘 1750/-`, `𝐅𝐋𝐀𝐓 3𝟬% 𝗢𝗙𝗙`). Always run `unicodedata.normalize("NFKC", text)` before regex extraction (keep original text for display).
10. **Dynamic Catalog Placeholders & `end_date` Semantics (Confirmed in Spike 2026-11-22):** `DPA` ads can have `snapshot.title == "{{product.name}}"` (fall back to `cards[0].title` when `{{` is present). Meta also populates `end_date` with the latest delivery timestamp even when `is_active == true`, so always check `is_active` first when computing `days_active`.
11. **`supabase/` Folder Shadows `supabase-py` Package:** Having `supabase/migrations/` at the repo root shadows `import supabase` in Python. Solved permanently by talking directly to Supabase PostgREST via `requests` in `pipeline/storage/supabase_repo.py` (lighter, faster CI installs, zero shadowing).
12. **Supabase Explicit Role Grants Required:** New Supabase projects require explicit `GRANT USAGE/SELECT/ALL` statements (`supabase/migrations/003_grants.sql`) in addition to RLS policies, otherwise PostgREST returns `42501 permission denied`.
13. **GitHub Actions Secret Mapping:** User configured `NEXT_PUBLIC_SUPABASE_URL` (not `SUPABASE_URL`). `.github/workflows/ingest.yml` maps `SUPABASE_URL: ${{ secrets.SUPABASE_URL || secrets.NEXT_PUBLIC_SUPABASE_URL }}`.

---

## 4. Phase 1.1 GraphQL Spike Results (2026-11-22)

- **Query:** `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=PK&q=lawn%20sale` (`headless=True`, 3 scrolls, ~15s runtime).
- **Result:** **4 GraphQL responses -> 28 unique canonical ads intercepted** (0 nested-div duplicates, 0 UI chrome leaks, 100% real `ad_archive_id` & `page_id`, 100% valid `start_date`, real `cta_type` including `WHATSAPP_MESSAGE`, real `display_format` including `VIDEO`/`IMAGE`/`DPA`, real `publisher_platform` including `WHATSAPP`/`THREADS`, real `page_categories` & `page_like_count`, and clean boolean flags `state_media_run_label`, `disclaimer_label`, `is_aaa_eligible`).
- **Validated Quality Gate Need:** 1 of top 8 (`Games 4 Sale`, `page_categories: ["Games/toys"]`, `is_aaa_eligible: true`) matched `"lawn sale"` via `"Lawn Mowing Simulator"` — easily caught by our `page_categories` + PK Relevance Gate.

---

## 5. Phase 1 Live Verification Results (2026-11-22)

- **Run:** `python -m pipeline.run_ingest --industries fashion,electronics,beauty_health --queries-per-industry 2 --max-per-query 25 --dry-run` (58s headless).
- **Results:** 139 intercepted -> **87 clean Pakistani ads accepted**, **52 rejected** (`duplicate_content_hash`: 43, `low_pk_relevance`: 7, `duplicate_ad_id`: 2).
- **Quality Bars Met (All 7/7 Exit Criteria):**
  - Real numeric Meta IDs: **100.0%** (87/87) vs v1 50.6%
  - Valid `days_active`: **100.0%** (87/87) vs v1 36.6%
  - UI Chrome leaks: **0%** vs v1 44.6%
  - Broken `page_name`: **0%** vs v1 10.0%
  - PKR price capture: **42.5%** (37/87) vs v1 18.3%
  - COD capture: **36.8%** (32/87) vs v1 8.7%
  - WhatsApp funnel capture: **26.4%** (23/87)
  - Hook distribution: `direct_offer` 33 (37.9%), `other` 17 (19.5%), `product_showcase` 14 (16.1%), `curiosity_question` 7 (8.0%), `lifestyle_brand` 5 (5.7%), `urgency_fomo` 4 (4.6%), `social_proof` 4 (4.6%), `problem_agitation` 3 (3.4%) — v1's 89.7% bias eliminated.
  - Media formats: `video` 29, `image` 25, `dpa` 20, `dco` 8, `carousel` 5 — v1's 100% hardcoded `image` eliminated.
- **Note on Figma Pro Export (`Design Ad Intelligence Dashboard`):** Built as a clean Vite + React 19 + Tailwind v4 editorial terminal UI with all 6 screens. Strategy for Phase 3: move into `web/` preserving 100% of the visual design, and deploy to Vercel as Vite frontend + Vercel Serverless `/api/*.ts` functions talking to Supabase + Gemini 2.5 Flash.

---

## 6. Live Cloud Seed Run & Current Status (2026-11-22)

- **Phase 2 Live Supabase Seed Run (All 8 Industries, 2m15s headless):**
  - 355 intercepted -> **262 clean Pakistani ads inserted**, 93 rejected (`duplicate_content_hash`: 70, `low_pk_relevance`: 12, `duplicate_ad_id`: 10, `copy_too_short`: 1).
  - 100.0% real Meta IDs, 100.0% valid `days_active`, 43.9% WhatsApp funnels, 29.8% PKR prices, 22.5% COD.
  - Hardened `document.body?.scrollHeight` null-guard in `pipeline/scraper/graphql_client.py` after one transient empty-body load on `earbuds Pakistan COD`.
- **Completed:**
  - Phase 0 Cleanup (`v1-desktop-archive` tag, `legacy/` isolation, clean v2 structure).
  - Phase 1 Zero-Garbage Pipeline (`pipeline/`, 7/7 offline `pytest`, live verification passed).
  - Phase 2 Supabase Cloud DB + 12/12 RLS/grants validation + initial 262-ad live seed + `.github/workflows/ingest.yml` 8h cron ready.
  - Phase 3 `web/` Frontend (Figma Pro UI preserved pixel-for-pixel) + 6 Vercel Serverless `/api/*.ts` routes built cleanly (`tsc --noEmit && vite build`, 0 errors, 3.70s).
- **Next Up (User Launch Actions):**
  1. Commit & push v2 revamp to GitHub -> triggers/enables the 8-hour `.github/workflows/ingest.yml` cron (can test via Actions -> Run workflow immediately).
  2. Connect repo to **Vercel** with `Root Directory = web` and the 4 env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`) -> live URL!
  3. Phase 4 later: Supabase Auth for personal Watchlists + optional Gemini batch hook tagger + real longitudinal ML once 30d of `ad_snapshots` accumulate.
