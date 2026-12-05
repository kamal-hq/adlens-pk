/**
 * Single-Owner signed HttpOnly cookie authentication & login brute-force protection.
 *
 * Security properties:
 * - Zero signup / registration paths exist. Only the site owner holding OWNER_PASSWORD
 *   can mint a session signed with SESSION_SECRET.
 * - Uses SHA-256 + crypto.timingSafeEqual for both password checks and HMAC signatures.
 * - Fails closed when OWNER_PASSWORD or SESSION_SECRET (>= 16 chars) is missing.
 */

import crypto from 'node:crypto'
import type { VercelRequest } from '@vercel/node'

export const OWNER_COOKIE_NAME = 'adlens_owner_session'
export const SESSION_TTL_SEC = 7 * 24 * 3600 // 7 days
const LOGIN_WINDOW_MS = 15 * 60_000 // 15 minutes
const LOGIN_MAX_FAILURES = 5

const loginFailures = new Map<string, number[]>()

export function isAuthConfigured(): boolean {
  const pw = (process.env.OWNER_PASSWORD || '').trim()
  const sec = (process.env.SESSION_SECRET || '').trim()
  return pw.length > 0 && sec.length >= 16
}

function getSessionSecret(): string {
  return (process.env.SESSION_SECRET || '').trim()
}

function sha256Digest(val: string): Buffer {
  return crypto.createHash('sha256').update(val, 'utf8').digest()
}

export function verifyOwnerPassword(candidate: string): boolean {
  if (!isAuthConfigured() || typeof candidate !== 'string' || !candidate) {
    return false
  }
  const expected = (process.env.OWNER_PASSWORD || '').trim()
  const a = sha256Digest(candidate)
  const b = sha256Digest(expected)
  return crypto.timingSafeEqual(a, b)
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64, 'utf8').digest('base64url')
}

export function createSessionToken(nowSec = Math.floor(Date.now() / 1000)): { token: string; exp: number } {
  const secret = getSessionSecret()
  if (!isAuthConfigured() || !secret) {
    throw new Error('Owner auth is not configured on the server.')
  }
  const exp = nowSec + SESSION_TTL_SEC
  const payload = { sub: 'owner', iat: nowSec, exp, v: 1 }
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = signPayload(payloadB64, secret)
  return { token: `${payloadB64}.${sig}`, exp }
}

export function verifySessionToken(
  token: string,
  nowSec = Math.floor(Date.now() / 1000),
): { sub: 'owner'; exp: number } | null {
  if (!isAuthConfigured() || typeof token !== 'string' || !token) {
    return null
  }
  const dotIdx = token.indexOf('.')
  if (dotIdx <= 0 || dotIdx === token.length - 1) {
    return null
  }
  const payloadB64 = token.slice(0, dotIdx)
  const sigB64 = token.slice(dotIdx + 1)
  const expectedSig = signPayload(payloadB64, getSessionSecret())

  const sigBuf = Buffer.from(sigB64, 'utf8')
  const expBuf = Buffer.from(expectedSig, 'utf8')
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: unknown
      exp?: unknown
    }
    if (parsed.sub !== 'owner' || typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp)) {
      return null
    }
    if (parsed.exp <= nowSec) {
      return null
    }
    return { sub: 'owner', exp: parsed.exp }
  } catch {
    return null
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!cookieHeader || typeof cookieHeader !== 'string') return out
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    const k = part.slice(0, eq).trim()
    const v = part.slice(eq + 1).trim()
    if (!k) continue
    try {
      out[k] = decodeURIComponent(v)
    } catch {
      out[k] = v
    }
  }
  return out
}

export function getOwnerSession(req: VercelRequest): { sub: 'owner'; exp: number } | null {
  const rawHeader = typeof req.headers?.cookie === 'string' ? req.headers.cookie : undefined
  const cookies = parseCookies(rawHeader)
  const token = cookies[OWNER_COOKIE_NAME]
  if (!token) return null
  return verifySessionToken(token)
}

export function isOwnerAuthenticated(req: VercelRequest): boolean {
  return getOwnerSession(req) !== null
}

function isSecureContext(req: VercelRequest): boolean {
  return (
    process.env.VERCEL === '1' ||
    req.headers?.['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production'
  )
}

export function buildSessionCookie(token: string, req: VercelRequest): string {
  const parts = [
    `${OWNER_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SEC}`,
  ]
  if (isSecureContext(req)) parts.push('Secure')
  return parts.join('; ')
}

export function buildClearSessionCookie(req: VercelRequest): string {
  const parts = [
    `${OWNER_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ]
  if (isSecureContext(req)) parts.push('Secure')
  return parts.join('; ')
}

export function checkLoginRateLimit(
  ip: string,
  nowMs = Date.now(),
): { allowed: boolean; retryAfterSec: number } {
  const cutoff = nowMs - LOGIN_WINDOW_MS
  const prev = (loginFailures.get(ip) ?? []).filter((ts) => ts > cutoff)
  if (prev.length >= LOGIN_MAX_FAILURES) {
    const oldest = prev[0] ?? nowMs
    const retryAfterSec = Math.max(1, Math.ceil((oldest + LOGIN_WINDOW_MS - nowMs) / 1000))
    loginFailures.set(ip, prev)
    return { allowed: false, retryAfterSec }
  }
  if (prev.length > 0) loginFailures.set(ip, prev)
  else loginFailures.delete(ip)
  return { allowed: true, retryAfterSec: 0 }
}

export function recordLoginFailure(ip: string, nowMs = Date.now()): void {
  const cutoff = nowMs - LOGIN_WINDOW_MS
  const prev = (loginFailures.get(ip) ?? []).filter((ts) => ts > cutoff)
  prev.push(nowMs)
  loginFailures.set(ip, prev)

  if (loginFailures.size > 2000) {
    const firstKey = loginFailures.keys().next().value
    if (firstKey !== undefined) loginFailures.delete(firstKey)
  }
}

export function clearLoginFailures(ip: string): void {
  loginFailures.delete(ip)
}

export function resetLoginRateLimitsForTests(): void {
  loginFailures.clear()
}

export function isSameOriginPost(req: VercelRequest): boolean {
  const origin = typeof req.headers?.origin === 'string' ? req.headers.origin.trim() : ''
  const host = typeof req.headers?.host === 'string' ? req.headers.host.trim() : ''
  if (!origin || !host) return true
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase()
  } catch {
    return false
  }
}
