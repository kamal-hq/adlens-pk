/**
 * Strict server-side input validation, PostgREST injection prevention,
 * URL scheme sanitization, and safe error responses for Vercel API routes.
 */

import type { VercelResponse } from '@vercel/node'

export const ALLOWED_INDUSTRIES = new Set([
  'fashion',
  'electronics',
  'beauty_health',
  'food_beverage',
  'real_estate',
  'education',
  'home_living',
  'general',
])

export const ALLOWED_HOOKS = new Set([
  'direct_offer',
  'problem_agitation',
  'curiosity_question',
  'social_proof',
  'urgency_fomo',
  'product_showcase',
  'lifestyle_brand',
  'other',
])

export const ALLOWED_LANGUAGES = new Set(['english', 'roman_urdu', 'urdu', 'mixed'])

export const ALLOWED_MEDIA_TYPES = new Set(['image', 'video', 'carousel', 'dpa', 'dco', 'unknown'])

export const ALLOWED_AD_SORTS = new Set(['days_desc', 'variants_desc', 'newest'])

const SAFE_ID_RE = /^[0-9a-zA-Z_-]{1,64}$/
const DIGITS_ONLY_RE = /^\d{4,32}$/

export function validateAllowlist(raw: unknown, allowed: Set<string>): string {
  if (typeof raw !== 'string') return ''
  const v = raw.trim().toLowerCase()
  return allowed.has(v) ? v : ''
}

export function validateSafeId(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  const v = raw.trim()
  return SAFE_ID_RE.test(v) ? v : ''
}

export function isNumericMetaId(raw: string): boolean {
  return DIGITS_ONLY_RE.test(raw)
}

/**
 * Strip PostgREST filter/operator metacharacters so user search input can never
 * break out of ilike.*...* or inject additional .or() clauses.
 */
export function sanitizeSearchQuery(raw: unknown, maxLen = 80): string {
  if (typeof raw !== 'string') return ''
  return raw
    .normalize('NFKC')
    .replace(/[(),.*%\\"'`;:<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

export function sanitizePromptFragment(raw: unknown, maxLen = 140): string {
  if (typeof raw !== 'string') return ''
  return raw
    .normalize('NFKC')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
}

export function sanitizeHttpUrl(raw: string | null | undefined, httpsOnly = false): string | null {
  if (!raw || typeof raw !== 'string') return null
  try {
    const u = new URL(raw.trim())
    if (httpsOnly) {
      return u.protocol === 'https:' ? u.toString() : null
    }
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null
  } catch {
    return null
  }
}

export function parseJsonBody(rawBody: unknown): Record<string, unknown> | null {
  if (rawBody === null || rawBody === undefined) return {}
  if (typeof rawBody === 'string') {
    if (rawBody.length > 32_768) return null
    try {
      const parsed = JSON.parse(rawBody)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null
    } catch {
      return null
    }
  }
  if (typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    return rawBody as Record<string, unknown>
  }
  return null
}

/**
 * Log internal diagnostic server-side and return a generic error payload
 * without leaking PostgREST hints, SQL errors, or stack traces.
 */
export function sendServerError(res: VercelResponse, route: string, err: unknown) {
  const detail = err instanceof Error ? err.message : 'Unknown error'
  console.error(`[api/${route}]`, detail.slice(0, 300))
  return res.status(500).json({
    error: 'Unable to process this request right now. Please try again shortly.',
  })
}

const PK_MOBILE_EXACT_RE = /^(?:\+92|0092|92|0)[\s.\-]?(3\d{2})[\s.\-]?(\d{3})[\s.\-]?(\d{4})$/
const PK_MOBILE_INLINE_RE = /(?:\+92|0092|\b92|\b0)[\s.\-]?(3\d{2})[\s.\-]?(\d{3})[\s.\-]?(\d{4})\b/g
const PK_LANDLINE_INLINE_RE = /(?:\+92|0092|\b0)[\s.\-]?(21|42|51|41|61|91|71|81)[\s.\-]?(\d{3,4})[\s.\-]?(\d{4})\b/g
const WA_LINK_INLINE_RE = /((?:wa\.me\/|whatsapp\.com\/send\?[^#\s]*?phone=))(\+?\d{7,15})/gi

function maskRawDigits(digits: string): string {
  if (digits.length < 7) return '****'
  const prefixLen = Math.min(5, digits.length - 3)
  return `${digits.slice(0, prefixLen)}****${digits.slice(-3)}`
}

/**
 * Mask a standalone Pakistani mobile/WhatsApp or phone number for public display
 * (e.g. "+92 300 4128901" or "0300-4128901" -> "+92 300 ****901").
 * Full raw values stay strictly in Supabase Postgres.
 */
export function maskPhoneNumber(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null
  const s = raw.normalize('NFKC').trim()
  if (!s) return null
  if (s.includes('****')) return s

  const m = s.match(PK_MOBILE_EXACT_RE)
  if (m) {
    return `+92 ${m[1]} ****${m[3].slice(-3)}`
  }

  const digits = s.replace(/\D/g, '')
  if (digits.length >= 10) {
    return `${s.startsWith('+') ? '+' : ''}${digits.slice(0, 2)} ${digits.slice(2, 5)} ****${digits.slice(-3)}`
  }
  if (digits.length >= 7) {
    return `${digits.slice(0, 3)}****${digits.slice(-3)}`
  }
  if (digits.length >= 4) {
    return `****${digits.slice(-2)}`
  }
  return '****'
}

/**
 * Mask inline Pakistani mobile numbers, area-coded landlines, and wa.me phone links
 * inside public ad copy/headlines while leaving PKR prices and years untouched.
 */
export function maskPhoneNumbersInText(text: string | null | undefined): string {
  if (!text || typeof text !== 'string') return ''
  let out = text.normalize('NFKC')

  // Mask wa.me / whatsapp.com URLs first so inline mobile regex doesn't insert spaces inside URLs.
  out = out.replace(
    WA_LINK_INLINE_RE,
    (_full, prefix: string, num: string) => `${prefix}${maskRawDigits(num)}`,
  )
  out = out.replace(
    PK_MOBILE_INLINE_RE,
    (_full, op: string, _mid: string, last4: string) => `+92 ${op} ****${last4.slice(-3)}`,
  )
  out = out.replace(
    PK_LANDLINE_INLINE_RE,
    (_full, area: string, _mid: string, last4: string) => `+92 ${area} ****${last4.slice(-3)}`,
  )
  return out
}

/**
 * Mask any WhatsApp phone digits inside wa.me or api.whatsapp.com landing URLs.
 */
export function maskPhoneInUrl(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase()
    if (host === 'wa.me' || host.endsWith('.wa.me')) {
      u.pathname = u.pathname.replace(/\+?(\d{7,15})/, (_m, d: string) => maskRawDigits(d))
    }
    const phoneParam = u.searchParams.get('phone')
    if (phoneParam) {
      const digits = phoneParam.replace(/\D/g, '')
      if (digits.length >= 7) {
        u.searchParams.set('phone', maskRawDigits(digits))
      }
    }
    if (host.endsWith('whatsapp.com') && u.searchParams.has('text')) {
      const textParam = u.searchParams.get('text')
      if (textParam) {
        u.searchParams.set('text', maskPhoneNumbersInText(textParam))
      }
    }
    return u.toString()
  } catch {
    return null
  }
}
