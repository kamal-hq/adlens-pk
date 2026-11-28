-- ============================================================================
-- PROPOSAL (NOT APPLIED AUTOMATICALLY): 005_gemini_daily_budget.sql
-- Project: AdLens PK (Dedicated Supabase Project — not shared)
-- Purpose: Atomic DB-backed global daily budget counter for Gemini API calls
--          across stateless Vercel Serverless Functions.
-- Rollback: proposals/005_gemini_daily_budget_rollback.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.api_daily_usage (
  usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  endpoint TEXT NOT NULL,
  calls_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (usage_date, endpoint)
);

-- Lock table down to service_role ONLY (zero anon/authenticated access)
ALTER TABLE public.api_daily_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.api_daily_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.api_daily_usage TO service_role;

-- Atomic check-and-increment function (race-safe across concurrent Vercel instances)
CREATE OR REPLACE FUNCTION public.consume_daily_budget(
  p_endpoint TEXT,
  p_daily_limit INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  calls_used INTEGER,
  daily_limit INTEGER,
  resets_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_today DATE := (NOW() AT TIME ZONE 'UTC')::DATE;
  v_count INTEGER;
  v_allowed BOOLEAN := FALSE;
BEGIN
  -- Ensure today's counter row exists
  INSERT INTO public.api_daily_usage (usage_date, endpoint, calls_count, updated_at)
  VALUES (v_today, p_endpoint, 0, NOW())
  ON CONFLICT (usage_date, endpoint) DO NOTHING;

  -- Atomically increment ONLY if strictly under daily_limit
  UPDATE public.api_daily_usage
  SET calls_count = calls_count + 1, updated_at = NOW()
  WHERE usage_date = v_today
    AND endpoint = p_endpoint
    AND calls_count < p_daily_limit
  RETURNING calls_count INTO v_count;

  IF FOUND THEN
    v_allowed := TRUE;
  ELSE
    SELECT u.calls_count INTO v_count
    FROM public.api_daily_usage u
    WHERE u.usage_date = v_today AND u.endpoint = p_endpoint;
    v_allowed := FALSE;
  END IF;

  RETURN QUERY SELECT
    v_allowed,
    COALESCE(v_count, 0),
    p_daily_limit,
    ((v_today + INTERVAL '1 day')::TIMESTAMP AT TIME ZONE 'UTC');
END;
$$;

REVOKE ALL ON FUNCTION public.consume_daily_budget(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_daily_budget(TEXT, INTEGER) TO service_role;
