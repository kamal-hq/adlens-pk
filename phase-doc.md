# AdLens PK v2 — Phased Execution Roadmap

> **Operating Rule:** Do not advance to the next phase until all Exit Criteria of the current phase are empirically verified.

---

## Phase 0 — Governance, Docs & Repo Cleanup
**Goal:** Establish clean engineering guardrails and clear out v1 architectural sprawl before writing v2 code.

### Tasks
- [x] Audit v1 codebase and run empirical data-quality check on `adlens_local.db`
- [x] Lock v2 stack decisions (Next.js/Vercel + Supabase + GitHub Actions Python worker + Figma Pro UI)
- [x] Create canonical 5-doc operating system (`architecture.md`, `rule.md`, `phase-doc.md`, `design.md`, `memory.md`)
- [x] Update `.gitignore` to exclude local DBs (`*.db`), heavy Kaggle CSVs (`src/data/kaggle/`), presentation decks (`*.pptx`, `*.pdf`), pickled models (`*.pkl`), and `browser_state.json`
- [x] Move/archive legacy v1 code (`src/desktop/`, `src/ui/`, `src/core/database.py`) or isolate into `legacy/` branch/folder so v2 starts clean in `pipeline/`, `supabase/`, and `web/`
- [x] Update `.env.example` to reflect v2 Supabase + Gemini + Pipeline env contract

### Exit Criteria
- All 5 root docs exist and are mutually consistent.
- Repo working tree has clean separation for `pipeline/`, `supabase/`, and `web/`.
- No duplicate DB engines or unignored multi-MB binaries in active v2 paths.

---

## Phase 1 — Zero-Garbage GraphQL Scraper & Enrichment Pipeline (`pipeline/`)
**Goal:** Prove and ship a rock-solid, headless-compatible Meta Ad Library ingestion pipeline with **zero nested-div duplicates** and **zero UI chrome leaks**.

### Tasks
- [x] **1.1 GraphQL Interception Spike**: Verified headless Playwright `/api/graphql/` interception for `country=PK&active_status=active` (4 responses -> 28 unique canonical ads in ~15s, 0% duplicates, 0% UI leaks, full `page_categories`/`cta_type`/`display_format`/`start_date` confirmed)
- [x] **1.2 Strict Parser & DOM Fallback**: Implemented `pipeline/scraper/parser.py`, `graphql_client.py`, and `dom_fallback.py` (handles GraphQL + inline SSR payloads + `{{product.*}}` DPA placeholders)
- [x] **1.3 Quality & Pakistan Relevance Gate**: Implemented `pipeline/quality/gate.py` & `pk_relevance.py` with SHA-256 dedup, UI-chrome guard, `page_categories` & EU/state-media/foreign-currency blocking
- [x] **1.4 Rebuilt Pakistani Enricher (`pipeline/enrich/`)**: Implemented NFKC-normalized `extractor.py`, honest 8-category `classifier.py`, 2025–2028 Hijri `season_tagger.py`, and `pipeline.py`
- [x] **1.5 Offline Unit Test Suite**: `pipeline/tests/test_pipeline_v2.py` passes **7/7** on real captured Meta GraphQL fixtures
- [x] **1.6 Live Quality Verification Run**: 6 queries across `fashion`, `electronics`, `beauty_health` in 58s -> **139 intercepted, 87 clean PK ads, 52 blocked (43 dupes, 7 low-PK, 2 dup IDs)**; 100% real Meta IDs, 100% valid `days_active`, 0% UI leaks, 0% broken page names, balanced 8-hook distribution, 42.5% PKR price detection, 36.8% COD, 26.4% WhatsApp

### Exit Criteria (Hard Quality Bars)
- `pytest pipeline/tests/` passes 100%.
- Live verification run (50+ ads) achieves:
  - **0%** nested-div / substring duplicates
  - **0%** UI metadata leaks in `ad_copy`
  - **>= 95%** real numeric `ad_archive_id` & `page_id`
  - **>= 95%** valid non-null `days_active` (with inactive ads using `end_date - start_date`)
  - **0%** `'Unknown'` / `'Video player'` `page_name`s
  - No single `hook_type` exceeding **55%** artificially due to fallback bias
  - **100%** rows conforming to the 8 canonical `industry` slugs

---

## Phase 2 — Supabase PostgreSQL & Automated GitHub Actions Growth
**Goal:** Stand up the free cloud Postgres database and automate 8-hour longitudinal ingestion so the database grows reliably every day without manual runs.

### Tasks
- [x] Create Supabase project and run `supabase/migrations/001_initial_schema.sql` & `002_analytics_views.sql` (`brands`, `ads`, `ad_snapshots`, `scrape_runs`, `ai_briefs`, `watchlists`, `v_market_pulse_kpis`, `v_daily_volume`, `v_brand_intelligence`, `refresh_brand_rollups`)
- [x] Run `supabase/migrations/003_grants.sql` in Supabase SQL Editor and verified 12/12 live checks (all tables, views, RPC, and RLS anon read-only / write-blocked)
- [x] Implement `pipeline/storage/supabase_repo.py` via native PostgREST (`requests`) with idempotent upserts (`brands`, `ads`, `ad_snapshots`, `scrape_runs`)
- [x] Implement `pipeline/run_ingest.py` covering all 8 industries with curated Pakistani search seeds
- [x] Create `.github/workflows/ingest.yml` running headless Playwright on an 8-hour cron schedule + `workflow_dispatch` manual trigger
- [x] Configure GitHub Actions Secrets (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`)
- [x] Executed initial all-8-industries live Supabase seed run (**262 clean Pakistani ads**, 93 rejected, 100% real IDs & `days_active`, `scrape_runs` + `ad_snapshots` + `brands` rollups populated)

### Exit Criteria
- GitHub Actions workflow completes cleanly in `< 12 minutes` per run with zero unhandled crashes.
- Supabase contains `>= 500` verified clean Pakistani ads across all 8 industries.
- `ad_snapshots` shows multi-run longitudinal continuity and `scrape_runs` shows clean acceptance/rejection metrics.
- Database size check confirms comfortable headroom within 500 MB free tier.

---

## Phase 3 — Figma Pro Frontend Integration & Live Vercel Launch (`web/`)
**Goal:** Drop in the user's Figma Pro UI code, wire every screen to live Supabase-backed Next.js API routes + Gemini 2.5 Flash, and go live on Vercel.

### Tasks
- [x] User generated the 6-screen web UI in Figma Pro (`Design Ad Intelligence Dashboard`) and moved into `web/` preserving 100% of the editorial CSS/design
- [x] Standardized `web/` as clean Vite + React 19 + Tailwind v4 + Vercel Serverless `/api/*.ts` functions (`web/vercel.json`, `web/vite.config.ts`)
- [x] Built shared server-side Supabase PostgREST client (`web/api/_lib/supabase.ts`) & Pakistani analytics engine (`web/api/_lib/analytics.ts`)
- [x] Implemented all 6 Vercel Serverless API endpoints:
  - `GET /api/pulse`
  - `GET /api/ads` (multi-facet Explorer + `?id=` Ad Detail & snapshot timeline)
  - `GET & POST /api/patterns` (Winning Patterns + interactive PKR Price Position Checker)
  - `GET /api/brands` (Brand Directory + `?page_id=` Brand Detail Drawer)
  - `POST /api/lab` (`statistical_v1` Copy Grader + `@google/genai` Gemini 2.5 Flash Playbook with 6h `ai_briefs` caching)
  - `GET /api/pipeline` (Live `scrape_runs`, dataset growth, Quality Gate rejection breakdown)
- [x] Wired all 6 Figma Pro views in `web/src/App.tsx` with loading skeletons, empty states, interactive drawers, and verified `tsc --noEmit && vite build` passes cleanly (0 errors, 3.70s build, 83 KB gzip)
- [x] Deployed `web/` to Vercel (live production URL) & verified GitHub Actions 8-hour scheduled ingestion workflow runs cleanly
- [x] Created bespoke AdLens PK brand favicon (`favicon.svg`, `favicon.png`, `apple-touch-icon.png`) matching the top-left editorial logo mark

### Exit Criteria
- Live Vercel URL loads all 6 pages with real Supabase data and zero console/hydration errors.
- `npm run typecheck && npm run build` passes cleanly.
- Ad Explorer filters, Price Positioning Checker, Brand Profile deep-dive, Copy Grader, and Gemini Strategy Brief all work end-to-end in production.
- Pipeline Health page reflects real GitHub Actions ingestion runs.

---

## Phase 4 — Auth Watchlists, AI Batch Enrichment & Real Survival ML
**Goal:** Turn the live public intelligence platform into a sticky daily tool with personal watchlists, higher-accuracy vernacular AI tagging, and genuine longitudinal ML.

### Tasks
- [ ] Enable Supabase Auth (Google + Email Magic Link) in `web/` exclusively for saving Watchlist brands & personal Strategy Briefs
- [ ] Implement `GET/POST/DELETE /api/watchlist` with user-scoped RLS and "New Creatives Since Last Visit" badges
- [ ] Add optional Gemini 2.5 Flash batch enrichment in `pipeline/enrich/ai_tagger.py` for ambiguous hook/angle classification on newly inserted ads (strictly within free-tier rate budget)
- [ ] *(Gated on >= 30 days of `ad_snapshots` and >= 2,000 clean ads)* Train real survival ML classifier with unified trainer/predictor manifest; promote to `ml_v2` in `/api/lab/grade` ONLY if CV ROC-AUC `>= 0.70`
- [ ] *(Optional)* Mirror top survivor ad thumbnails to Cloudflare R2 (10 GB free) to prevent Meta CDN URL expiration

### Exit Criteria
- Authenticated users can watch Pakistani brands and see newly launched creatives automatically after each 8-hour crawl.
- Any ML score served in production passes the strict accuracy bar in `rule.md`.
