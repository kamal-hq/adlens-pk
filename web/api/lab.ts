import type { VercelRequest, VercelResponse } from '@vercel/node'
import { GoogleGenAI, Type } from '@google/genai'
import { sbFetch } from './_lib/supabase.js'
import {
  computePercentileValue,
  formatPkr,
  gradeCopyStatistical,
  HOOK_LABELS,
  INDUSTRY_LABELS,
} from './_lib/analytics.js'

interface LabAdRow {
  ad_copy: string
  days_active: number | null
  has_cod: boolean
  has_whatsapp: boolean
  price_pkr: number | null
  hook_type: string
  language: string
}

interface BriefPayload {
  title: string
  whitespace_headline: string
  whitespace_body: string
  angle_headline: string
  angle_body: string
  suggested_hooks: string[]
  offer_structure: string
}

function buildFallbackBrief(
  industry: string,
  dominantHook: string,
  codPct: number,
  waPct: number,
  medianPkr: number | null,
): BriefPayload {
  const label = INDUSTRY_LABELS[industry] ?? industry
  return {
    title: `${label} · Tactical Playbook`,
    whitespace_headline: `Lead with proof, not another generic ${dominantHook.toLowerCase()} ad.`,
    whitespace_body: `Most active ${label} advertisers in Pakistan rely heavily on '${dominantHook}'. Standing out requires tangible quality proof (fabric/spec close-ups, Open-Parcel COD, or real customer reviews) in the first 3 seconds.`,
    angle_headline: `Trust-first local positioning for Pakistani ${label} buyers.`,
    angle_body: `Combine clear PKR value framing (category median ${formatPkr(medianPkr)}) with friction-free checkout — ${codPct}% of tracked ads offer Cash on Delivery and ${waPct}% route directly to WhatsApp.`,
    suggested_hooks: [
      `Sirf sasta nahi — asli quality jo open-parcel check kar ke lein. ${label} collection ab nationwide COD ke sath!`,
      `Kya aap bhi online ${label.toLowerCase()} order kar ke nuqsan utha chuke hain? Pehle parcel kholein, phir payment karein.`,
      `Limited batch live: ${formatPkr(medianPkr)} mein free delivery all Pakistan — abhi WhatsApp par order confirm karein.`,
    ],
    offer_structure: `Anchor around ${formatPkr(medianPkr)} with Open-Parcel COD + Free Delivery threshold and a direct ${waPct >= 35 ? 'Send WhatsApp Message' : 'Shop Now'} CTA.`,
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}
    const action = String(req.query.action || body.action || 'grade')
    const industry = typeof body.industry === 'string' && INDUSTRY_LABELS[body.industry] ? body.industry : 'fashion'

    // Load live industry ads from Supabase to ground BOTH Grader and Playbook
    const { data: rows } = await sbFetch<LabAdRow[]>('ads', {
      params: {
        select: 'ad_copy,days_active,has_cod,has_whatsapp,price_pkr,hook_type,language',
        industry: `eq.${industry}`,
        limit: 1000,
      },
    })
    const ads = rows ?? []
    const total = ads.length
    const survivors = ads.filter((a) => (a.days_active ?? 0) >= 30)
    const codPct = total ? Math.round((ads.filter((a) => a.has_cod).length / total) * 100) : 0
    const waPct = total ? Math.round((ads.filter((a) => a.has_whatsapp).length / total) * 100) : 0
    const pricePct = total ? Math.round((ads.filter((a) => a.price_pkr !== null).length / total) * 100) : 0
    const sortedPrices = ads.map((a) => a.price_pkr).filter((p): p is number => p !== null && p > 0).sort((a, b) => a - b)
    const medianPkr = computePercentileValue(sortedPrices, 0.5)
    const sortedLens = ads.map((a) => (a.ad_copy || '').length).sort((a, b) => a - b)
    const medianLen = computePercentileValue(sortedLens, 0.5) ?? 180

    // ACTION 1: Statistical Ad Copy Grader (rule.md honest scoring)
    if (action === 'grade') {
      const adCopy = String(body.ad_copy || '').trim()
      if (adCopy.length < 10) {
        return res.status(400).json({ error: 'Paste at least 10 characters of ad copy to grade.' })
      }
      const priceNum = Number(String(body.price_pkr ?? '').replace(/[^0-9.]/g, '')) || null
      const result = gradeCopyStatistical(
        adCopy,
        {
          industry,
          hasCod: Boolean(body.has_cod),
          hasWhatsapp: Boolean(body.has_whatsapp),
          pricePkr: priceNum,
        },
        {
          industry,
          survivorCount: survivors.length,
          codRatePct: codPct,
          whatsappRatePct: waPct,
          priceRatePct: pricePct,
          medianCopyLength: medianLen,
        },
      )
      return res.status(200).json(result)
    }

    // ACTION 2: AI Strategy Playbook (Gemini 2.5 Flash + 6h Supabase Cache)
    if (action === 'brief') {
      const focusNote = String(body.focus_note || '').trim().slice(0, 140)
      const forceRefresh = Boolean(body.force_refresh)

      // Check 6-hour cache in ai_briefs when no custom focus note is passed
      if (!focusNote && !forceRefresh) {
        try {
          const sixHoursAgo = new Date(Date.now() - 6 * 3_600_000).toISOString()
          const { data: cached } = await sbFetch<
            Array<{ generated_at: string; ads_evaluated: number; brief_json: BriefPayload }>
          >('ai_briefs', {
            params: {
              select: 'generated_at,ads_evaluated,brief_json',
              industry: `eq.${industry}`,
              focus_note: 'is.null',
              user_id: 'is.null',
              generated_at: `gte.${sixHoursAgo}`,
              order: 'generated_at.desc',
              limit: 1,
            },
          })
          if (cached && cached.length) {
            return res.status(200).json({
              cached: true,
              generated_at: cached[0].generated_at,
              ads_evaluated: cached[0].ads_evaluated,
              evidence: { total_ads: total, cod_pct: codPct, whatsapp_pct: waPct, median_pkr: formatPkr(medianPkr) },
              brief: cached[0].brief_json,
            })
          }
        } catch {
          // Cache miss or unavailable; continue smoothly
        }
      }

      const hookCounts: Record<string, number> = {}
      for (const a of ads) hookCounts[a.hook_type] = (hookCounts[a.hook_type] ?? 0) + 1
      const topHookSlug = Object.entries(hookCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'direct_offer'
      const dominantHook = HOOK_LABELS[topHookSlug] ?? topHookSlug

      let brief: BriefPayload | null = null
      const geminiKey = (process.env.GEMINI_API_KEY || '').trim()

      if (geminiKey) {
        try {
          const ai = new GoogleGenAI({ apiKey: geminiKey })
          const sampleHooks = ads.slice(0, 6).map((a) => a.ad_copy.slice(0, 110).replace(/\n/g, ' '))
          const prompt = `You are a senior Pakistani performance marketing strategist.
Generate a sharp, specific tactical creative brief for the "${INDUSTRY_LABELS[industry]}" industry in Pakistan.
${focusNote ? `Brand/Product Focus: ${focusNote}` : ''}

Live Market Evidence from AdLens PK Supabase DB:
- Verified Clean Ads Analyzed: ${total} (${survivors.length} running 30+ days)
- Dominant Hook Type: ${dominantHook}
- Cash on Delivery Adoption: ${codPct}%
- WhatsApp Funnel Rate: ${waPct}%
- Median PKR Price: ${formatPkr(medianPkr)}
- Sample Live Competitor Copies: ${JSON.stringify(sampleHooks)}

Write authentic, natural Pakistani Roman-Urdu + English hooks (never cringe textbook translations). Keep headlines punchy and editorial.`

          const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  whitespace_headline: { type: Type.STRING },
                  whitespace_body: { type: Type.STRING },
                  angle_headline: { type: Type.STRING },
                  angle_body: { type: Type.STRING },
                  suggested_hooks: { type: Type.ARRAY, items: { type: Type.STRING } },
                  offer_structure: { type: Type.STRING },
                },
                required: [
                  'title',
                  'whitespace_headline',
                  'whitespace_body',
                  'angle_headline',
                  'angle_body',
                  'suggested_hooks',
                  'offer_structure',
                ],
              },
            },
          })
          if (response.text) {
            brief = JSON.parse(response.text) as BriefPayload
          }
        } catch {
          brief = null
        }
      }

      if (!brief) {
        brief = buildFallbackBrief(industry, dominantHook, codPct, waPct, medianPkr)
      }

      const nowIso = new Date().toISOString()
      // Persist to ai_briefs cache using service role if available
      if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        try {
          await sbFetch('ai_briefs', {
            method: 'POST',
            useServiceRole: true,
            prefer: 'return=minimal',
            body: {
              industry,
              focus_note: focusNote || null,
              generated_at: nowIso,
              ads_evaluated: total,
              brief_json: brief,
            },
          })
        } catch {
          // Non-fatal cache write error
        }
      }

      return res.status(200).json({
        cached: false,
        generated_at: nowIso,
        ads_evaluated: total,
        evidence: { total_ads: total, cod_pct: codPct, whatsapp_pct: waPct, median_pkr: formatPkr(medianPkr) },
        brief,
      })
    }

    return res.status(400).json({ error: `Unsupported action '${action}'. Use 'grade' or 'brief'.` })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error'
    return res.status(500).json({ error: message })
  }
}
