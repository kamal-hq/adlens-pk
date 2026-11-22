# AdLens PK v2 — Design System, Information Architecture & Figma Pro Prompt

> **Frontend Ownership:** Visual UI is built in **Figma Pro** using the master prompt in Section 5, then placed into `web/` and wired to the typed Next.js API routes defined in [architecture.md](file:///C:/Users/Asif%20Computers/Desktop/adlens-pk/architecture.md).

---

## 1. Visual Direction & Aesthetic

- **Archetype:** *Editorial Intelligence Terminal* — think **Linear × Foreplay × Bloomberg** tailored for Pakistani D2C founders, performance marketers, and agency strategists.
- **Avoid:** Cluttered 16-tab desktop chrome, neon crypto gradients, fake glassmorphism, generic SaaS illustrations, or cramped unpadded tables.
- **Prioritize:** High data density with generous breathing room, scannable typographic hierarchy, crisp `1px` structural borders, monospaced financial/duration figures (`Rs. 2,499`, `42d active`, `6 variants`), and unmistakable Pakistani commercial badges (`COD`, `WhatsApp`, `Roman-Urdu`, `30d+ Survivor`).

### Color Tokens (Dark-First Precision Palette)
| Role | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| Canvas | `--bg-canvas` | `#090B0E` | Main app background |
| Surface 1 | `--bg-surface` | `#11141B` | Cards, sidebar, panels |
| Surface 2 | `--bg-elevated` | `#181D27` | Inputs, hover states, table headers, modals |
| Border Subtle | `--border-subtle` | `#222938` | Card & divider outlines (`1px solid`) |
| Border Active | `--border-active` | `#334155` | Focused inputs, active card hover |
| Text Primary | `--text-primary` | `#F8FAFC` | Headings, primary values |
| Text Secondary | `--text-secondary` | `#94A3B8` | Labels, metadata, body descriptions |
| Text Muted | `--text-muted` | `#64748B` | Timestamps, secondary footnotes |
| Brand Accent (PK Emerald) | `--accent-primary` | `#10B981` | Active badges, primary CTAs, COD/positive lift |
| Accent Soft | `--accent-soft` | `rgba(16, 185, 129, 0.12)` | Emerald pill backgrounds |
| Signal Amber | `--signal-amber` | `#F59E0B` | `30d+ Survivor`, `Scaling (5+ variants)`, warnings |
| Signal Cyan | `--signal-cyan` | `#06B6D4` | WhatsApp funnel highlight, secondary chart series |
| Signal Violet | `--signal-violet` | `#8B5CF6` | AI Strategy Brief / Gemini insights accent |
| Signal Rose | `--signal-rose` | `#F43F5E` | Oversaturated hook / weak copy score / errors |

### Typography
- **UI & Headings:** `Inter` (weights 400, 500, 600, 700; tight tracking `-0.02em` on large headings).
- **Metrics, Prices, IDs, Durations:** `JetBrains Mono` with `tabular-nums` (`Rs. 2,499`, `84.2%`, `47d`, `#1698685040985588`).
- **Urdu Ad Copy Support:** `Noto Nastaliq Urdu` or system Urdu fallback with automatic `dir="auto"` on ad copy containers so RTL Urdu copy renders naturally.

---

## 2. Navigation & Layout Shell

- **Desktop (1280px+):** Collapsible left sidebar (`240px` fixed) + sticky top bar (`56px`) with Global Industry Filter selector, Season Badge (e.g., `Winter Sale Season`), Freshness Indicator (`Last crawl: 2h ago · 1,420 clean PK ads`), and quick search shortcut (`⌘K`).
- **Mobile / Tablet (<1024px):** Bottom or slide-over navigation drawer, single-column responsive card grids, horizontally scrollable filter pills.
- **Sidebar Nav (Exactly 6 Items — Clean, No Bloat):**
  1. **Market Pulse** (`/`) — Icon: `Activity`
  2. **Ad Explorer** (`/explorer`) — Icon: `LayoutGrid`
  3. **Winning Patterns** (`/patterns`) — Icon: `TrendingUp`
  4. **Brands** (`/brands`) — Icon: `Building2`
  5. **Ad Copy Lab** (`/lab`) — Icon: `Sparkles`
  6. **Pipeline Health** (`/pipeline`) — Icon: `Database` *(footer/utility section)*

---

## 3. Page-by-Page Information Architecture & Data Binding

### Page 1: Market Pulse (`/`) — `GET /api/pulse`
- **Top KPI Strip (5 compact cards):** Active Clean PK Ads · Tracked Pakistani Brands · COD Adoption % · WhatsApp Funnel % · 30d+ Survivor Rate %.
- **Primary Row (8/4 split):**
  - Left: **Longitudinal Ad Volume & Active Trend** (area/line chart over 30/90 days, segmented by active count & daily new launches).
  - Right: **Top Scaling Brands Right Now** (ranked list showing Brand Name, Industry, Active Ads, Max Variants badge `×8`, click -> `/brands/[pageId]`).
- **Secondary Row (4/4/4 split):**
  - **Industry Distribution** (horizontal bar chart across the 8 canonical slugs).
  - **Hook Psychology Mix** (clean bar/donut across the 8 honest hook types — showing saturation badges).
  - **Language & Funnel Split** (English vs Roman-Urdu vs Urdu + WhatsApp vs Website split).

### Page 2: Ad Explorer (`/explorer`) — `GET /api/ads`
- **Sticky Filter Bar:** Search input (copy/brand), Industry dropdown, Status (`Active Only` default / `All`), Min Days Running (`Any`, `7d+`, `30d+ Survivors`, `60d+`), Toggles (`COD`, `Free Delivery`, `WhatsApp Funnel`), Hook Type, Language, Media Format (`Image`, `Video`, `Carousel`), Sort (`Longest Running`, `Most Variants`, `Newest`).
- **Masonry / 3-Column Ad Card Grid:** Each card is a high-signal miniature dossier:
  - Header: Brand avatar initials + Brand Name (clickable) + Industry tag + `Active · 42d` pill + `×5 variants` amber badge (if `collation_count > 1`).
  - Body: Clean 4-line ad copy preview (`dir="auto"` for Urdu) + media thumbnail preview (with `VIDEO` / `CAROUSEL` badge if applicable, or clean typographic fallback if image unavailable).
  - Commercial Signal Strip: Pill tags for `Rs. 2,499`, `COD`, `WhatsApp`, `Free Delivery`, `Roman-Urdu`, `Direct Offer`.
  - Footer: CTA badge (`Shop Now` / `Send WhatsApp Message`) + `Inspect Ad ->` button (opens slide-over **Ad Detail Drawer** with full copy, snapshot survival timeline chart, landing link domain, and Meta Ad Library external link).

### Page 3: Winning Patterns & Pricing (`/patterns`) — `GET /api/patterns` + `POST /api/price-check`
- **Header Industry Switcher** (e.g. `Fashion`, `Electronics`, `Beauty & Health`, `Food & Beverage`, `Real Estate`, `Education`, `Home & Living`).
- **Honest Sample Size Notice** (shown automatically if `< 15` 30d+ survivors in selected industry).
- **Section A — Survivor Formula (30d+ Winners vs Market Average):** Side-by-side comparison cards for COD Lift, WhatsApp vs Website Avg Survival Days, Top Winning Hook Types (with Saturation pill: `Oversaturated >40%`, `Competitive`, `Whitespace Opportunity`), and Best-Performing Media Format.
- **Section B — PKR Price Intelligence & Positioning Checker (7/5 split):**
  - Left: **PKR Price Band Distribution** bar chart (`<Rs. 500`, `500–1,500`, `1,500–3,000`, `3,000–7,000`, `7,000–15,000`, `15,000+`) + Min / Median / P75 / Max stat chips.
  - Right: **Interactive Price Positioning Calculator** — user enters their product price in PKR (`e.g. Rs. 2,850`), clicks `Check Position`, sees percentile gauge (`64th percentile · Upper Mid-Range`), competitor count within ±20%, and strategic takeaway.

### Page 4: Brand Intelligence (`/brands` & `/brands/[pageId]`) — `GET /api/brands`
- **Directory View:** Searchable sortable table/card grid of tracked Pakistani brands (`Brand`, `Industry`, `Active Ads`, `Total Seen`, `Max Variants`, `COD %`, `WhatsApp %`, `Median PKR`, `Momentum` pill, `Watch` button [Phase 4 auth gate tooltip]).
- **Brand Profile View (`/brands/[pageId]`):** Brand header card, 4 KPI metrics, active vs retired launch timeline, hook & funnel breakdown, and filterable gallery of all that brand's creatives.

### Page 5: Ad Copy Lab (`/lab`) — `POST /api/lab/grade` + `POST /api/lab/brief`
- **Two-Tab or Split Workspace:**
  1. **Ad Copy Grader:** Left pane: textarea (`dir="auto"`) + Industry selector + optional PKR Price & COD toggle + `Grade Against Market Winners` button. Right pane: Circular `0–100` Score Gauge + Tier badge (`Strong` / `Competitive` / `Needs Work`) + Honest badge (`Statistical Benchmark v1`), Detected Signals checklist (`Hook Type`, `Language`, `Price`, `COD`, `WhatsApp CTA`, `Urgency`), and prioritized **Actionable Fixes** comparing your copy against 30d+ winners in that industry.
  2. **AI Strategy Playbook (Gemini 2.5 Flash):** Pick industry + optional product angle note -> renders structured Tactical Brief card (`Market Whitespace`, `Recommended Angle`, `3 Copy-Ready Hooks in Roman-Urdu & English` with 1-click Copy buttons, `Recommended Offer & Funnel Structure`, plus an `Evidence Footer` citing the exact live DB ad count and stats that grounded the brief, and `Export Markdown / Copy Brief`).

### Page 6: Pipeline Health (`/pipeline`) — `GET /api/pipeline/health`
- **Why this page matters:** Proves "Zero Garbage In" transparently to users and portfolio/demo reviewers!
- **Top Status Banner:** Last GitHub Actions cron run status (`Healthy · 2h 14m ago`), Total Clean Ads, Acceptance Rate %, Rejection Breakdown (UI chrome rejected, non-PK rejected, duplicates blocked).
- **Charts & Logs:** Cumulative DB Growth chart (line chart over time) + Recent Scrape Runs table (`Timestamp`, `Industries`, `Intercepted`, `Accepted`, `New`, `Updated`, `Rejected`, `Status`).

---

## 4. Shared UI States (Required Across Every Page)
- **Loading State:** Shimmering dark skeleton cards matching exact card dimensions (never blank screens or ugly spinners).
- **Empty State:** Crisp icon + clear explanation + single reset-filter CTA.
- **Data Honesty Badge:** Subtle tooltip/badge when sample size is small or when showing `Statistical Benchmark v1` vs future `ML v2`.

---

## 5. Master Prompt for Figma Pro (Copy & Paste Directly)

> **Instructions:** Paste the entire prompt below into Figma Pro (Figma Make / AI UI generator). When you export the React/Next.js + Tailwind code folder, drop it into `web/` in this repository and I will wire every screen directly to the live Supabase + Gemini API routes.

```text
Design and build a modern, high-craft dark-mode web application UI for **AdLens PK** — Pakistan's first longitudinal Facebook & Instagram Ad Intelligence platform for Pakistani D2C founders, e-commerce brands, and performance marketers.

### AESTHETIC & DESIGN SYSTEM
- Style: Editorial Intelligence Terminal (inspired by Linear, Foreplay, and Vercel Analytics — clean, high-density analytical craft, zero clutter, zero cheesy neon/glassmorphism).
- Color Palette (Dark-first):
  - App background: #090B0E
  - Card & sidebar surface: #11141B
  - Elevated controls / inputs / hover: #181D27
  - Borders: 1px solid #222938 (hover #334155)
  - Primary text: #F8FAFC, Secondary: #94A3B8, Muted: #64748B
  - Primary brand accent (Pakistan Emerald): #10B981 (soft tint rgba(16,185,129,0.12))
  - Signal Amber (30d+ Survivors & Scaling Variants): #F59E0B
  - Signal Cyan (WhatsApp Funnels): #06B6D4
  - Signal Violet (Gemini AI Playbooks): #8B5CF6
  - Signal Rose (Oversaturated / Weak Score): #F43F5E
- Typography:
  - UI & Headings: Inter (crisp hierarchy, tight tracking on headers)
  - Numbers, PKR prices, percentages, durations, IDs: JetBrains Mono with tabular-nums
  - Ad copy previews must support both English, Roman-Urdu, and RTL Urdu script cleanly (dir="auto").
- Micro-interactions: Crisp subtle hover borders, smooth slide-over drawers, clean filter pills, realistic skeleton loading states.

### APPLICATION SHELL & NAVIGATION
- Fixed collapsible left sidebar (240px) with brand mark "AdLens PK" + subtle "PK BETA" badge, and 6 navigation items:
  1. Market Pulse (Home Overview)
  2. Ad Explorer (Filterable Ad Library)
  3. Winning Patterns (Survivor Formula & PKR Pricing)
  4. Brands (Brand Intelligence Directory + Brand Detail view)
  5. Ad Copy Lab (Copy Grader + AI Strategy Playbook)
  6. Pipeline Health (Bottom utility section — shows data freshness & quality)
- Sticky top header (56px) containing:
  - Global Industry Selector (All Industries, Fashion, Electronics, Beauty & Health, Food & Beverage, Real Estate, Education, Home & Living, General)
  - Active Pakistani Season Pill (e.g., "Winter Sale Season")
  - Live Data Freshness Pill with green pulse dot ("Synced 2h ago · 1,842 clean PK ads")
  - Quick Search bar ("Search Pakistani brands or ad hooks... ⌘K")
- Fully responsive (mobile drawer nav + stacked grids on small screens).

### PAGE 1: MARKET PULSE (HOME OVERVIEW)
- 5 compact top KPI cards (JetBrains Mono values + subtle trend deltas):
  1. Active PK Ads (e.g., 1,842, +142 this week)
  2. Tracked Brands (e.g., 318)
  3. COD Adoption Rate (e.g., 46.8% in emerald)
  4. WhatsApp Funnel Rate (e.g., 38.4% in cyan)
  5. 30d+ Survivor Rate (e.g., 21.5% in amber)
- Main row (8/4 grid):
  - Left: Smooth area chart "Longitudinal Ad Volume (Last 30 Days)" with timeframe toggles (7D / 30D / 90D) showing Active Ads vs New Launches.
  - Right: "Top Scaling Brands" compact list showing 5 real Pakistani D2C brands (e.g., Bonanza Satrangi, Audionic, Sapphire, Zameen.com, DermaGlow PK) with industry badge, active ad count, and amber scaling pill ("×12 variants"). Clicking opens Brand Detail.
- Bottom row (3 equal cards):
  1. "Industry Share" clean horizontal bar chart across the 8 industries.
  2. "Hook Psychology Breakdown" horizontal bars with saturation pills (Direct Offer, Product Showcase, Problem-Agitation, Social Proof, Urgency/FOMO, Curiosity/Question) — realistic balanced percentages (no single 90% bar).
  3. "Vernacular & Checkout Split" visual stacked bars comparing Language (English 58%, Roman-Urdu 29%, Urdu 9%, Mixed 4%) and Funnel (Website Checkout 61% vs WhatsApp Funnel 39%).

### PAGE 2: AD EXPLORER (SEARCHABLE LIBRARY)
- Sticky multi-facet filter toolbar:
  - Search input, Industry select, "Active Only" toggle (on by default), Duration filter (Any / 7d+ / 30d+ Survivors / 60d+), quick toggle chips for "COD", "WhatsApp", "Free Delivery", dropdowns for Hook Type, Language, Media Format (Image/Video/Carousel), and Sort dropdown ("Longest Running", "Most Variants", "Newest").
- 3-column responsive grid of rich Ad Cards (show 6 realistic Pakistani ads — e.g., Khaadi Winter Khaddar, Audionic Airbud 550, DermaGlow PK Vitamin C Serum in Roman-Urdu, Zameen.com DHA Plots, Peshawar Kheri Leather Chappals, SkillForge PK Freelancing Bootcamp):
  - Top row: Brand monogram avatar, Brand Name, Industry chip, green "Active · 47d" pill, amber "×6 variants" pill.
  - Creative Preview: Clean aspect-ratio media frame with subtle Video/Carousel format badge (and tasteful dark placeholder gradient when preview unavailable).
  - Copy Preview: Clean 3–4 line ad copy (authentic Pakistani English / Roman-Urdu / Urdu — zero scraped UI junk!).
  - Commercial Signal Pills: Monospace price pill ("Rs. 2,499"), "COD", "WhatsApp", "Free Delivery", "Roman-Urdu", "Direct Offer".
  - Footer: CTA badge ("Send WhatsApp Message" / "Shop Now") + "Inspect ->" button.
- Clicking any card opens a clean right-side Slide-Over **Ad Detail Drawer** showing: full ad copy, creative preview, extracted commercial fields table (PKR price, discount, COD, WhatsApp number `+92 300 4128901`, landing domain `dermaglow.pk`), a mini "Survival & Variant History" sparkline chart, and "View on Meta Ad Library" external link button.

### PAGE 3: WINNING PATTERNS & PKR PRICING
- Prominent Industry Pill Selector at top (Fashion selected by default) + honest sample-size indicator badge ("Based on 112 verified 30d+ Fashion survivors").
- Row 1 — "What Makes Ads Survive 30+ Days" (4 insight cards):
  1. COD Survival Lift (e.g., "COD ads run 1.8× longer — 44d vs 24d avg")
  2. Funnel Comparison (WhatsApp avg 39d vs Website avg 31d)
  3. Top Winning Hook + Whitespace Opportunity tag ("Urgency/FOMO is underused at 9% — Opportunity")
  4. Top Creative Format ("Video creatives lead 30d+ survival at 54%")
- Row 2 (7/5 grid):
  - Left: **PKR Price Band Distribution** bar chart (`< Rs. 500`, `Rs. 500–1.5k`, `Rs. 1.5k–3k`, `Rs. 3k–7k`, `Rs. 7k–15k`, `Rs. 15k+`) with Min (`Rs. 899`), Median (`Rs. 2,499`), and P75 (`Rs. 4,950`) monospace stat badges.
  - Right: **Interactive Price Positioning Checker** card — PKR numeric input ("Enter your product price in Rs."), "Check Market Position" emerald button, displaying a visual percentile bar ("62nd Percentile · Upper Mid-Range"), "28 competing active ads within ±20%", and a sharp tactical recommendation.

### PAGE 4: BRANDS (DIRECTORY + BRAND DETAIL)
- Directory View: Search & industry filter + crisp data table of Pakistani brands showing Brand Name & Domain, Primary Industry, Active Ads, Max Variants (`×14`), Avg Survival Days, COD %, WhatsApp %, Median PKR Price, Momentum badge (`Scaling`, `Steady`, `Slowing`), and a subtle `Watch` bookmark button (styled cleanly for future auth).
- Include a clickable toggle or sub-view for **Brand Detail** (e.g. "Bonanza Satrangi"): Brand header with stats strip, a Launch Velocity timeline chart, Hook & Funnel breakdown pills, and that brand's active creative grid below.

### PAGE 5: AD COPY LAB (GRADER + AI STRATEGY PLAYBOOK)
- Clean segmented tab switcher at top: `Ad Copy Grader` | `AI Strategy Playbook (Gemini)`.
- **Tab 1 — Ad Copy Grader (50/50 split):**
  - Left: Ad Copy textarea (supports English / Roman-Urdu / Urdu, pre-filled with a realistic editable Pakistani sample), Industry dropdown, PKR Price input, COD & WhatsApp checkboxes, emerald "Score Against Winners" CTA.
  - Right: Clean radial score gauge (`78 / 100 · Strong`), subtle honesty chip ("Statistical Benchmark v1 · vs 112 Fashion survivors"), Detected Signals badge row (Hook, Language, Price, COD, Urgency, CTA), and a prioritized "How to Beat Market Winners" checklist with green checkmarks and amber improvement items.
- **Tab 2 — AI Strategy Playbook:**
  - Controls bar: Industry select, optional custom product/angle input ("e.g., Unstitched winter khaddar Rs. 2,999"), violet-accented "Generate Tactical Brief" button + "Cached 3h ago" badge.
  - Structured Playbook Output Card:
    - Market Whitespace summary
    - Recommended Psychological Angle
    - 3 Copy-Ready Hooks (mix of Roman-Urdu & English) each with its own 1-click Copy button
    - Recommended Offer & Checkout Structure (PKR price framing, COD, WhatsApp vs Website CTA)
    - Evidence Footer ("Grounded in 412 clean Fashion ads · 48% COD · Median Rs. 2,499") + "Copy Markdown Brief" button.

### PAGE 6: PIPELINE HEALTH (DATA TRANSPARENCY)
- Top health banner: Green "Automated Ingestion Healthy" badge, Last Run timestamp, Next Scheduled Cron countdown (`in 5h 42m`), Acceptance Rate (`74.2%`), Zero-UI-Leak Guarantee badge.
- Two charts side-by-side:
  1. "Database Growth Over Time" cumulative clean ads line chart.
  2. "Quality Gate Rejections Breakdown" horizontal bars showing exactly what garbage was blocked (Non-PK / Global Ads, Duplicate Content Hash, Empty/Short Copy, Meta UI Artifacts).
- Bottom table: "Recent Scheduled Runs (GitHub Actions)" with Run Time, Industries, Intercepted, Accepted, New, Updated, Rejected, and Status pill (`Success` / `Partial`).

### CODE & ARCHITECTURE REQUIREMENTS
- Build with clean modular React + TypeScript + Tailwind CSS components, Recharts (or Lucide + lightweight SVG charts) for interactive visualizations, and Lucide icons.
- Keep all mock/sample data cleanly isolated in a single `data/mockData.ts` file with clean TypeScript interfaces matching REST endpoints (`/api/pulse`, `/api/ads`, `/api/patterns`, `/api/brands`, `/api/lab/grade`, `/api/lab/brief`, `/api/pipeline/health`) so real backend API routes can swap in with zero UI rewrites.
- Ensure every interaction (tabs, filters, ad detail drawer, price checker, copy grader, brand detail view, copy-to-clipboard buttons) works smoothly with realistic Pakistani D2C sample data.
```
