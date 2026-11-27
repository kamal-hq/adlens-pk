-- ============================================================================
-- ROLLBACK FOR: proposals/004_harden_rpc_and_rls.sql
-- Restores exact pre-proposal grants, RPC definition, and ai_briefs RLS policy.
-- ============================================================================

-- 1. Restore refresh_brand_rollups() definition & grants
CREATE OR REPLACE FUNCTION public.refresh_brand_rollups()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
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

GRANT EXECUTE ON FUNCTION public.refresh_brand_rollups() TO PUBLIC, anon, authenticated, service_role;

-- 2. Restore full-table SELECT on public.scrape_runs for anon & authenticated
GRANT SELECT ON public.scrape_runs TO anon, authenticated;

-- 3. Restore original ai_briefs RLS policy
DROP POLICY IF EXISTS "public_read_shared_briefs" ON public.ai_briefs;
CREATE POLICY "public_read_shared_briefs" ON public.ai_briefs
  FOR SELECT USING (user_id IS NULL OR auth.uid() = user_id);
