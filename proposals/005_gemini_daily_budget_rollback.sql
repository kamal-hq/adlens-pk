-- ============================================================================
-- ROLLBACK FOR: proposals/005_gemini_daily_budget.sql
-- Removes the Gemini daily budget RPC and table cleanly.
-- ============================================================================

DROP FUNCTION IF EXISTS public.consume_daily_budget(TEXT, INTEGER);
DROP TABLE IF EXISTS public.api_daily_usage;
