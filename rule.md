# AdLens PK v2 — Engineering, Data Quality & Workflow Rules

These rules are **hard constraints** for both human contributors and AI coding agents working in this repository. Violating any rule here is a blocker for merging or closing a phase.

---

## 1. Zero-Garbage Data Ingestion Rules

1. **Network-First, Never Raw `<div>` Scraping**
   - Meta Ad Library extraction MUST intercept `/api/graphql/` JSON responses via Playwright network listeners.
   - DOM scraping is allowed *only* as a strict card-root fallback (`dom_fallback.py`) when GraphQL keys break, and MUST NEVER loop over `document.querySelectorAll('div')`.
2. **Deterministic Identity & Hashing Only**
   - Canonical primary key for ads is Meta's numeric `ad_archive_id`.
   - Content deduplication hashes MUST use `hashlib.sha256` on normalized text. **NEVER** use Python's built-in `hash()` (it is randomized per process via `PYTHONHASHSEED`).
   - Canonical primary key for brands is Meta's `page_id` (not raw mutable `page_name` strings).
3. **Strict Pre-Storage Quality Gate**
   - Reject and log (do NOT insert) any record that:
     - Lacks a valid `ad_archive_id` or real `page_name` (never allow `'Unknown'`, `'Video player'`, URLs, or UI button text as `page_name`).
     - Contains leaked Meta UI chrome (`See summary details`, `EU transparency`, `This ad has multiple versions`, `Library ID:`, `Open Drop-down`).
     - Has fewer than 20 non-whitespace characters of real copy + headline.
     - Fails the Pakistan Relevance Gate (foreign political disclaimers, state-media tags, or foreign-only currency `€ / £ / ₹ / KHR` without Pakistani signals).
4. **Honest Survival & Longitudinal Tracking**
   - `days_active` for active ads = `(now - start_date)` in whole days (`>= 1`).
   - `days_active` for inactive ads = `(end_date - start_date)` when `end_date` is known; otherwise `NULL`. **NEVER** compute `now - start_date` on an inactive ad.
   - Re-scraping an existing `ad_archive_id` MUST update `last_seen_at`, `is_active`, `days_active`, `collation_count` and write an `ad_snapshots` checkpoint — never silently drop sightings.
5. **Strict Controlled Vocabularies**
   - `ads.industry` MUST be one of the 8 canonical slugs: `fashion`, `electronics`, `beauty_health`, `food_beverage`, `real_estate`, `education`, `home_living`, `general`. Never persist raw UI labels (`"Fashion"`, `"Health & Beauty"`) or raw search terms.
   - `ads.hook_type` MUST NEVER default blindly to `problem_agitation`. Unmatched hooks map to `product_showcase`, `lifestyle_brand`, or `other`.
6. **Zero Mock Pollution in Production**
   - Never insert synthetic/mock seed data (`mock_ads.json`) into the production Supabase database. Mock fixtures belong strictly under `pipeline/tests/fixtures/` and frontend Storybook/dev states.

---

## 2. Architecture & Security Guardrails

1. **Single Frontend, Single Database**
   - **Frontend:** `web/` (Next.js App Router, built from Figma Pro export). Do NOT add features to or revive legacy PyQt6 (`src/desktop/`) or Streamlit (`src/ui/`) apps.
   - **Database:** Supabase PostgreSQL defined in `supabase/migrations/`. Do NOT create duplicate ORM engines or secondary SQLite production databases.
2. **Frontend / Figma Pro Boundary**
   - Do NOT invent ad-hoc UI redesigns or overwrite Figma Pro layout components arbitrarily. Wire data hooks, types, and API calls cleanly into the Figma Pro component structure.
   - All frontend data fetching MUST go through typed Next.js API routes (`web/src/app/api/*`) or Server Components adhering to the contracts in `architecture.md`.
3. **Secrets & Row-Level Security (RLS)**
   - Every Supabase table MUST have RLS enabled before exposing `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY` MUST NEVER be prefixed with `NEXT_PUBLIC_` or imported in any `'use client'` module.
   - Never commit `.env`, `browser_state.json`, `.db` files, or API tokens to git.
4. **Repository Hygiene**
   - Never commit large binary artifacts (`.csv` > 1 MB, `.db`, `.pkl` > 5 MB, `.pdf`, `.pptx`, `relevance_feedback.jsonl`) into git. Keep the repo lightweight so Vercel builds and GitHub Actions checkouts stay fast (<30s).

---

## 3. AI & ML Honesty Rules

1. **Modern SDK Only**
   - Use the official `google-genai` SDK (Python) or `@google/genai` (TypeScript) targeting `gemini-2.5-flash`. Never use deprecated `google-generativeai` or retired `gemini-1.5-flash`.
   - Always enforce structured JSON output (`response_schema` / Zod validation) and cache generated industry briefs in `ai_briefs` so free-tier quota is preserved.
2. **No Fake ML Claims**
   - Do NOT deploy or advertise an ML survival predictor unless it has been trained on `>= 2,000` clean longitudinal ads with verified survival labels AND achieves cross-validated ROC-AUC `>= 0.70` / beats naive majority baseline by `>= 10%`.
   - Until that threshold is reached, the Ad Copy Grader (`POST /api/lab/grade`) MUST use transparent, deterministic **Statistical Benchmark Scoring** computed directly from live Supabase survivor medians, explicitly labeled `statistical_v1`.
   - When ML is trained in Phase 4, trainer and predictor MUST read/write model artifact paths through a single shared manifest.
3. **Honest Empty / Low-Sample States**
   - If an industry has `< 15` qualifying 30+ day survivor ads, the UI and API MUST display a clear `"Insufficient longitudinal sample"` badge rather than extrapolating fake percentages.

---

## 4. Development & Verification Discipline

1. **Test Offline with Real Fixtures**
   - Every parser, quality gate, extractor, classifier, and season tagger rule MUST have unit tests under `pipeline/tests/` using captured real (anonymized) Meta GraphQL JSON fixtures.
   - Run `pytest` (for `pipeline/`) and `npm run typecheck && npm run build` (for `web/`) before marking any phase task done.
2. **Keep the 5 Project Docs in Sync**
   - Any schema change updates `architecture.md` + `supabase/migrations/`.
   - Any new Meta quirk, anti-bot finding, or architectural decision is logged in `memory.md` immediately.
   - Check off items in `phase-doc.md` only after verified test execution.
3. **Small, Observable Scraper Runs**
   - Every scrape run (local test or GitHub Actions) MUST record a `scrape_runs` summary (`raw_intercepted`, `accepted_count`, `rejected_count`, `rejection_breakdown`) so data quality regressions are caught immediately.
