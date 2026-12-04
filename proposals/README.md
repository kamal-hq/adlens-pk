# Proposed Supabase Database Migrations (`proposals/`)

> **Status:** PROPOSED — NOT APPLIED AUTOMATICALLY.  
> **Database Scope:** Confirmed dedicated exclusively to AdLens PK (not shared with another project).

## Files in This Folder
- `004_preflight_check.sql` — **Read-only** snapshot of current RPC privileges, `scrape_runs` columns, table grants, and `ai_briefs` policies.
- `004_harden_rpc_and_rls.sql` — Locks `search_path` + revokes `PUBLIC`/`anon` `EXECUTE` on `refresh_brand_rollups()`, restricts `anon` on `scrape_runs` to the 11 safe columns (excluding `error_summary`), and tightens `ai_briefs` shared-read RLS to `focus_note IS NULL`.
- `004_postverify_check.sql` — **Read-only** SQL verifying every privilege & policy after applying `004`.
- `004_harden_rpc_and_rls_rollback.sql` — Exact rollback for `004`.
- `005_gemini_daily_budget.sql` — Adds `public.api_daily_usage` + atomic `public.consume_daily_budget(p_endpoint, p_daily_limit)` RPC (service_role only) backing `/api/lab`'s global daily Gemini budget.
- `005_gemini_daily_budget_rollback.sql` — Exact rollback for `005`.

---

## REQUIRED ROLLOUT ORDER (CRITICAL — DO NOT REVERSE STEPS 1 AND 2)

> **Why deploy code FIRST?**  
> On `main`, `web/api/pipeline.ts` runs `SELECT *` on `public.scrape_runs`. If you apply `004_harden_rpc_and_rls.sql` (which revokes `anon` `SELECT` on `error_summary`) **before** deploying the updated `web/api/pipeline.ts` (which explicitly selects only the 11 safe columns), the Pipeline Health page will temporarily return HTTP 500 until the new code deploys!

### Step 0 — Pre-Flight Snapshot (Read-Only)
Paste and run `proposals/004_preflight_check.sql` in **Supabase SQL Editor**. Save/review the output.

### Step 1 — Deploy Code FIRST
Merge `security-compliance-audit` -> `main` and wait for **Vercel** production deploy to show **Ready**.
- Verify `web/api/pipeline.ts` no longer queries `error_summary`.
- Leave `BUDGET_ENFORCED` unset (`0`) during this initial deploy: `web/api/lab.ts` fails open to the per-IP limiter until `005_gemini_daily_budget.sql` is applied, so deploy-before-SQL works cleanly.

### Step 2 — Apply SQL SECOND (in Supabase SQL Editor), Then Enable `BUDGET_ENFORCED=1`
1. Paste and run `proposals/004_harden_rpc_and_rls.sql`.
2. Paste and run `proposals/005_gemini_daily_budget.sql` *(enables global DB-backed daily Gemini budget of **40 calls/day**, resetting at **00:00 UTC (05:00 Pakistan time)**)*.
3. **Enable fail-closed budget enforcement in Vercel:** Open **Vercel -> Settings -> Environment Variables (Production)**, set **`BUDGET_ENFORCED=1`**, and redeploy Production. Once `BUDGET_ENFORCED=1` is active, any missing `SUPABASE_SERVICE_ROLE_KEY` or `consume_daily_budget` RPC failure immediately **denies** live Gemini calls (HTTP `503`) instead of running unmetered, while cached industry playbooks in `ai_briefs` continue to be served normally.
4. **Read-only inspection before optional cleanup:** Count `public.ai_briefs` rows that have a custom `focus_note` and inspect up to 5 of them before deleting:
   ```sql
   SELECT COUNT(*) AS rows_with_focus_note
   FROM public.ai_briefs
   WHERE focus_note IS NOT NULL;

   SELECT id, industry, focus_note, generated_at, ads_evaluated
   FROM public.ai_briefs
   WHERE focus_note IS NOT NULL
   ORDER BY generated_at DESC
   LIMIT 5;
   ```
5. *(Optional cleanup — run only after inspecting above)* Remove any previously stored custom `focus_note` rows:
   ```sql
   DELETE FROM public.ai_briefs WHERE focus_note IS NOT NULL;
   ```

### Step 3 — Verify SQL + All 6 Live Views + GitHub Actions
1. Run `proposals/004_postverify_check.sql` in Supabase SQL Editor and confirm every expected `true`/`false` matches the comments.
2. Verify external PostgREST denials (expect **HTTP 401/403** on both):
   ```bash
   curl -i -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/rpc/refresh_brand_rollups" \
     -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
     -H "Content-Type: application/json" -d '{}'

   curl -i "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/scrape_runs?select=error_summary&limit=1" \
     -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $NEXT_PUBLIC_SUPABASE_ANON_KEY"
   ```
3. Smoke-test all **6 views** on your live Vercel URL (`Market Pulse`, `Ad Explorer` + Drawer, `Winning Patterns` + Price Checker, `Brands` + Drawer, `Ad Copy Lab` Grader & Playbook, `Pipeline Health`) + `/privacy` and `/terms`.
4. Trigger **GitHub Actions -> AdLens PK Scheduled Ad Ingestion -> Run workflow** (uses `SUPABASE_SERVICE_ROLE_KEY`) and confirm `refresh_brand_rollups()` succeeds.

### Step 4 — Rollback Ready (If Anything Breaks)
1. If rolling back `005_gemini_daily_budget.sql`, first unset `BUDGET_ENFORCED` (or set `BUDGET_ENFORCED=0`) in Vercel so live `/api/lab` requests don't fail closed with HTTP `503`.
2. Paste and run `proposals/004_harden_rpc_and_rls_rollback.sql` (and `proposals/005_gemini_daily_budget_rollback.sql` if needed) in Supabase SQL Editor — restores exact prior state immediately.
