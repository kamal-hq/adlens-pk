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
