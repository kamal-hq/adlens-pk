-- ============================================================================
-- AdLens PK v2 — Migration 003: Explicit Role Grants & View Security Invoker
-- Run this once in Supabase SQL Editor to grant PostgREST API role access.
-- ============================================================================

-- 1. Schema usage
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 2. Service role (GitHub Actions ingestion worker & Vercel server-side writes)
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON FUNCTION public.refresh_brand_rollups() TO service_role;

-- 3. Public read-only access for anon & authenticated (RLS policies remain active)
GRANT SELECT ON
  public.brands,
  public.ads,
  public.ad_snapshots,
  public.scrape_runs,
  public.ai_briefs,
  public.v_market_pulse_kpis,
  public.v_daily_volume,
  public.v_brand_intelligence
TO anon, authenticated;

-- 4. Authenticated users can manage their own watchlist rows (RLS enforces user_id = auth.uid())
GRANT SELECT, INSERT, UPDATE, DELETE ON public.watchlists TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.watchlists_id_seq TO authenticated;

-- 5. Run views with caller privileges so RLS is respected cleanly
ALTER VIEW public.v_market_pulse_kpis SET (security_invoker = on);
ALTER VIEW public.v_daily_volume SET (security_invoker = on);
ALTER VIEW public.v_brand_intelligence SET (security_invoker = on);
