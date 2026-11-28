import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sbFetch, setCorsAndCache } from './_lib/supabase.js'
import {
  checkPricePosition,
  computePriceBandBreakdown,
  HOOK_LABELS,
  INDUSTRY_LABELS,
} from './_lib/analytics.js'
import {
  ALLOWED_INDUSTRIES,
  parseJsonBody,
  sendServerError,
  validateAllowlist,
} from './_lib/validation.js'

interface PatternAdRow {
  days_active: number | null
  has_cod: boolean
  has_whatsapp: boolean
  has_free_delivery: boolean
  hook_type: string
  media_type: string
  price_pkr: number | null
}

function avg(nums: number[]): number {
  if (!nums.length) return 0
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    // POST /api/patterns -> Interactive PKR Price Positioning Checker
    if (req.method === 'POST') {
      const body = parseJsonBody(req.body)
      if (!body) {
        return res.status(400).json({ error: 'Invalid JSON request body.' })
      }
      const industry = validateAllowlist(body.industry, ALLOWED_INDUSTRIES) || 'fashion'
      const rawPriceStr = String(body.price_pkr ?? '').replace(/,/g, '').replace(/(?:rs\.?|pkr)\s*/gi, '').trim()
      const pricePkr = Number(rawPriceStr)
      if (!rawPriceStr || !Number.isFinite(pricePkr) || pricePkr <= 0 || pricePkr > 1_000_000_000) {
        return res.status(400).json({ error: 'Please enter a valid positive PKR price.' })
      }

      const params: Record<string, string | number> = {
        select: 'price_pkr',
        price_pkr: 'not.is.null',
        industry: `eq.${industry}`,
        limit: 2000,
      }

      const { data } = await sbFetch<Array<{ price_pkr: number }>>('ads', { params })
      const prices = (data ?? []).map((r) => r.price_pkr).filter((p) => p > 0)
      return res.status(200).json(checkPricePosition(pricePkr, prices))
    }

    if (req.method !== 'GET') {
      return res.status(405).json({ error: 'Method not allowed' })
    }

    const industry = validateAllowlist(req.query.industry, ALLOWED_INDUSTRIES) || 'fashion'
    const minDays = Math.min(365, Math.max(7, Math.floor(Number(req.query.min_days) || 30)))

    const params: Record<string, string | number> = {
      select: 'days_active,has_cod,has_whatsapp,has_free_delivery,hook_type,media_type,price_pkr',
      industry: `eq.${industry}`,
      limit: 2000,
    }

    const { data } = await sbFetch<PatternAdRow[]>('ads', { params })
    const allAds = data ?? []
    const withDays = allAds.filter((a) => a.days_active !== null)
    const survivors = withDays.filter((a) => (a.days_active ?? 0) >= minDays)
    const lowSampleWarning = survivors.length < 15

    const codDays = withDays.filter((a) => a.has_cod).map((a) => a.days_active as number)
    const nonCodDays = withDays.filter((a) => !a.has_cod).map((a) => a.days_active as number)
    const avgCod = avg(codDays)
    const avgNonCod = avg(nonCodDays)
    const codLift = avgNonCod > 0 && avgCod > 0 ? Math.round((avgCod / avgNonCod) * 10) / 10 : null

    const waDays = withDays.filter((a) => a.has_whatsapp).map((a) => a.days_active as number)
    const webDays = withDays.filter((a) => !a.has_whatsapp).map((a) => a.days_active as number)

    // Hook distribution & whitespace opportunity
    const hookCounts: Record<string, number> = {}
    for (const a of allAds) hookCounts[a.hook_type] = (hookCounts[a.hook_type] ?? 0) + 1
    const hookStats = Object.entries(hookCounts)
      .filter(([slug]) => slug !== 'other')
      .map(([slug, count]) => ({
        slug,
        label: HOOK_LABELS[slug] ?? slug,
        count,
        pct: allAds.length ? Math.round((count / allAds.length) * 100) : 0,
      }))
      .sort((a, b) => b.pct - a.pct)

    const whitespaceHook =
      hookStats.filter((h) => h.count > 0).sort((a, b) => a.pct - b.pct)[0] ?? null

    // Leading media format among survivors (fallback to allAds if no survivors yet)
    const mediaPool = survivors.length ? survivors : allAds
    const mediaCounts: Record<string, number> = {}
    for (const a of mediaPool) {
      const m = a.media_type === 'dpa' || a.media_type === 'dco' ? 'carousel' : a.media_type
      mediaCounts[m] = (mediaCounts[m] ?? 0) + 1
    }
    const topMediaEntry = Object.entries(mediaCounts).sort((a, b) => b[1] - a[1])[0]
    const topMediaPct = topMediaEntry && mediaPool.length
      ? Math.round((topMediaEntry[1] / mediaPool.length) * 100)
      : 0

    // Price intelligence
    const prices = allAds.map((a) => a.price_pkr).filter((p): p is number => p !== null && p > 0)
    const priceBreakdown = computePriceBandBreakdown(prices)

    setCorsAndCache(res, 90)
    return res.status(200).json({
      industry,
      industry_label: INDUSTRY_LABELS[industry] ?? industry,
      total_ads: allAds.length,
      survivor_count: survivors.length,
      min_days: minDays,
      low_sample_warning: lowSampleWarning,
      insights: {
        cod_lift: codLift,
        avg_days_cod: avgCod,
        avg_days_non_cod: avgNonCod,
        avg_days_whatsapp: avg(waDays),
        avg_days_website: avg(webDays),
        whitespace_hook: whitespaceHook,
        top_media_format: topMediaEntry?.[0] ?? 'image',
        top_media_pct: topMediaPct,
      },
      hook_stats: hookStats,
      price_stats: priceBreakdown,
    })
  } catch (err) {
    return sendServerError(res, 'patterns', err)
  }
}
