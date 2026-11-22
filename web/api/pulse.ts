import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sbFetch, setCorsAndCache } from './_lib/supabase.js'
import { getMonogram, HOOK_LABELS, INDUSTRY_LABELS } from './_lib/analytics.js'

interface AdRow {
  ad_archive_id: string
  page_id: string
  page_name: string
  industry: string
  is_active: boolean
  days_active: number | null
  collation_count: number
  has_cod: boolean
  has_whatsapp: boolean
  price_pkr: number | null
  language: string
  hook_type: string
  season_tag: string
  first_seen_at: string
}

interface SnapshotRow {
  snapshot_date: string
  is_active: boolean
  collation_count: number
}

interface ScrapeRunRow {
  started_at: string
  finished_at: string | null
  status: string
  accepted_count: number
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const industry = typeof req.query.industry === 'string' && req.query.industry !== 'all' ? req.query.industry : ''
    const days = Math.min(90, Math.max(7, Number(req.query.days) || 30))

    const adParams: Record<string, string | number> = {
      select: 'ad_archive_id,page_id,page_name,industry,is_active,days_active,collation_count,has_cod,has_whatsapp,price_pkr,language,hook_type,season_tag,first_seen_at',
      limit: 2000,
    }
    if (industry) {
      adParams.industry = `eq.${industry}`
    }

    const [{ data: ads }, { data: snapshots }, { data: recentRuns }] = await Promise.all([
      sbFetch<AdRow[]>('ads', { params: adParams }),
      sbFetch<SnapshotRow[]>('ad_snapshots', {
        params: {
          select: 'snapshot_date,is_active,collation_count',
          order: 'snapshot_date.asc',
          limit: 5000,
        },
      }),
      sbFetch<ScrapeRunRow[]>('scrape_runs', {
        params: {
          select: 'started_at,finished_at,status,accepted_count',
          order: 'started_at.desc',
          limit: 1,
        },
      }),
    ])

    const rows = ads ?? []
    const totalAds = rows.length
    const activeRows = rows.filter((r) => r.is_active)
    const activeAds = activeRows.length
    const uniqueBrands = new Set(rows.map((r) => r.page_id)).size
    const weekAgoMs = Date.now() - 7 * 86_400_000
    const newThisWeek = rows.filter((r) => new Date(r.first_seen_at).getTime() >= weekAgoMs).length

    const codCount = rows.filter((r) => r.has_cod).length
    const waCount = rows.filter((r) => r.has_whatsapp).length
    const withDays = rows.filter((r) => r.days_active !== null)
    const survivors30d = withDays.filter((r) => (r.days_active ?? 0) >= 30).length

    const codRate = totalAds ? Math.round((codCount / totalAds) * 1000) / 10 : 0
    const waRate = totalAds ? Math.round((waCount / totalAds) * 1000) / 10 : 0
    const survivorRate = withDays.length ? Math.round((survivors30d / withDays.length) * 1000) / 10 : 0

    // Industry share
    const indCounts: Record<string, number> = {}
    for (const r of rows) indCounts[r.industry] = (indCounts[r.industry] ?? 0) + 1
    const industryBreakdown = Object.entries(indCounts)
      .sort((a, b) => b[1] - a[1])
      .map(([slug, count]) => ({
        slug,
        label: INDUSTRY_LABELS[slug] ?? slug,
        count,
        pct: totalAds ? Math.round((count / totalAds) * 100) : 0,
      }))

    // Hook psychology breakdown
    const hookCounts: Record<string, number> = {}
    for (const r of rows) hookCounts[r.hook_type] = (hookCounts[r.hook_type] ?? 0) + 1
    const hookBreakdown = Object.entries(hookCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([slug, count]) => ({
        slug,
        label: HOOK_LABELS[slug] ?? slug,
        count,
        pct: totalAds ? Math.round((count / totalAds) * 100) : 0,
      }))

    // Language split
    const langCounts: Record<string, number> = { english: 0, roman_urdu: 0, urdu: 0, mixed: 0 }
    for (const r of rows) langCounts[r.language] = (langCounts[r.language] ?? 0) + 1
    const languageMix = [
      { key: 'english', label: 'English', pct: totalAds ? Math.round((langCounts.english / totalAds) * 100) : 0 },
      { key: 'roman_urdu', label: 'Roman-Urdu', pct: totalAds ? Math.round((langCounts.roman_urdu / totalAds) * 100) : 0 },
      { key: 'urdu', label: 'Urdu', pct: totalAds ? Math.round((langCounts.urdu / totalAds) * 100) : 0 },
      { key: 'mixed', label: 'Mixed', pct: totalAds ? Math.round((langCounts.mixed / totalAds) * 100) : 0 },
    ]

    // Top scaling brands
    const brandAgg: Record<string, { page_id: string; name: string; industry: string; activeAds: number; maxVariants: number }> = {}
    for (const r of rows) {
      const b = brandAgg[r.page_id] ?? {
        page_id: r.page_id,
        name: r.page_name,
        industry: INDUSTRY_LABELS[r.industry] ?? r.industry,
        activeAds: 0,
        maxVariants: 1,
      }
      if (r.is_active) b.activeAds += 1
      b.maxVariants = Math.max(b.maxVariants, r.collation_count || 1)
      brandAgg[r.page_id] = b
    }
    const topBrands = Object.values(brandAgg)
      .sort((a, b) => b.activeAds * 2 + b.maxVariants - (a.activeAds * 2 + a.maxVariants))
      .slice(0, 5)
      .map((b) => ({
        page_id: b.page_id,
        name: b.name,
        industry: b.industry,
        ads: b.activeAds,
        variants: b.maxVariants,
        initials: getMonogram(b.name),
      }))

    // Daily timeseries from ad_snapshots
    const byDate: Record<string, { date: string; active: number; total: number }> = {}
    for (const s of snapshots ?? []) {
      const bucket = byDate[s.snapshot_date] ?? { date: s.snapshot_date, active: 0, total: 0 }
      bucket.total += 1
      if (s.is_active) bucket.active += 1
      byDate[s.snapshot_date] = bucket
    }
    const timeseries = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)).slice(-days)

    // Active season tag (mode of rows or current calendar)
    const seasonCounts: Record<string, number> = {}
    for (const r of rows) seasonCounts[r.season_tag] = (seasonCounts[r.season_tag] ?? 0) + 1
    const dominantSeason = Object.entries(seasonCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'regular'

    setCorsAndCache(res, 60)
    return res.status(200).json({
      kpis: {
        total_ads: totalAds,
        active_ads: activeAds,
        new_this_week: newThisWeek,
        unique_brands: uniqueBrands,
        cod_rate_pct: codRate,
        whatsapp_rate_pct: waRate,
        website_rate_pct: Math.round((100 - waRate) * 10) / 10,
        survivor_30d_pct: survivorRate,
      },
      timeseries,
      top_brands: topBrands,
      industry_breakdown: industryBreakdown,
      hook_breakdown: hookBreakdown,
      language_mix: languageMix,
      season_tag: dominantSeason,
      last_sync_at: recentRuns?.[0]?.finished_at ?? recentRuns?.[0]?.started_at ?? null,
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error'
    return res.status(500).json({ error: message })
  }
}
