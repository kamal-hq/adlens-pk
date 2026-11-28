/**
 * Best-effort per-IP in-memory rate limiter + DB-backed global daily Gemini budget.
 *
 * Design notes:
 * - In-memory per-IP buckets reset across Vercel serverless cold starts, so this
 *   acts as a fast best-effort burst shield (5 Gemini calls / 15 min / IP).
 * - Global daily Gemini budget (default 40 calls / UTC day) is enforced atomically
 *   in Supabase PostgreSQL via RPC `consume_daily_budget` (service_role only).
 * - If proposal 005 has not been applied to Supabase yet (RPC missing / 404),
 *   budget check degrades gracefully so deploy-code-first rollout never breaks /api/lab.
 */

import type { VercelRequest } from '@vercel/node'
import { sbFetch } from './supabase.js'

export const DEFAULT_GEMINI_DAILY_BUDGET = 40
export const PER_IP_WINDOW_MS = 15 * 60_000 // 15 minutes
export const PER_IP_MAX_CALLS = 5

const ipBuckets = new Map<string, number[]>()

export function getClientIp(req: VercelRequest): string {
  const xff = req.headers['x-forwarded-for']
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64)
  }
  if (Array.isArray(xff) && xff[0]) {
    return xff[0].split(',')[0].trim().slice(0, 64)
  }
  const realIp = req.headers['x-real-ip']
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().slice(0, 64)
  }
  return 'unknown'
}

export function checkPerIpRateLimit(
  ip: string,
  nowMs = Date.now(),
  maxCalls = PER_IP_MAX_CALLS,
  windowMs = PER_IP_WINDOW_MS,
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const cutoff = nowMs - windowMs
  const prev = (ipBuckets.get(ip) ?? []).filter((ts) => ts > cutoff)

  if (prev.length >= maxCalls) {
    const oldest = prev[0] ?? nowMs
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000))
    ipBuckets.set(ip, prev)
    return { allowed: false, retryAfterSec, remaining: 0 }
  }

  prev.push(nowMs)
  ipBuckets.set(ip, prev)

  // Bound map size to prevent memory growth under IP-spoofed traffic
  if (ipBuckets.size > 2000) {
    const firstKey = ipBuckets.keys().next().value
    if (firstKey !== undefined) ipBuckets.delete(firstKey)
  }

  return { allowed: true, retryAfterSec: 0, remaining: Math.max(0, maxCalls - prev.length) }
}

export function resetPerIpBucketsForTests(): void {
  ipBuckets.clear()
}

export function getConfiguredDailyBudget(): number {
  const raw = Number(process.env.GEMINI_DAILY_BUDGET)
  if (Number.isFinite(raw) && raw >= 1 && raw <= 500) {
    return Math.floor(raw)
  }
  return DEFAULT_GEMINI_DAILY_BUDGET
}

export interface GlobalBudgetResult {
  allowed: boolean
  enforced: boolean
  calls_used: number
  daily_limit: number
  resets_at: string | null
}

/**
 * Atomically consume 1 unit of today's global Gemini budget in Supabase.
 * Fails open gracefully ONLY when the optional 005 SQL RPC is not yet installed
 * or SUPABASE_SERVICE_ROLE_KEY is absent, so code deploys safely before SQL migration.
 */
export async function consumeGlobalGeminiBudget(
  endpoint = 'lab_brief',
): Promise<GlobalBudgetResult> {
  const limit = getConfiguredDailyBudget()
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return { allowed: true, enforced: false, calls_used: 0, daily_limit: limit, resets_at: null }
  }

  try {
    const { data } = await sbFetch<
      Array<{ allowed: boolean; calls_used: number; daily_limit: number; resets_at: string }>
    >('rpc/consume_daily_budget', {
      method: 'POST',
      useServiceRole: true,
      body: { p_endpoint: endpoint, p_daily_limit: limit },
    })

    const row = Array.isArray(data) ? data[0] : null
    if (!row) {
      return { allowed: true, enforced: false, calls_used: 0, daily_limit: limit, resets_at: null }
    }
    return {
      allowed: Boolean(row.allowed),
      enforced: true,
      calls_used: Number(row.calls_used ?? 0),
      daily_limit: Number(row.daily_limit ?? limit),
      resets_at: row.resets_at ?? null,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    console.warn('[api/lab] DB daily budget RPC unavailable (apply proposals/005_gemini_daily_budget.sql):', msg.slice(0, 140))
    return { allowed: true, enforced: false, calls_used: 0, daily_limit: limit, resets_at: null }
  }
}
