-- ============================================================================
-- READ-ONLY PRE-FLIGHT CHECK (Safe to run anytime — modifies NOTHING)
-- Paste into Supabase SQL Editor BEFORE running 004_harden_rpc_and_rls.sql
-- ============================================================================

-- 1. Current refresh_brand_rollups() security settings & EXECUTE privileges
SELECT
  p.proname AS function_name,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config,
  has_function_privilege('anon', 'public.refresh_brand_rollups()', 'EXECUTE') AS anon_can_execute,
  has_function_privilege('authenticated', 'public.refresh_brand_rollups()', 'EXECUTE') AS auth_can_execute,
  has_function_privilege('service_role', 'public.refresh_brand_rollups()', 'EXECUTE') AS service_role_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'refresh_brand_rollups';

-- 2. Current anon/authenticated column privileges on public.scrape_runs
SELECT
  column_name,
  has_column_privilege('anon', 'public.scrape_runs', column_name, 'SELECT') AS anon_select,
  has_column_privilege('authenticated', 'public.scrape_runs', column_name, 'SELECT') AS auth_select
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'scrape_runs'
ORDER BY ordinal_position;

-- 3. Current anon SELECT coverage across all tables & views used by the 6 web API routes
SELECT
  relname AS relation_name,
  relkind AS kind,
  has_table_privilege('anon', format('%I.%I', n.nspname, c.relname), 'SELECT') AS anon_table_select
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND relname IN (
    'brands', 'ads', 'ad_snapshots', 'scrape_runs', 'ai_briefs',
    'v_market_pulse_kpis', 'v_daily_volume', 'v_brand_intelligence'
  )
ORDER BY relname;

-- 4. Current RLS policies on public.ai_briefs + count of any custom focus_note rows
SELECT schemaname, tablename, policyname, cmd, qual
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'ai_briefs';

SELECT
  COUNT(*) AS total_ai_briefs,
  COUNT(*) FILTER (WHERE focus_note IS NOT NULL) AS rows_with_custom_focus_note
FROM public.ai_briefs;
