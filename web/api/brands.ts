import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sbFetch } from './_lib/supabase.js'
import { isOwnerAuthenticated } from './_lib/auth.js'
import { formatPkr, getMonogram, INDUSTRY_LABELS } from './_lib/analytics.js'
import {
  ALLOWED_INDUSTRIES,
  maskPhoneInUrl,
  maskPhoneNumber,
  maskPhoneNumbersInText,
  sanitizeHttpUrl,
  sanitizeSearchQuery,
  sendServerError,
  validateAllowlist,
  validateSafeId,
} from './_lib/validation.js'

interface BrandViewRow {
  page_id: string
  page_name: string
  page_url: string | null
  primary_industry: string
  page_like_count: number | null
  active_ads_count: number
  total_ads_seen: number
  max_variants: number
  first_seen_at: string
  last_seen_at: string
  avg_days_active: number | null
  cod_pct: number | null
  whatsapp_pct: number | null
  median_pkr: number | null
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Vary', 'Cookie')

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const isOwner = isOwnerAuthenticated(req)

  try {
    // Brand detail mode: /api/brands?page_id=<id>
    if (req.query.page_id !== undefined) {
      const pageId = validateSafeId(req.query.page_id)
      if (!pageId) {
        return res.status(400).json({ error: 'Invalid brand ID.' })
      }
      const [{ data: brandRows }, { data: brandAds }] = await Promise.all([
        sbFetch<BrandViewRow[]>('v_brand_intelligence', {
          params: { select: '*', page_id: `eq.${pageId}`, limit: 1 },
        }),
        sbFetch<Array<Record<string, unknown>>>('ads', {
          params: {
            select: 'ad_archive_id,ad_copy,headline,media_type,media_thumb_url,primary_cta,is_active,days_active,collation_count,price_pkr,has_cod,has_whatsapp,hook_type,language,start_date',
            page_id: `eq.${pageId}`,
            order: 'is_active.desc,days_active.desc.nullslast',
            limit: isOwner ? 40 : 10,
          },
        }),
      ])

      if (!brandRows || !brandRows.length) {
        return res.status(404).json({ error: 'Brand not found' })
      }
      const b = brandRows[0]
      return res.status(200).json({
        brand: {
          page_id: b.page_id,
          name: b.page_name,
          initials: getMonogram(b.page_name),
          page_url: maskPhoneInUrl(sanitizeHttpUrl(b.page_url, false)),
          industry_slug: b.primary_industry,
          industry: INDUSTRY_LABELS[b.primary_industry] ?? b.primary_industry,
          page_like_count: b.page_like_count,
          ads: b.active_ads_count,
          total_ads: b.total_ads_seen,
          variants: b.max_variants || 1,
          avg_days: Math.round(Number(b.avg_days_active || 0)),
          cod_pct: Math.round(Number(b.cod_pct || 0)),
          whatsapp_pct: Math.round(Number(b.whatsapp_pct || 0)),
          median_price: formatPkr(b.median_pkr),
          momentum: b.active_ads_count >= 5 || b.max_variants >= 4 ? 'Scaling' : 'Steady',
        },
        ads: (brandAds ?? []).map((a) => ({
          ...a,
          ad_copy: maskPhoneNumbersInText(typeof a.ad_copy === 'string' ? a.ad_copy : ''),
          headline: typeof a.headline === 'string' && a.headline ? maskPhoneNumbersInText(a.headline) : null,
          ...(typeof a.whatsapp_number === 'string' ? { whatsapp_number: maskPhoneNumber(a.whatsapp_number) } : {}),
          ...(typeof a.link_url === 'string' ? { link_url: maskPhoneInUrl(sanitizeHttpUrl(a.link_url, false)) } : {}),
        })),
      })
    }

    // Directory list mode (guest capped at Top 20 preview; Owner unlocks up to 500)
    const q = sanitizeSearchQuery(req.query.q)
    const industry = validateAllowlist(req.query.industry, ALLOWED_INDUSTRIES)
    const limit = isOwner
      ? Math.min(500, Math.max(10, Math.floor(Number(req.query.limit) || 500)))
      : Math.min(20, Math.max(1, Math.floor(Number(req.query.limit) || 20)))

    const params: Record<string, string | number | undefined> = {
      select: '*',
      order: 'active_ads_count.desc,max_variants.desc',
      limit,
    }
    if (industry) params.primary_industry = `eq.${industry}`
    if (q) {
      params.page_name = `ilike.*${q}*`
    }

    const { data, count } = await sbFetch<BrandViewRow[]>('v_brand_intelligence', {
      params,
      prefer: 'count=exact',
    })
    const items = (data ?? []).map((b) => ({
      page_id: b.page_id,
      name: b.page_name,
      initials: getMonogram(b.page_name),
      industry_slug: b.primary_industry,
      industry: INDUSTRY_LABELS[b.primary_industry] ?? b.primary_industry,
      ads: b.active_ads_count,
      total_ads: b.total_ads_seen,
      variants: b.max_variants || 1,
      avg_days: Math.round(Number(b.avg_days_active || 0)),
      cod_pct: Math.round(Number(b.cod_pct || 0)),
      whatsapp_pct: Math.round(Number(b.whatsapp_pct || 0)),
      median_price: formatPkr(b.median_pkr),
      momentum: b.active_ads_count >= 5 || b.max_variants >= 4 ? 'Scaling' : 'Steady',
    }))

    const total = count ?? items.length
    return res.status(200).json({
      items,
      total,
      preview_limited: !isOwner && total > items.length,
    })
  } catch (err) {
    return sendServerError(res, 'brands', err)
  }
}
