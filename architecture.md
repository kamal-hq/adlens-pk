# AdLens PK v2 — System Architecture

> **Version:** 2.0 (Web & Cloud Revamp)  
> **Status:** Architecture Locked — Phase 0  
> **Maintainer:** Muhammad Kamal  
> **Stack:** Next.js (App Router, TypeScript, Tailwind) on Vercel · Supabase (PostgreSQL + Auth + Views) · Python 3.12 + Playwright on GitHub Actions Cron · Gemini 2.5 Flash (`google-genai`)

---

## 1. Product Thesis (Why AdLens PK Exists)

Global ad intelligence tools (AdSpy, BigSpy, Foreplay) cost $150–$300/month and miss three structural realities of Pakistani digital commerce:

1. **Vernacular & Script Reality** — High-converting Pakistani ads mix English, Roman-Urdu (*fauri, bachat, asli, muft delivery, mangwayen*), and Urdu script (`اردو`).
2. **Local Commercial Mechanics** — Cash on Delivery (COD), Click-to-WhatsApp (`wa.me` / `03xx` numbers) vs website checkout funnels, and PKR price psychology (`Rs. 1,499`, `2,500/-`).
3. **True Longitudinal Memory** — Knowing which ads survive 30+ days, which brands are actively scaling creative variants (`collation_count`), and how offers shift across Pakistan's commercial calendar (Ramzan, Eid-ul-Fitr, Eid-ul-Adha, 14 August, 11.11 / Blessed Friday, Winter Lawn/Khaddar).

**Core Design Principle:** *Zero Garbage In, Zero Fake Insights Out.* Every chart, ratio, and score in v2 must come from verified, deduplicated, Pakistan-relevant Meta Ad Library payloads tracked longitudinally over time.

---

## 2. System Topology ($0/Month Production Stack)

Vercel Serverless Functions cannot run headless Chromium or persist a growing SQLite file. AdLens PK v2 decouples **ingestion** from **serving** so the entire production system runs on permanent free tiers with zero backend cold-start servers:

```text
┌──────────────────────────────────────────────────────────────────────────┐
│  SCHEDULED INGESTION WORKER (GitHub Actions Cron — every 8 hours, FREE)  │
│  pipeline/                                                               │
│  1. Playwright Headless Chromium -> Meta Ad Library (country=PK)         │
│  2. Network-First GraphQL Interceptor (/api/graphql/ JSON payloads)      │
│  3. Zero-Garbage Quality & PK-Relevance Gate                             │
│  4. Deterministic + AI Enrichment (PKR, COD, WA, Hook, Lang, Industry)   │
│  5. Idempotent Upsert + Daily Snapshot + Run Observability               │
└────────────────────────────────────┬─────────────────────────────────────┘
                                     │ HTTPS (SUPABASE_SERVICE_ROLE_KEY)
                                     ▼
┌──────────────────────────────────────────────────────────────────────────┐
│  PERSISTENCE LAYER (Supabase PostgreSQL — 500 MB FREE)                   │
│  - Normalized tables: brands, ads, ad_snapshots, scrape_runs             │
│  - User tables (Phase 4): watchlists, saved_briefs (Supabase Auth + RLS) │
│  - SQL Views / RPCs for fast dashboard aggregations & pg_trgm search     │
│  - Kept continuously warm by the 8-hour GitHub Actions cron              │
└────────────────────────────────────▲─────────────────────────────────────┘
                                     │ Server-side SQL / PostgREST
                                     │
┌────────────────────────────────────┴─────────────────────────────────────┐
│  WEB APPLICATION & API LAYER (Vercel Hobby — FREE)                       │
│  web/ (Next.js App Router, UI exported from Figma Pro)                   │
│  - Public Read-Only Intelligence Dashboard (6 core views)                │
│  - Next.js Route Handlers (/api/*) — typed JSON contracts                │
│  - Gemini 2.5 Flash Strategy Briefs (cached per industry/day in DB)      │
│  - Phase 4: Supabase Auth for Watchlist & Saved Briefs                   │
└──────────────────────────────────────────────────────────────────────────┘
```

### Storage Capacity Budget (Supabase 500 MB Free Tier)
- Clean text + metadata row in `ads`: **~1.2–1.8 KB** (including B-tree & trigram indexes).
- Compact checkpoint row in `ad_snapshots`: **~120 bytes**.
- **Capacity:** ~150,000–220,000 clean Pakistani ads + 12+ months of longitudinal snapshots fit comfortably under 500 MB.
- **Media Thumbnails:** Store Meta media URLs initially; optionally mirror high-value survivor thumbnails to **Cloudflare R2 (10 GB free, $0 egress)** in Phase 4 to prevent CDN link expiration.

---

## 3. Target Repository Layout

```text
adlens-pk/
├── architecture.md          # System topology, DB schema, API contracts (this file)
├── rule.md                  # Hard engineering, data quality & AI guardrails
├── phase-doc.md             # Phased roadmap & exit criteria
├── design.md                # UI/UX system, page IA & Figma Pro master prompt
├── memory.md                # Persistent decisions, audit baseline & Meta quirks
├── .env.example             # Unified env contract (web + pipeline)
├── .github/
│   └── workflows/
│       └── ingest.yml       # Scheduled 8-hour Playwright scraper + health check
├── supabase/
│   └── migrations/
│       ├── 001_initial_schema.sql
│       └── 002_analytics_views.sql
├── pipeline/                # Python 3.12 ingestion, quality gate & enrichment
│   ├── pyproject.toml
│   ├── config.py            # Canonical enums, search seeds, settings
│   ├── schemas.py           # Strict Pydantic v2 models
│   ├── scraper/
│   │   ├── graphql_client.py   # Playwright + /api/graphql/ network interceptor
│   │   ├── dom_fallback.py     # Strict card-root fallback if GraphQL changes
│   │   └── parser.py           # Normalizes raw Meta JSON -> RawMetaAd
│   ├── quality/
│   │   ├── gate.py             # Rejection rules (UI chrome, non-PK, dedup)
│   │   └── pk_relevance.py     # Pakistan geo/commercial signal scorer
│   ├── enrich/
│   │   ├── extractor.py        # PKR price, discount, COD, free delivery, WhatsApp
│   │   ├── classifier.py       # Language, honest hook taxonomy, industry normalizer
│   │   ├── season_tagger.py    # Exact 2026–2028 Hijri + PK retail calendar
│   │   └── ai_tagger.py        # Optional Gemini 2.5 Flash batch enrichment
│   ├── storage/
│   │   └── supabase_repo.py    # Idempotent upsert (brands, ads, snapshots, runs)
│   ├── run_ingest.py        # CLI / GitHub Actions entrypoint
│   └── tests/               # Fixture-based unit tests (no live network required)
└── web/                     # Next.js App Router (Figma Pro UI dropped here in Phase 3)
    ├── src/
    │   ├── app/             # Pages + /api/* route handlers
    │   ├── components/      # Figma Pro UI components
    │   └── lib/             # Supabase client, Gemini client, types, scoring
    └── package.json
```

*(Legacy v1 PyQt6 desktop app, Streamlit UI, duplicate `src/core/database.py`, and local binary dumps will be archived/retired cleanly during Phase 0.)*

---

## 4. Zero-Garbage Ingestion Pipeline (5 Stages)

### Stage 1 — Network-First GraphQL Interception
Instead of iterating every `<div>` in the DOM, headless Playwright opens Meta Ad Library (`active_status=active&ad_type=all&country=PK&q=<term>`) and attaches a `page.on("response", ...)` listener to capture `facebook.com/api/graphql/` JSON responses while scrolling.

**Extracted Native Fields per Ad:**
- `ad_archive_id` (canonical Meta numeric ID — primary key)
- `page_id` & `page_name` & `page_profile_uri` (canonical brand entity)
- `start_date` (exact Unix epoch -> `TIMESTAMPTZ`)
- `end_date` (nullable `TIMESTAMPTZ`, present when inactive)
- `is_active` (`BOOLEAN`)
- `collation_count` (`INTEGER` — number of ad variations sharing this creative; high-signal spend proxy)
- `publisher_platforms` (`TEXT[]` — `facebook`, `instagram`, `messenger`, `audience_network`)
- `body_text` (`snapshot.body.text` — zero UI chrome!)
- `headline` (`snapshot.title`) & `caption` (`snapshot.caption`)
- `cta_type` (`snapshot.cta_type`) & `cta_text` (`snapshot.cta_text`)
- `link_url` (`snapshot.link_url` — detects `wa.me`, `api.whatsapp.com`, `.pk` stores)
- `display_format` (`image`, `video`, `carousel`, `dco`, `unknown`)
- `media_thumb_url` (first image or video preview URL)

### Stage 2 — Quality & Pakistan Relevance Gate
Every parsed ad must pass `quality/gate.py` before touching Postgres. Rejected records increment structured counters in `scrape_runs.rejection_breakdown`:
1. **Identity check**: Must have valid numeric `ad_archive_id` and non-empty `page_name` (rejects UI artifacts like `"Unknown"`, `"Video player"`).
2. **Copy check**: `body_text` + `headline` must have `>= 20` non-whitespace chars after normalization; reject if Meta UI chrome leaks (`"See summary details"`, `"This ad has multiple versions"`).
3. **Deduplication**: Deduplicate in-run by `ad_archive_id` and compute deterministic `content_hash = hashlib.sha256(normalized_copy.encode("utf-8")).hexdigest()[:32]` (NEVER Python's `hash()`).
4. **Pakistan Relevance Filter**:
   - Reject EU transparency / foreign political / state-media disclaimers (`eu_transparency`, `china state-controlled`, etc.).
   - Reject ads with foreign currency (`€`, `£`, `₹`, `KHR`, `USD`, `AED`) unless a strong Pakistani signal is also present.
   - Compute `pk_confidence_score` (0.0–1.0) from signals: `.pk` domain, `+92`/`03xx` phone, `Rs.`/`PKR`/`/-`, Pakistani cities (Karachi, Lahore, Islamabad, Rawalpindi, Faisalabad, Multan, Peshawar, Sargodha), local brand directory, Urdu script, Roman-Urdu tokens.

### Stage 3 — Enrichment & Normalization
- **Canonical 8-Industry Enum (`industry`)**:
  `fashion` | `electronics` | `beauty_health` | `food_beverage` | `real_estate` | `education` | `home_living` | `general`  
  Assigned by content classification (not blindly trusting the search query).
- **Commercial Mechanics (`extractor.py`)**:
  - `price_pkr` (`INTEGER`, normalized numeric PKR after `unicodedata.normalize("NFKC", text)` so Unicode bold fonts like `𝗣𝗥𝗜𝗖𝗘 1750/-` & `𝐅𝐋𝐀𝐓 3𝟬% 𝗢𝗙𝗙` parse cleanly; supports `Rs. 1,499`, `PKR 2500`, `2,500/-`, `2.5k`, Urdu `روپے`)
  - `discount_pct` (`SMALLINT`, 1–95%)
  - `has_cod` (`BOOLEAN`, plus Pakistani trust signal `open_parcel` / `allow to open`)
  - `has_free_delivery` (`BOOLEAN`)
  - `has_whatsapp` (`BOOLEAN` — checks copy, phone regex, `cta_type == WHATSAPP_MESSAGE`, AND `link_url` containing `wa.me` / `whatsapp.com`)
  - `whatsapp_number` (`TEXT`, normalized `+92 3XX XXXXXXX`)
  - `primary_cta` (mapped from real Meta `cta_type` first, copy fallback second)
- **Language & Honest Hook Classification (`classifier.py`)**:
  - `language`: `english` | `roman_urdu` | `urdu` | `mixed`
  - `hook_type`: `direct_offer` | `problem_agitation` | `curiosity_question` | `social_proof` | `urgency_fomo` | `product_showcase` | `lifestyle_brand` | `other`  
  *(Strictly eliminates v1's broken `Problem-Agitation` default catch-all!)*
- **Exact Survival Duration**:
  - If `is_active = true`: `days_active = GREATEST(1, EXTRACT(DAY FROM NOW() - start_date))`
  - If `is_active = false` and `end_date IS NOT NULL`: `days_active = GREATEST(1, EXTRACT(DAY FROM end_date - start_date))`
  - Otherwise `days_active = NULL` (never fabricate).
- **Commercial Calendar Seasonality (`season_tagger.py`)**:
  - Date-range lookup table covering exact 2025–2028 Islamic/Hijri shifts (`ramzan`, `eid_ul_fitr`, `eid_ul_adha`) + fixed PK retail peaks (`independence_day`, `blessed_friday_1111`, `winter_sale`, `summer_lawn`, `regular`).

### Stage 4 — Longitudinal Persistence
On every run, existing `ad_archive_id` rows are **updated** (`last_seen_at`, `is_active`, `days_active`, `collation_count`) and a lightweight daily checkpoint is inserted into `ad_snapshots` (`ON CONFLICT (ad_archive_id, snapshot_date) DO UPDATE`). Ads not seen across consecutive active sweeps for a brand can be detected as retired.

---

## 5. Supabase PostgreSQL Schema

```sql
-- 1. Canonical Brands (keyed by Meta page_id)
CREATE TABLE brands (
  page_id TEXT PRIMARY KEY,
  page_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  page_url TEXT,
  page_categories TEXT[] NOT NULL DEFAULT '{}',
  page_like_count INTEGER,
  primary_industry TEXT NOT NULL DEFAULT 'general',
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total_ads_seen INTEGER NOT NULL DEFAULT 0,
  active_ads_count INTEGER NOT NULL DEFAULT 0
);

-- 2. Canonical Ads (keyed by Meta ad_archive_id)
CREATE TABLE ads (
  ad_archive_id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES brands(page_id) ON DELETE CASCADE,
  page_name TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  industry TEXT NOT NULL CHECK (industry IN (
    'fashion','electronics','beauty_health','food_beverage',
    'real_estate','education','home_living','general'
  )),
  ad_copy TEXT NOT NULL,
  headline TEXT,
  raw_hook TEXT,
  media_type TEXT NOT NULL DEFAULT 'unknown' CHECK (media_type IN ('image','video','carousel','dpa','dco','unknown')),
  media_thumb_url TEXT,
  link_url TEXT,
  cta_type TEXT,
  cta_text TEXT,
  publisher_platforms TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  days_active INTEGER,
  collation_count INTEGER NOT NULL DEFAULT 1,
  -- Pakistan Commercial Signals
  price_pkr INTEGER,
  discount_pct SMALLINT,
  has_cod BOOLEAN NOT NULL DEFAULT FALSE,
  has_free_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  has_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_number TEXT,
  language TEXT NOT NULL DEFAULT 'english' CHECK (language IN ('english','roman_urdu','urdu','mixed')),
  hook_type TEXT NOT NULL DEFAULT 'other' CHECK (hook_type IN (
    'direct_offer','problem_agitation','curiosity_question','social_proof',
    'urgency_fomo','product_showcase','lifestyle_brand','other'
  )),
  season_tag TEXT NOT NULL DEFAULT 'regular',
  pk_confidence REAL NOT NULL DEFAULT 0.5,
  -- Longitudinal Tracking
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  search_query TEXT
);

-- 3. Longitudinal Daily Snapshots
CREATE TABLE ad_snapshots (
  ad_archive_id TEXT NOT NULL REFERENCES ads(ad_archive_id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_active BOOLEAN NOT NULL,
  days_active INTEGER,
  collation_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (ad_archive_id, snapshot_date)
);

-- 4. Pipeline Observability
CREATE TABLE scrape_runs (
  id BIGSERIAL PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('running','success','partial','failed')),
  industries_targeted TEXT[] NOT NULL DEFAULT '{}',
  raw_intercepted INTEGER NOT NULL DEFAULT 0,
  accepted_count INTEGER NOT NULL DEFAULT 0,
  inserted_new INTEGER NOT NULL DEFAULT 0,
  updated_existing INTEGER NOT NULL DEFAULT 0,
  rejected_count INTEGER NOT NULL DEFAULT 0,
  rejection_breakdown JSONB NOT NULL DEFAULT '{}',
  error_summary TEXT
);

-- 5. Cached AI Briefs (avoids burning Gemini quota on repeated industry queries)
CREATE TABLE ai_briefs (
  id BIGSERIAL PRIMARY KEY,
  industry TEXT NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ads_evaluated INTEGER NOT NULL,
  brief_json JSONB NOT NULL,
  user_id UUID NULL -- NULL for shared public cache; populated in Phase 4
);

-- 6. Competitor Watchlist (Phase 4: gated by Supabase Auth)
CREATE TABLE watchlists (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  page_id TEXT NOT NULL REFERENCES brands(page_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, page_id)
);
```

### Key Indexes & RLS Policy
- Indexes: `ads(industry, is_active, days_active DESC)`, `ads(page_id)`, `ads(content_hash)`, `ads(last_seen_at DESC)`, `GIN` trigram index on `ads(ad_copy)` & `brands(page_name)` via `pg_trgm`.
- **RLS**: Enabled on all tables. `anon` & `authenticated` get read-only `SELECT` on `brands`, `ads`, `ad_snapshots`, `scrape_runs`, and public `ai_briefs`. All writes to ingestion tables require `service_role`. `watchlists` is strictly scoped to `auth.uid() = user_id`.

---

## 6. Next.js API Route Contracts (`web/src/app/api/`)

| Endpoint | Method | Purpose | Core Response Fields |
| :--- | :--- | :--- | :--- |
| `/api/pulse` | `GET` | Market Pulse overview (`?industry=&days=30`) | `kpis` (total_ads, active_ads, unique_brands, cod_rate, whatsapp_rate, survivor_rate_30d, median_pkr), `volume_timeseries[]`, `industry_breakdown[]`, `hook_distribution[]`, `language_mix[]`, `top_scaling_brands[]`, `season_context` |
| `/api/ads` | `GET` | Ad Explorer (`?q=&industry=&active=&min_days=&cod=&whatsapp=&hook=&lang=&media=&min_pkr=&max_pkr=&sort=&page=&limit=`) | `items[]` (canonical ad cards), `total`, `page`, `has_more`, `facets` |
| `/api/ads/[id]` | `GET` | Single ad + snapshot timeline | `ad`, `brand`, `snapshots[]`, `similar_ads[]` |
| `/api/patterns` | `GET` | Winning Patterns (`?industry=fashion&min_days=30`) | `survivor_count`, `sample_size_honest_flag`, `hook_performance[]`, `funnel_split` (WhatsApp vs Website avg days), `cod_lift`, `price_bands[]`, `price_stats` (min/median/p75/max) |
| `/api/price-check` | `POST` | Price positioning calculator (`{industry, price_pkr}`) | `percentile`, `tier` (Budget/Mid-Range/Premium), `competitors_in_band`, `median_pkr`, `recommendation` |
| `/api/brands` | `GET` | Brand directory (`?q=&industry=&sort=active_ads`) | `brands[]` with active ads, max collation_count, COD/WA flags, momentum badge |
| `/api/brands/[pageId]` | `GET` | Brand Intelligence deep-dive | `brand`, `stats`, `active_ads[]`, `retired_ads[]`, `launch_timeline[]`, `hook_mix[]`, `price_range` |
| `/api/lab/grade` | `POST` | Ad Copy Grader (`{ad_copy, industry, has_cod, price_pkr}`) | `score` (0–100), `tier`, `scoring_mode` (`statistical_v1` or `ml_v2`), `detected_signals`, `benchmark_comparison`, `actionable_fixes[]` |
| `/api/lab/brief` | `POST` | Gemini 2.5 Flash Strategy Brief (`{industry, focus_note?}`) | `cached`, `generated_at`, `market_whitespace`, `recommended_angle`, `suggested_hooks[]` (Roman-Urdu + EN), `offer_structure`, `evidence_stats` |
| `/api/pipeline/health` | `GET` | Data Pipeline transparency dashboard | `last_run`, `recent_runs[]`, `daily_growth[]`, `rejection_summary`, `db_quality_score` |

---

## 7. Environment Variables

| Variable | Where Used | Purpose |
| :--- | :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel (`web/`) | Public Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel (`web/`) | Public read-only anon key (RLS enforced) |
| `SUPABASE_SERVICE_ROLE_KEY` | GitHub Actions (`pipeline/`) + Vercel server-only cache writes | Privileged ingestion writes (NEVER exposed to browser) |
| `GEMINI_API_KEY` | Vercel server-side (`web/`) + optional GitHub Actions | Gemini 2.5 Flash tactical briefs & optional batch classification |
| `META_STORAGE_STATE_B64` | GitHub Actions secret (optional) | Base64-encoded Playwright cookie state if Meta rate-limits anonymous sessions |
