-- ============================================================================
-- READ-ONLY POST-CHANGE VERIFICATION (Safe to run anytime — modifies NOTHING)
-- Paste into Supabase SQL Editor AFTER running 004_harden_rpc_and_rls.sql
-- Expected results shown in comments next to each check.
-- ============================================================================

-- 1. Expect: is_security_definer=true, function_config='{search_path=public, pg_temp}',
--    anon_can_execute=false, auth_can_execute=false, service_role_can_execute=true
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

-- 2. Expect: error_summary -> anon_select=false & auth_select=false;
--    all other 11 columns -> anon_select=true & auth_select=true
SELECT
  column_name,
  has_column_privilege('anon', 'public.scrape_runs', column_name, 'SELECT') AS anon_select,
  has_column_privilege('authenticated', 'public.scrape_runs', column_name, 'SELECT') AS auth_select
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'scrape_runs'
ORDER BY ordinal_position;

-- 3. Expect: all intelligence tables & views remain readable by anon (true)
--    Note: scrape_runs has column-level SELECT (table-level check returns false when error_summary is revoked).
SELECT
  relname AS relation_name,
  has_table_privilege('anon', format('%I.%I', n.nspname, c.relname), 'SELECT') AS anon_table_select
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND relname IN (
    'brands', 'ads', 'ad_snapshots', 'ai_briefs',
    'v_market_pulse_kpis', 'v_daily_volume', 'v_brand_intelligence'
  )
ORDER BY relname;

-- 4. Expect: qual includes (user_id IS NULL) AND (focus_note IS NULL)
SELECT policyname, cmd, qual
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'ai_briefs';
