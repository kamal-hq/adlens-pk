-- ============================================================================
-- AdLens PK v2 — Migration 002: Analytics Views & Brand Rollup Function
-- ============================================================================

-- Refresh cached brand counters after each ingestion batch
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

-- Market Pulse KPI Summary View
CREATE OR REPLACE VIEW public.v_market_pulse_kpis AS
SELECT
  COUNT(*)::INTEGER AS total_ads,
  COUNT(*) FILTER (WHERE is_active)::INTEGER AS active_ads,
  COUNT(DISTINCT page_id)::INTEGER AS unique_brands,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE has_cod) / NULLIF(COUNT(*), 0), 1
  ) AS cod_adoption_pct,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE has_whatsapp) / NULLIF(COUNT(*), 0), 1
  ) AS whatsapp_funnel_pct,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE days_active >= 30) / NULLIF(COUNT(*) FILTER (WHERE days_active IS NOT NULL), 0), 1
  ) AS survivor_30d_pct,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY price_pkr) FILTER (WHERE price_pkr IS NOT NULL) AS median_pkr
FROM public.ads;

-- Daily Longitudinal Growth View
CREATE OR REPLACE VIEW public.v_daily_volume AS
SELECT
  snapshot_date,
  COUNT(*)::INTEGER AS tracked_ads,
  COUNT(*) FILTER (WHERE is_active)::INTEGER AS active_ads,
  COALESCE(SUM(collation_count), 0)::INTEGER AS total_variants
FROM public.ad_snapshots
GROUP BY snapshot_date
ORDER BY snapshot_date ASC;

-- Brand Intelligence Directory View
CREATE OR REPLACE VIEW public.v_brand_intelligence AS
SELECT
  b.page_id,
  b.page_name,
  b.page_url,
  b.primary_industry,
  b.page_like_count,
  b.active_ads_count,
  b.total_ads_seen,
  b.max_variants,
  b.first_seen_at,
  b.last_seen_at,
  ROUND(AVG(a.days_active)::NUMERIC, 1) AS avg_days_active,
  ROUND(100.0 * COUNT(*) FILTER (WHERE a.has_cod) / NULLIF(COUNT(a.ad_archive_id), 0), 1) AS cod_pct,
  ROUND(100.0 * COUNT(*) FILTER (WHERE a.has_whatsapp) / NULLIF(COUNT(a.ad_archive_id), 0), 1) AS whatsapp_pct,
  PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY a.price_pkr) FILTER (WHERE a.price_pkr IS NOT NULL) AS median_pkr
FROM public.brands b
LEFT JOIN public.ads a ON a.page_id = b.page_id
GROUP BY b.page_id;
