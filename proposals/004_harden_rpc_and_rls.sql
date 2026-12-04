-- ============================================================================
-- PROPOSAL (NOT APPLIED AUTOMATICALLY): 004_harden_rpc_and_rls.sql
-- Project: AdLens PK (Dedicated Supabase Project — confirmed not shared)
-- Addresses: SEC-03 (High), SEC-04 (defense-in-depth), SEC-05 (Medium)
-- Rollback:  proposals/004_harden_rpc_and_rls_rollback.sql
-- ============================================================================

-- 1. SEC-03: Lock search_path on SECURITY DEFINER function and revoke PUBLIC/anon EXECUTE
CREATE OR REPLACE FUNCTION public.refresh_brand_rollups()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.brands b
  SET
    total_ads_seen = agg.total_ads,
    active_ads_count = agg.active_ads,
    max_variants = agg.max_collation,
    primary_industry = COALESCE(agg.top_industry, b.primary_industry)
  FROM (
    SELECT
      page_id,
      COUNT(*)::INTEGER AS total_ads,
      COUNT(*) FILTER (WHERE is_active)::INTEGER AS active_ads,
      COALESCE(MAX(collation_count), 1)::INTEGER AS max_collation,
      MODE() WITHIN GROUP (ORDER BY industry) AS top_industry
    FROM public.ads
    GROUP BY page_id
  ) agg
  WHERE b.page_id = agg.page_id;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_brand_rollups() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.refresh_brand_rollups() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_brand_rollups() TO service_role;

-- 2. SEC-05: Prevent direct anon PostgREST reads of internal scrape_runs.error_summary
-- (web/api/pipeline.ts already selects only the 11 safe columns below.)
REVOKE SELECT ON public.scrape_runs FROM anon, authenticated;
GRANT SELECT (
  id,
  started_at,
  finished_at,
  status,
  industries_targeted,
  raw_intercepted,
  accepted_count,
  inserted_new,
  updated_existing,
  rejected_count,
  rejection_breakdown
) ON public.scrape_runs TO anon, authenticated;

-- 3. SEC-04 (defense-in-depth): Ensure shared public ai_briefs policy never exposes custom focus_note rows
DROP POLICY IF EXISTS "public_read_shared_briefs" ON public.ai_briefs;
CREATE POLICY "public_read_shared_briefs" ON public.ai_briefs
  FOR SELECT USING (
    (user_id IS NULL AND focus_note IS NULL)
    OR auth.uid() = user_id
  );
