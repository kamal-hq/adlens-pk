# AdLens PK v2 — Pakistani Longitudinal Ad Intelligence Engine

Pakistan's zero-garbage longitudinal Meta Ad Library intelligence platform built for Pakistani D2C founders, e-commerce brands, and performance marketers.

Tracks **Cash on Delivery (COD)**, **Open-Parcel trust signals**, **Click-to-WhatsApp funnels**, **PKR price psychology**, **Urdu / Roman-Urdu vernacular hooks**, **Hijri & local retail seasonality**, and **true 30+ day creative survival** over time.

---

## Architecture ($0/Month Production Stack)

```text
[GitHub Actions Cron (every 8h)]
   └─► pipeline/ (Headless Playwright + Meta GraphQL Interceptor + PK Quality Gate)
          └─► Supabase PostgreSQL (brands, ads, ad_snapshots, scrape_runs, ai_briefs)
                                       ▲
[Vercel Hobby (FREE)]                  │
   └─► web/ (Vite + React 19 Figma Pro UI + 6 Vercel Serverless /api/*.ts + Gemini 2.5 Flash)
```

### Key Documents
- [`architecture.md`](./architecture.md) — System topology, PostgreSQL schema, RLS policies, and API contracts
- [`rule.md`](./rule.md) — Hard engineering, zero-garbage ingestion, security, and AI/ML honesty guardrails
- [`phase-doc.md`](./phase-doc.md) — Phased execution roadmap & exit criteria
- [`design.md`](./design.md) — Editorial Intelligence Terminal design system, 6-page IA, and Figma Pro prompt
- [`memory.md`](./memory.md) — Persistent decision log, v1->v2 audit benchmarks, and Meta GraphQL discoveries

---

## Core Intelligence Views (`web/`)

1. **Market Pulse** — Live Pakistani KPIs, 7D/30D/90D longitudinal volume, top scaling brands, industry share, balanced 8-type hook psychology, and language/WhatsApp checkout splits.
2. **Ad Explorer** — Multi-facet searchable library (industry, active status, 30d+ survivors, COD, WhatsApp, Free Delivery, language, media format) + Slide-Over Ad Detail Drawer with snapshot timeline and direct Meta Ad Library link.
3. **Winning Patterns & PKR Pricing** — Survivor lift analytics (COD lift, WhatsApp vs Website survival, whitespace hook opportunities) + 6-band PKR distribution & interactive **Price Positioning Checker**.
4. **Brands** — Tracked Pakistani advertiser directory + clickable Brand Detail Drawer with creative gallery and commercial signals.
5. **Ad Copy Lab** — Honest `statistical_v1` Copy Grader benchmarked against live category survivors + **Gemini 2.5 Flash** Tactical Playbook (cached 6h in Supabase; rate-limited to `40 calls/day` globally resetting at `00:00 UTC (05:00 Pakistan time)` and `5 calls / 15 min` per IP; custom briefs/refresh gated to Owner).
6. **Pipeline Health** — Transparent live audit of scheduled GitHub Actions runs, dataset growth, acceptance rate, and Quality Gate rejection breakdown.

---

## Quick Setup

### 1. Supabase Database
Create a free project at [supabase.com](https://supabase.com) and run the 3 SQL migrations in order via the **SQL Editor**:
1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_analytics_views.sql`
3. `supabase/migrations/003_grants.sql`

### 2. Automated Ingestion (GitHub Actions)
Add repository secrets in **Settings -> Secrets and variables -> Actions**:
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY` (optional)

`.github/workflows/ingest.yml` runs automatically every 8 hours (and rotates cleanly across all 40 Pakistani search seeds over 24 hours; can also be triggered manually via **Actions -> Run workflow**).

To run locally:
```bash
cp .env.example .env
pip install pydantic pydantic-settings playwright requests python-dotenv
playwright install chromium
python -m pipeline.run_ingest --industries fashion,electronics,beauty_health --queries-per-industry 2
```

### 3. Deploy Web App on Vercel
1. Import this repository in **Vercel**.
2. Set **Root Directory** to `web`.
3. Add Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `BUDGET_ENFORCED` (`1` after running `proposals/005_gemini_daily_budget.sql`)
   - `OWNER_PASSWORD` & `SESSION_SECRET` *(server-only; unlocks single-owner full Explorer pagination, full Brands directory, and custom Lab playbooks)*
4. Deploy — Vercel builds the Vite UI and mounts all 6 Serverless Functions under `/api/*` automatically.

---

## Built by
Muhammad Kamal — University of Sargodha
