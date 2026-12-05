import type { VercelRequest, VercelResponse } from '@vercel/node'
import { sbFetch } from './_lib/supabase.js'
import { isOwnerAuthenticated } from './_lib/auth.js'
import { formatPkr, getAccentForIndustry, getMonogram, HOOK_LABELS, INDUSTRY_LABELS } from './_lib/analytics.js'
import {
  ALLOWED_AD_SORTS,
  ALLOWED_HOOKS,
  ALLOWED_INDUSTRIES,
  ALLOWED_LANGUAGES,
  ALLOWED_MEDIA_TYPES,
  isNumericMetaId,
  maskPhoneInUrl,
  maskPhoneNumber,
  maskPhoneNumbersInText,
  sanitizeHttpUrl,
  sanitizeSearchQuery,
  sendServerError,
  validateAllowlist,
  validateSafeId,
} from './_lib/validation.js'

interface DbAd {
  ad_archive_id: string
  page_id: string
  page_name: string
  industry: string
  ad_copy: string
  headline: string | null
  media_type: string
  media_thumb_url: string | null
  link_url: string | null
  primary_cta: string
  publisher_platforms: string[]
  is_active: boolean
  start_date: string | null
  days_active: number | null
  collation_count: number
  price_pkr: number | null
  discount_pct: number | null
  has_cod: boolean
  has_open_parcel: boolean
  has_free_delivery: boolean
  has_whatsapp: boolean
  whatsapp_number: string | null
  language: string
  hook_type: string
  season_tag: string
  last_seen_at: string
}

function mapFormat(mt: string): 'Video' | 'Carousel' | 'Image' {
  if (mt === 'video') return 'Video'
  if (mt === 'carousel' || mt === 'dpa' || mt === 'dco') return 'Carousel'
  return 'Image'
}

function buildSignals(ad: DbAd): string[] {
  const out: string[] = []
  if (ad.has_cod) out.push(ad.has_open_parcel ? 'Open-Parcel COD' : 'COD')
  if (ad.has_whatsapp) out.push('WhatsApp')
  if (ad.has_free_delivery) out.push('Free delivery')
  if (ad.discount_pct) out.push(`${ad.discount_pct}% off`)
  if (ad.language === 'roman_urdu') out.push('Roman-Urdu')
  else if (ad.language === 'urdu') out.push('Urdu')
  else if (ad.language === 'mixed') out.push('Urdu/EN')
  if (ad.hook_type && ad.hook_type !== 'other') {
    out.push(HOOK_LABELS[ad.hook_type] ?? ad.hook_type)
  }
  return out
}

function formatAdDto(ad: DbAd) {
  const safeLink = maskPhoneInUrl(sanitizeHttpUrl(ad.link_url, false))
  const safeThumb = sanitizeHttpUrl(ad.media_thumb_url, true)
  let domain = ''
  if (safeLink) {
    try {
      domain = new URL(safeLink).hostname.replace(/^www\./, '')
    } catch {
      domain = ''
    }
  }
  const metaLibraryUrl = isNumericMetaId(ad.ad_archive_id)
    ? `https://www.facebook.com/ads/library/?id=${encodeURIComponent(ad.ad_archive_id)}`
    : 'https://www.facebook.com/ads/library/'

  return {
    id: ad.ad_archive_id,
    page_id: ad.page_id,
    brand: ad.page_name,
    monogram: getMonogram(ad.page_name),
    industry_slug: ad.industry,
    industry: INDUSTRY_LABELS[ad.industry] ?? ad.industry,
    days: ad.days_active ?? 1,
    is_active: ad.is_active,
    variants: ad.collation_count || 1,
    format: mapFormat(ad.media_type),
    media_thumb_url: safeThumb,
    copy: maskPhoneNumbersInText(ad.ad_copy),
    headline: ad.headline ? maskPhoneNumbersInText(ad.headline) : null,
    price: formatPkr(ad.price_pkr),
    price_pkr: ad.price_pkr,
    signals: buildSignals(ad),
    cta: ad.primary_cta || 'Learn More',
    whatsapp_number: maskPhoneNumber(ad.whatsapp_number),
    link_url: safeLink,
    domain,
    language: ad.language,
    hook_type: ad.hook_type,
    start_date: ad.start_date,
    platforms: ad.publisher_platforms ?? [],
    accent: getAccentForIndustry(ad.industry),
    meta_library_url: metaLibraryUrl,
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Vary', 'Cookie')

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const isOwner = isOwnerAuthenticated(req)

  try {
    // Detail mode: /api/ads?id=<ad_archive_id>
    if (req.query.id !== undefined) {
      const singleId = validateSafeId(req.query.id)
      if (!singleId) {
        return res.status(400).json({ error: 'Invalid ad ID.' })
      }
      const [{ data: adRows }, { data: snapshots }] = await Promise.all([
        sbFetch<DbAd[]>('ads', {
          params: { select: '*', ad_archive_id: `eq.${singleId}`, limit: 1 },
        }),
        sbFetch<Array<{ snapshot_date: string; is_active: boolean; days_active: number | null; collation_count: number }>>(
          'ad_snapshots',
          {
            params: {
              select: 'snapshot_date,is_active,days_active,collation_count',
              ad_archive_id: `eq.${singleId}`,
              order: 'snapshot_date.asc',
              limit: 90,
            },
          },
        ),
      ])
      if (!adRows || !adRows.length) {
        return res.status(404).json({ error: 'Ad not found' })
      }
      return res.status(200).json({
        ad: formatAdDto(adRows[0]),
        snapshots: snapshots ?? [],
      })
    }

    // Explorer list mode (strictly allowlisted filters & sanitized search)
    const requestedPage = Math.max(1, Math.floor(Number(req.query.page) || 1))
    if (!isOwner && requestedPage > 1) {
      return res.status(401).json({
        error: 'Owner sign-in is required to browse beyond the Page 1 preview.',
        auth_required: true,
      })
    }

    const q = sanitizeSearchQuery(req.query.q)
    const industry = validateAllowlist(req.query.industry, ALLOWED_INDUSTRIES)
    const activeOnly = req.query.active !== 'false'
    const minDays = Math.min(3650, Math.max(0, Math.floor(Number(req.query.min_days) || 0)))
    const cod = req.query.cod === 'true'
    const whatsapp = req.query.whatsapp === 'true'
    const freeDelivery = req.query.free_delivery === 'true'
    const hook = validateAllowlist(req.query.hook, ALLOWED_HOOKS)
    const lang = validateAllowlist(req.query.lang, ALLOWED_LANGUAGES)
    const media = validateAllowlist(req.query.media, ALLOWED_MEDIA_TYPES)
    const sort = validateAllowlist(req.query.sort, ALLOWED_AD_SORTS) || 'days_desc'
    const page = isOwner ? Math.min(200, requestedPage) : 1
    const limit = isOwner
      ? Math.min(60, Math.max(6, Math.floor(Number(req.query.limit) || 24)))
      : Math.min(24, Math.max(6, Math.floor(Number(req.query.limit) || 24)))
    const offset = (page - 1) * limit

    const orderMap: Record<string, string> = {
      days_desc: 'days_active.desc.nullslast,collation_count.desc',
      variants_desc: 'collation_count.desc,days_active.desc.nullslast',
      newest: 'start_date.desc.nullslast,last_seen_at.desc',
    }

    const params: Record<string, string | number | undefined> = {
      select: '*',
      order: orderMap[sort] ?? orderMap.days_desc,
      limit,
      offset,
    }
    if (industry) params.industry = `eq.${industry}`
    if (activeOnly) params.is_active = 'eq.true'
    if (minDays > 0) params.days_active = `gte.${minDays}`
    if (cod) params.has_cod = 'eq.true'
    if (whatsapp) params.has_whatsapp = 'eq.true'
    if (freeDelivery) params.has_free_delivery = 'eq.true'
    if (hook) params.hook_type = `eq.${hook}`
    if (lang) params.language = `eq.${lang}`
    if (media) params.media_type = `eq.${media}`
    if (q) {
      params.or = `(page_name.ilike.*${q}*,ad_copy.ilike.*${q}*,headline.ilike.*${q}*)`
    }

    const { data, count } = await sbFetch<DbAd[]>('ads', {
      params,
      prefer: 'count=exact',
    })

    const items = (data ?? []).map(formatAdDto)
    const total = count ?? items.length

    return res.status(200).json({
      items,
      total,
      page,
      limit,
      has_more: isOwner ? offset + items.length < total : false,
      preview_limited: !isOwner && total > items.length,
    })
  } catch (err) {
    return sendServerError(res, 'ads', err)
  }
}
