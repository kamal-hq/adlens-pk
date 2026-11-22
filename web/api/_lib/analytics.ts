/**
 * Pure server-side Pakistani market analytics, PKR price bands, and statistical_v1 copy grader.
 */

export const INDUSTRY_LABELS: Record<string, string> = {
  fashion: 'Fashion',
  electronics: 'Electronics',
  beauty_health: 'Beauty & Health',
  food_beverage: 'Food & Beverage',
  real_estate: 'Real Estate',
  education: 'Education',
  home_living: 'Home & Living',
  general: 'General',
}

export const HOOK_LABELS: Record<string, string> = {
  direct_offer: 'Direct offer',
  product_showcase: 'Product showcase',
  problem_agitation: 'Problem / agitation',
  social_proof: 'Social proof',
  urgency_fomo: 'Urgency / FOMO',
  curiosity_question: 'Curiosity',
  lifestyle_brand: 'Lifestyle & brand',
  other: 'Other',
}

export const PRICE_BANDS = [
  { label: '<500', min: 0, max: 500 },
  { label: '500–1.5k', min: 500, max: 1500 },
  { label: '1.5–3k', min: 1500, max: 3000 },
  { label: '3–7k', min: 3000, max: 7000 },
  { label: '7–15k', min: 7000, max: 15000 },
  { label: '15k+', min: 15000, max: Number.POSITIVE_INFINITY },
] as const

export function formatPkr(price: number | null | undefined): string {
  if (price === null || price === undefined || Number.isNaN(price)) return 'Price in chat'
  if (price >= 1_000_000) return `Rs. ${(price / 1_000_000).toFixed(1)}M`
  return `Rs. ${Math.round(price).toLocaleString('en-PK')}`
}

export function computePercentileValue(sorted: number[], p: number): number | null {
  if (!sorted.length) return null
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))
  return sorted[idx]
}

export function computePriceBandBreakdown(prices: number[]) {
  const valid = prices.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b)
  const total = valid.length
  const bands = PRICE_BANDS.map((b) => {
    const count = valid.filter((p) => p >= b.min && p < b.max).length
    const pct = total > 0 ? Math.round((count / total) * 1000) / 10 : 0
    return { label: b.label, count, pct }
  })
  return {
    count: total,
    min: valid[0] ?? null,
    median: computePercentileValue(valid, 0.5),
    p75: computePercentileValue(valid, 0.75),
    max: valid[valid.length - 1] ?? null,
    bands,
  }
}

export function checkPricePosition(yourPrice: number, industryPrices: number[]) {
  const valid = industryPrices.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b)
  if (!valid.length) {
    return {
      percentile: 50,
      tier: 'Unbenchmarked',
      competitors_in_band: 0,
      median_pkr: null,
      recommendation: 'Not enough priced ads in this category yet — pair price clarity with COD to win early trust.',
    }
  }
  const cheaper = valid.filter((p) => p < yourPrice).length
  const percentile = Math.round((cheaper / valid.length) * 100)
  const median = computePercentileValue(valid, 0.5)
  const competitorsInBand = valid.filter((p) => p >= yourPrice * 0.8 && p <= yourPrice * 1.2).length

  let tier = 'Mid-range'
  let recommendation = `${competitorsInBand} active ads compete within ±20%. Pair Cash on Delivery with Free Delivery to stand out.`
  if (percentile >= 75) {
    tier = 'Premium'
    recommendation = `${competitorsInBand} ads sit in your ±20% band. Defend this premium with Open-Parcel COD, fabric/spec proof, and video demos.`
  } else if (percentile >= 55) {
    tier = 'Upper mid-range'
    recommendation = `${competitorsInBand} competing ads sit within ±20%. Lead with material/quality proof and COD to justify being above the ${formatPkr(median)} median.`
  } else if (percentile < 25) {
    tier = 'Budget / Value'
    recommendation = `You undercut 75%+ of the category (median ${formatPkr(median)}). Put the PKR price and bundle value in line 1 of your hook.`
  }

  return {
    percentile,
    tier,
    competitors_in_band: competitorsInBand,
    median_pkr: median,
    recommendation,
  }
}

export interface BenchmarkContext {
  industry: string
  survivorCount: number
  codRatePct: number
  whatsappRatePct: number
  priceRatePct: number
  medianCopyLength: number
}

const ROMAN_URDU_TOKENS = new Set([
  'karein', 'karo', 'hai', 'hain', 'apna', 'apni', 'aap', 'bhi', 'yeh', 'woh',
  'ke', 'ki', 'ka', 'ko', 'se', 'par', 'mein', 'fauri', 'bachat', 'asli', 'muft',
  'sasta', 'behtareen', 'rabta', 'mangwayen', 'dastiyab', 'abhi', 'sirf', 'aur', 'kya', 'pareshan',
])

export function gradeCopyStatistical(
  adCopy: string,
  opts: { industry: string; hasCod: boolean; hasWhatsapp: boolean; pricePkr?: number | null },
  bench: BenchmarkContext,
) {
  const norm = adCopy.normalize('NFKC').trim()
  const lower = norm.toLowerCase()
  const words = lower.match(/\b[a-z]+\b/g) ?? []
  const charLen = norm.length

  const hasCod = opts.hasCod || /\b(cash\s*on\s*delivery|cod|allow\s*to\s*open|open\s*parcel)\b|کیش\s*آن/i.test(norm)
  const hasPrice = Boolean(opts.pricePkr && opts.pricePkr > 0) || /(?:rs\.?|pkr)\s*\d|\d{3,6}\s*\/-/i.test(norm)
  const hasWhatsapp = opts.hasWhatsapp || /\b(whatsapp|wa\.me)\b|(?:\+92|0)3\d{2}/i.test(norm)
  const hasFreeDelivery = /\b(free\s+(?:home\s+)?delivery|free\s+shipping|muft\s+delivery)\b/i.test(norm)
  const hasUrgency = /\b(limited\s+stock|hurry|last\s+chance|ending\s+soon|fauri|jaldi|aaj\s+hi|abhi|flash\s+sale)\b/i.test(norm)
  const hasProof = /\b(authentic|original|asli|guarantee|warranty|dermatologist|verified|allow\s*to\s*open|\d+\+?\s*(?:customers|orders|reviews))\b/i.test(norm)
  const hasCta = /\b(order|shop|buy|call|whatsapp|message|book|apply|send)\b|karein|mangwayen/i.test(norm)
  const hasUrdu = /[\u0600-\u06FF]/.test(norm)
  const romanHits = words.filter((w) => ROMAN_URDU_TOKENS.has(w)).length
  const hasLocalVernacular = hasUrdu || romanHits >= 2

  let score = 36
  const recommendations: Array<{ text: string; done: boolean }> = []

  if (hasLocalVernacular) {
    score += 12
    recommendations.push({ text: 'Local Urdu / Roman-Urdu vernacular resonates with Pakistani feeds', done: true })
  } else {
    recommendations.push({ text: 'Test a Roman-Urdu opening line or local trigger ("abhi order karein", "muft delivery")', done: false })
  }

  if (hasPrice) {
    score += 12
    recommendations.push({ text: 'Clear PKR price anchor reduces drop-off & unqualified DMs', done: true })
  } else {
    recommendations.push({ text: `Add an explicit PKR price anchor (${bench.priceRatePct}% of category ads show pricing)`, done: false })
  }

  if (hasCod) {
    score += 12
    recommendations.push({ text: 'Cash on Delivery / Open Parcel trust reduces buyer hesitation', done: true })
  } else {
    recommendations.push({ text: `Mention Cash on Delivery (${bench.codRatePct}% adoption in ${INDUSTRY_LABELS[bench.industry] ?? bench.industry})`, done: false })
  }

  if (hasProof) {
    score += 10
    recommendations.push({ text: 'Trust / quality proof signal detected (warranty, open parcel, or reviews)', done: true })
  } else {
    recommendations.push({ text: 'Add a concrete proof point (fabric weight, Open Parcel COD, warranty, or review count)', done: false })
  }

  if (hasUrgency) {
    score += 8
    recommendations.push({ text: 'Scarcity / urgency cue encourages immediate conversion', done: true })
  } else {
    recommendations.push({ text: 'Add authentic urgency (limited seasonal batch or real deadline)', done: false })
  }

  if (hasCta || hasWhatsapp) {
    score += 6
    if (hasFreeDelivery) score += 4
    recommendations.push({ text: hasWhatsapp ? 'Direct WhatsApp conversion path detected' : 'Clear direct-response CTA detected', done: true })
  } else {
    recommendations.push({ text: 'End with one explicit action: "Send WhatsApp" or "Order Now"', done: false })
  }

  if (charLen < 60) {
    score -= 10
    recommendations.push({ text: `Copy is short (${charLen} chars vs ${bench.medianCopyLength} median) — expand the value & offer`, done: false })
  } else if (charLen > 900) {
    score -= 6
    recommendations.push({ text: 'Copy is long — front-load hook + price within the first 125 characters', done: false })
  }

  score = Math.max(15, Math.min(98, Math.round(score)))
  const tier = score >= 78 ? 'High-potential' : score >= 58 ? 'Strong foundation' : 'Needs sharper offer'

  return {
    score,
    tier,
    scoring_mode: 'statistical_v1' as const,
    survivor_sample: bench.survivorCount,
    signals: {
      has_cod: hasCod,
      has_price: hasPrice,
      has_whatsapp: hasWhatsapp,
      has_free_delivery: hasFreeDelivery,
      has_urgency: hasUrgency,
      has_proof: hasProof,
      local_vernacular: hasLocalVernacular,
    },
    recommendations: recommendations.sort((a, b) => Number(b.done) - Number(a.done)),
  }
}

export function getMonogram(name: string): string {
  const parts = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return 'PK'
}

export function getAccentForIndustry(industry: string): string {
  const palette: Record<string, string> = {
    fashion: '#7eaed3',
    electronics: '#f7e84f',
    beauty_health: '#a8d0ed',
    food_beverage: '#d8c865',
    real_estate: '#5f8eb3',
    education: '#8ab8d9',
    home_living: '#9dc4e4',
    general: '#82b0d8',
  }
  return palette[industry] ?? '#82b0d8'
}
