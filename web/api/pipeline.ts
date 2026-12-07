import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sbFetch, setCorsAndCache } from './_lib/supabase.js'
import { sendServerError } from './_lib/validation.js'

interface ScrapeRunRow {
  id: number
  started_at: string
  finished_at: string | null
  status: 'running' | 'success' | 'partial' | 'failed'
  industries_targeted: string[]
  raw_intercepted: number
  accepted_count: number
  inserted_new: number
  updated_existing: number
  rejected_count: number
  rejection_breakdown: Record<string, number>
  error_summary: string | null
}

const REJECTION_GROUPS: Record<string, string> = {
  low_pk_relevance: 'Non-PK / global ads',
  eu_global_non_pk: 'Non-PK / global ads',
  blocked_page_category: 'Non-PK / global ads',
  foreign_currency_non_pk: 'Non-PK / global ads',
  known_non_pk_brand: 'Non-PK / global ads',
  state_media: 'Non-PK / global ads',
  political_or_state_disclaimer: 'Non-PK / global ads',
  duplicate_content_hash: 'Duplicate content',
  duplicate_ad_id: 'Duplicate content',
  copy_too_short: 'Empty / short copy',
  ui_chrome_leak: 'Meta UI artifacts',
  invalid_page_name: 'Meta UI artifacts',
  invalid_ad_id: 'Meta UI artifacts',
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const [{ data: runs }, { count: totalCleanAds }, { data: dailyVol }] = await Promise.all([
      sbFetch<ScrapeRunRow[]>('scrape_runs', {
        params: {
          select: 'id,started_at,finished_at,status,industries_targeted,raw_intercepted,accepted_count,inserted_new,updated_existing,rejected_count,rejection_breakdown',
          order: 'started_at.desc',
          limit: 20,
        },
      }),
      sbFetch<Array<{ ad_archive_id: string }>>('ads', {
        params: { select: 'ad_archive_id', limit: 1 },
        prefer: 'count=exact',
      }),
      sbFetch<Array<{ snapshot_date: string; tracked_ads: number; active_ads: number }>>('v_daily_volume', {
        params: { select: 'snapshot_date,tracked_ads,active_ads', order: 'snapshot_date.desc', limit: 60 },
      }),
    ])

    const runList = runs ?? []
    const totalIntercepted = runList.reduce((acc, r) => acc + (r.raw_intercepted || 0), 0)
    const totalAccepted = runList.reduce((acc, r) => acc + (r.accepted_count || 0), 0)
    const acceptanceRate = totalIntercepted > 0
      ? Math.round((totalAccepted / totalIntercepted) * 1000) / 10
      : 0

    // Aggregate rejection reasons into 4 human-readable buckets
    const grouped: Record<string, number> = {
      'Duplicate content': 0,
      'Non-PK / global ads': 0,
      'Empty / short copy': 0,
      'Meta UI artifacts': 0,
    }
    let totalRejected = 0
    for (const r of runList) {
      for (const [k, cnt] of Object.entries(r.rejection_breakdown || {})) {
        const label = REJECTION_GROUPS[k] ?? 'Non-PK / global ads'
        grouped[label] = (grouped[label] ?? 0) + Number(cnt || 0)
        totalRejected += Number(cnt || 0)
      }
    }
    const rejectionBreakdown = Object.entries(grouped)
      .map(([label, count]) => ({
        label,
        count,
        pct: totalRejected > 0 ? Math.round((count / totalRejected) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)

    setCorsAndCache(res, 60)
    return res.status(200).json({
      total_clean_ads: totalCleanAds ?? 0,
      acceptance_rate_pct: acceptanceRate,
      last_run: runList[0] ?? null,
      recent_runs: runList,
      daily_growth: [...(dailyVol ?? [])].reverse(),
      rejection_breakdown: rejectionBreakdown,
    })
  } catch (err) {
    return sendServerError(res, 'pipeline', err)
  }
}
