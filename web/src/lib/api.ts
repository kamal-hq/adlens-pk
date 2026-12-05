export const CANONICAL_INDUSTRIES = [
  { slug: 'all', label: 'All industries' },
  { slug: 'fashion', label: 'Fashion' },
  { slug: 'electronics', label: 'Electronics' },
  { slug: 'beauty_health', label: 'Beauty & Health' },
  { slug: 'food_beverage', label: 'Food & Beverage' },
  { slug: 'real_estate', label: 'Real Estate' },
  { slug: 'education', label: 'Education' },
  { slug: 'home_living', label: 'Home & Living' },
  { slug: 'general', label: 'General' },
] as const

export const SEASON_LABELS: Record<string, string> = {
  ramzan: 'Ramzan season',
  eid_ul_fitr: 'Eid-ul-Fitr season',
  eid_ul_adha: 'Eid-ul-Adha season',
  independence_day: '14 August sales',
  blessed_friday_1111: '11.11 / Blessed Friday',
  winter_sale: 'Winter sales season',
  summer_lawn: 'Summer lawn season',
  regular: 'Regular retail cycle',
}

export interface PulseResponse {
  kpis: {
    total_ads: number
    active_ads: number
    new_this_week: number
    unique_brands: number
    cod_rate_pct: number
    whatsapp_rate_pct: number
    website_rate_pct: number
    survivor_30d_pct: number
  }
  timeseries: Array<{ date: string; active: number; total: number }>
  top_brands: Array<{
    page_id: string
    name: string
    industry: string
    ads: number
    variants: number
    initials: string
  }>
  industry_breakdown: Array<{ slug: string; label: string; count: number; pct: number }>
  hook_breakdown: Array<{ slug: string; label: string; count: number; pct: number }>
  language_mix: Array<{ key: string; label: string; pct: number }>
  season_tag: string
  last_sync_at: string | null
}

export interface AdDto {
  id: string
  page_id: string
  brand: string
  monogram: string
  industry_slug: string
  industry: string
  days: number
  is_active: boolean
  variants: number
  format: 'Video' | 'Carousel' | 'Image'
  media_thumb_url: string | null
  copy: string
  headline: string | null
  price: string
  price_pkr: number | null
  signals: string[]
  cta: string
  whatsapp_number: string | null
  link_url: string | null
  domain: string
  language: string
  hook_type: string
  start_date: string | null
  platforms: string[]
  accent: string
  meta_library_url: string
}

export interface AdsListResponse {
  items: AdDto[]
  total: number
  page: number
  limit: number
  has_more: boolean
  preview_limited?: boolean
}

export interface AuthStatusResponse {
  authenticated: boolean
  configured: boolean
  role: 'owner' | 'guest'
  expires_at: string | null
}

export interface AdDetailResponse {
  ad: AdDto
  snapshots: Array<{
    snapshot_date: string
    is_active: boolean
    days_active: number | null
    collation_count: number
  }>
}

export interface PatternsResponse {
  industry: string
  industry_label: string
  total_ads: number
  survivor_count: number
  min_days: number
  low_sample_warning: boolean
  insights: {
    cod_lift: number | null
    avg_days_cod: number
    avg_days_non_cod: number
    avg_days_whatsapp: number
    avg_days_website: number
    whitespace_hook: { slug: string; label: string; count: number; pct: number } | null
    top_media_format: string
    top_media_pct: number
  }
  hook_stats: Array<{ slug: string; label: string; count: number; pct: number }>
  price_stats: {
    count: number
    min: number | null
    median: number | null
    p75: number | null
    max: number | null
    bands: Array<{ label: string; count: number; pct: number }>
  }
}

export interface PriceCheckResponse {
  percentile: number
  tier: string
  competitors_in_band: number
  median_pkr: number | null
  recommendation: string
}

export interface BrandItem {
  page_id: string
  name: string
  initials: string
  industry_slug: string
  industry: string
  ads: number
  total_ads: number
  variants: number
  avg_days: number
  cod_pct: number
  whatsapp_pct: number
  median_price: string
  momentum: 'Scaling' | 'Steady'
}

export interface BrandDetailResponse {
  brand: BrandItem & { page_url: string | null; page_like_count: number | null }
  ads: Array<{
    ad_archive_id: string
    ad_copy: string
    media_type: string
    is_active: boolean
    days_active: number | null
    collation_count: number
    price_pkr: number | null
    has_cod: boolean
    has_whatsapp: boolean
    primary_cta: string
  }>
}

export interface GradeResponse {
  score: number
  tier: string
  scoring_mode: 'statistical_v1'
  survivor_sample: number
  signals: Record<string, boolean>
  recommendations: Array<{ text: string; done: boolean }>
}

export interface BriefResponse {
  cached: boolean
  generated_at: string
  ads_evaluated: number
  evidence: { total_ads: number; cod_pct: number; whatsapp_pct: number; median_pkr: string }
  brief: {
    title: string
    whitespace_headline: string
    whitespace_body: string
    angle_headline: string
    angle_body: string
    suggested_hooks: string[]
    offer_structure: string
  }
}

export interface PipelineResponse {
  total_clean_ads: number
  acceptance_rate_pct: number
  last_run: {
    id: number
    started_at: string
    finished_at: string | null
    status: string
    raw_intercepted: number
    accepted_count: number
  } | null
  recent_runs: Array<{
    id: number
    started_at: string
    finished_at: string | null
    status: string
    industries_targeted: string[]
    raw_intercepted: number
    accepted_count: number
    inserted_new: number
    updated_existing: number
    rejected_count: number
  }>
  daily_growth: Array<{ snapshot_date: string; tracked_ads: number; active_ads: number }>
  rejection_breakdown: Array<{ label: string; count: number; pct: number }>
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: 'same-origin', ...init })
  const contentType = res.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) {
    throw new Error('API route unavailable in static preview — run via Vercel (`vercel dev`) or deployed Vercel URL.')
  }
  const json = await res.json()
  if (!res.ok) {
    throw new Error(json?.error || `Request failed (${res.status})`)
  }
  return json as T
}

export function apiGetAuth() {
  return fetchJson<AuthStatusResponse>('/api/auth')
}

export function apiOwnerLogin(password: string) {
  return fetchJson<AuthStatusResponse>('/api/auth?action=login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'login', password }),
  })
}

export function apiOwnerLogout() {
  return fetchJson<AuthStatusResponse>('/api/auth?action=logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'logout' }),
  })
}

export function apiGetPulse(industry = 'all', days = 30) {
  const qs = new URLSearchParams({ industry, days: String(days) })
  return fetchJson<PulseResponse>(`/api/pulse?${qs.toString()}`)
}

export function apiGetAds(params: Record<string, string | number | boolean | undefined>) {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v))
    else if (k === 'active' && v === false) qs.set(k, 'false')
  }
  return fetchJson<AdsListResponse>(`/api/ads?${qs.toString()}`)
}

export function apiGetAdDetail(id: string) {
  return fetchJson<AdDetailResponse>(`/api/ads?id=${encodeURIComponent(id)}`)
}

export function apiGetPatterns(industry: string) {
  return fetchJson<PatternsResponse>(`/api/patterns?industry=${encodeURIComponent(industry)}`)
}

export function apiCheckPrice(industry: string, price_pkr: number) {
  return fetchJson<PriceCheckResponse>('/api/patterns', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ industry, price_pkr }),
  })
}

export function apiGetBrands(q = '', industry = 'all', limit?: number) {
  const qs = new URLSearchParams()
  if (q) qs.set('q', q)
  if (industry && industry !== 'all') qs.set('industry', industry)
  if (limit !== undefined) qs.set('limit', String(limit))
  return fetchJson<{ items: BrandItem[]; total: number; preview_limited?: boolean }>(`/api/brands?${qs.toString()}`)
}

export function apiGetBrandDetail(pageId: string) {
  return fetchJson<BrandDetailResponse>(`/api/brands?page_id=${encodeURIComponent(pageId)}`)
}

export function apiGradeCopy(payload: {
  ad_copy: string
  industry: string
  price_pkr: string
  has_cod: boolean
  has_whatsapp: boolean
}) {
  return fetchJson<GradeResponse>('/api/lab?action=grade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function apiGenerateBrief(payload: {
  industry: string
  focus_note?: string
  force_refresh?: boolean
}) {
  return fetchJson<BriefResponse>('/api/lab?action=brief', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function apiGetPipeline() {
  return fetchJson<PipelineResponse>('/api/pipeline')
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Awaiting first crawl'
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.max(0, Math.round(diffMs / 60_000))
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.round(mins / 60)
  if (hrs < 48) return `${hrs}h ago`
  return `${Math.round(hrs / 24)}d ago`
}

export function formatPkrClient(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return '—'
  if (val >= 1_000_000) return `Rs. ${(val / 1_000_000).toFixed(1)}M`
  return `Rs. ${Math.round(val).toLocaleString('en-PK')}`
}
