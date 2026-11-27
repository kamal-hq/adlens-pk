# Proposed Supabase Database Hardening (`proposals/`)

> **Status:** PROPOSED — NOT APPLIED AUTOMATICALLY.  
> **Database Scope:** Confirmed dedicated exclusively to AdLens PK (not shared with another project).

## What `004_harden_rpc_and_rls.sql` Changes
1. **`SEC-03` (High):** Adds `SET search_path = public, pg_temp` to `SECURITY DEFINER` function `public.refresh_brand_rollups()` and revokes `EXECUTE` from `PUBLIC`, `anon`, and `authenticated` (leaving `service_role` only). Stops unauthenticated callers from triggering full-table `UPDATE` rollups via `/rest/v1/rpc/refresh_brand_rollups`.
2. **`SEC-05` (Medium):** Replaces blanket `SELECT` on `public.scrape_runs` with column-level `SELECT` excluding `error_summary` for `anon`/`authenticated`. Matches `web/api/pipeline.ts` 1:1 so the Pipeline Health dashboard keeps working identically while hiding internal error strings.
3. **`SEC-04` (Defense-in-depth):** Tightens `public_read_shared_briefs` RLS policy on `public.ai_briefs` to `(user_id IS NULL AND focus_note IS NULL) OR auth.uid() = user_id` so custom user notes can never be read by anonymous callers even if written accidentally in the future.

## Safe Rollout & Verification Test Plan

### Step 1 — Apply in Supabase SQL Editor
Paste and execute `proposals/004_harden_rpc_and_rls.sql`.

### Step 2 — Verify Security Controls Work (Expected Denials)
1. **Anon RPC blocked (expect HTTP 401/403):**
   ```bash
   curl -i -X POST "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/rpc/refresh_brand_rollups" \
     -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
     -H "Content-Type: application/json" -d '{}'
   ```
2. **Anon read of `scrape_runs.error_summary` blocked (expect HTTP 401/403):**
   ```bash
   curl -i "$NEXT_PUBLIC_SUPABASE_URL/rest/v1/scrape_runs?select=error_summary&limit=1" \
     -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" \
     -H "Authorization: Bearer $NEXT_PUBLIC_SUPABASE_ANON_KEY"
   ```

### Step 3 — Verify Normal Users & Worker Keep Today's Access (Expected 200 OK)
1. Open the deployed Vercel app and load all 6 views (`Market Pulse`, `Ad Explorer`, `Winning Patterns`, `Brands`, `Ad Copy Lab`, `Pipeline Health`) — every chart, table, and cached playbook must render normally.
2. Trigger **GitHub Actions -> AdLens PK Scheduled Ad Ingestion -> Run workflow** (uses `SUPABASE_SERVICE_ROLE_KEY`) and confirm `refresh_brand_rollups()` still succeeds with zero errors.

### Step 4 — Rollback (If Anything Unexpected Occurs)
Paste and execute `proposals/004_harden_rpc_and_rls_rollback.sql` in the Supabase SQL Editor.
