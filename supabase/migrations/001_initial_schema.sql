-- ============================================================================
-- AdLens PK v2 — Migration 001: Core Longitudinal Schema, Indexes & RLS
-- Target: Supabase PostgreSQL (500 MB Free Tier)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Canonical Brands (keyed by Meta page_id)
CREATE TABLE IF NOT EXISTS public.brands (
  page_id TEXT PRIMARY KEY,
  page_name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  page_url TEXT,
  page_categories TEXT[] NOT NULL DEFAULT '{}',
  page_like_count INTEGER,
  primary_industry TEXT NOT NULL DEFAULT 'general' CHECK (primary_industry IN (
    'fashion','electronics','beauty_health','food_beverage',
    'real_estate','education','home_living','general'
  )),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total_ads_seen INTEGER NOT NULL DEFAULT 0,
  active_ads_count INTEGER NOT NULL DEFAULT 0,
  max_variants INTEGER NOT NULL DEFAULT 1
);

-- 2. Canonical Ads (keyed by Meta ad_archive_id)
CREATE TABLE IF NOT EXISTS public.ads (
  ad_archive_id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES public.brands(page_id) ON DELETE CASCADE,
  page_name TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  industry TEXT NOT NULL CHECK (industry IN (
    'fashion','electronics','beauty_health','food_beverage',
    'real_estate','education','home_living','general'
  )),
  ad_copy TEXT NOT NULL,
  headline TEXT,
  raw_hook TEXT,
  media_type TEXT NOT NULL DEFAULT 'unknown' CHECK (
    media_type IN ('image','video','carousel','dpa','dco','unknown')
  ),
  media_thumb_url TEXT,
  link_url TEXT,
  cta_type TEXT,
  cta_text TEXT,
  primary_cta TEXT NOT NULL DEFAULT 'Other',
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
  has_open_parcel BOOLEAN NOT NULL DEFAULT FALSE,
  has_free_delivery BOOLEAN NOT NULL DEFAULT FALSE,
  has_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_number TEXT,
  language TEXT NOT NULL DEFAULT 'english' CHECK (
    language IN ('english','roman_urdu','urdu','mixed')
  ),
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
CREATE TABLE IF NOT EXISTS public.ad_snapshots (
  ad_archive_id TEXT NOT NULL REFERENCES public.ads(ad_archive_id) ON DELETE CASCADE,
  snapshot_date DATE NOT NULL DEFAULT CURRENT_DATE,
  is_active BOOLEAN NOT NULL,
  days_active INTEGER,
  collation_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (ad_archive_id, snapshot_date)
);

-- 4. Pipeline Observability Runs
CREATE TABLE IF NOT EXISTS public.scrape_runs (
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
  rejection_breakdown JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_summary TEXT
);

-- 5. Cached Gemini Strategy Briefs
CREATE TABLE IF NOT EXISTS public.ai_briefs (
  id BIGSERIAL PRIMARY KEY,
  industry TEXT NOT NULL,
  focus_note TEXT,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ads_evaluated INTEGER NOT NULL DEFAULT 0,
  brief_json JSONB NOT NULL,
  user_id UUID NULL
);

-- 6. Personal Competitor Watchlist (Phase 4: Supabase Auth)
CREATE TABLE IF NOT EXISTS public.watchlists (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL,
  page_id TEXT NOT NULL REFERENCES public.brands(page_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, page_id)
);

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_ads_industry_active_days
  ON public.ads (industry, is_active, days_active DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_ads_page_id ON public.ads (page_id);
CREATE INDEX IF NOT EXISTS idx_ads_content_hash ON public.ads (content_hash);
CREATE INDEX IF NOT EXISTS idx_ads_last_seen ON public.ads (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_ads_hook_lang ON public.ads (hook_type, language);
CREATE INDEX IF NOT EXISTS idx_ads_copy_trgm ON public.ads USING GIN (ad_copy gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_brands_name_trgm ON public.brands USING GIN (page_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_snapshots_date ON public.ad_snapshots (snapshot_date DESC);
CREATE INDEX IF NOT EXISTS idx_scrape_runs_started ON public.scrape_runs (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_briefs_industry_time ON public.ai_briefs (industry, generated_at DESC);

-- ============================================================================
-- Row-Level Security (RLS) — Public Read-Only Dashboard + Service-Role Writes
-- ============================================================================
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrape_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlists ENABLE ROW LEVEL SECURITY;

-- Public read access for intelligence tables
DROP POLICY IF EXISTS "public_read_brands" ON public.brands;
CREATE POLICY "public_read_brands" ON public.brands FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_ads" ON public.ads;
CREATE POLICY "public_read_ads" ON public.ads FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_snapshots" ON public.ad_snapshots;
CREATE POLICY "public_read_snapshots" ON public.ad_snapshots FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_scrape_runs" ON public.scrape_runs;
CREATE POLICY "public_read_scrape_runs" ON public.scrape_runs FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_shared_briefs" ON public.ai_briefs;
CREATE POLICY "public_read_shared_briefs" ON public.ai_briefs
  FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id);

-- User-scoped watchlist access (Phase 4 Auth)
DROP POLICY IF EXISTS "users_manage_own_watchlist" ON public.watchlists;
CREATE POLICY "users_manage_own_watchlist" ON public.watchlists
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
