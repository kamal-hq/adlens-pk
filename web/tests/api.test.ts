/**
 * Offline mocked API & security regression test suite for AdLens PK v2.
 *
 * Guarantees:
 * - ZERO calls to live Google Gemini API
 * - ZERO reads or writes against real Supabase database (globalThis.fetch mocked)
 * - Covers all 6 API views, anon-key least privilege, missing env clean errors,
 *   PostgREST filter injection defense, /api/lab cache/budget/rate-limit behavior,
 *   and URL/error sanitization.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import type { VercelRequest, VercelResponse } from '@vercel/node'

import pulseHandler from '../api/pulse.js'
import adsHandler from '../api/ads.js'
import patternsHandler from '../api/patterns.js'
import brandsHandler from '../api/brands.js'
import labHandler from '../api/lab.js'
import pipelineHandler from '../api/pipeline.js'
import authHandler from '../api/auth.js'
import { createSessionToken, resetLoginRateLimitsForTests } from '../api/_lib/auth.js'
import { consumeGlobalGeminiBudget, resetPerIpBucketsForTests } from '../api/_lib/rateLimit.js'
import { maskPhoneInUrl, maskPhoneNumber, maskPhoneNumbersInText } from '../api/_lib/validation.js'

interface MockCall {
  url: string
  method: string
  headers: Record<string, string>
  body?: string
}

function makeReq(opts: {
  method?: string
  query?: Record<string, string | string[]>
  body?: unknown
  headers?: Record<string, string>
}): VercelRequest {
  return {
    method: opts.method ?? 'GET',
    query: opts.query ?? {},
    body: opts.body,
    headers: opts.headers ?? { 'x-forwarded-for': '203.0.113.10' },
  } as unknown as VercelRequest
}

function makeRes() {
  const headers: Record<string, string> = {}
  let statusCode = 200
  let jsonPayload: unknown = null

  const res = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = String(v)
      return res
    },
    status(code: number) {
      statusCode = code
      return res
    },
    json(payload: unknown) {
      jsonPayload = payload
      return res
    },
  } as unknown as VercelResponse

  return {
    res,
    get statusCode() {
      return statusCode
    },
    get body() {
      return jsonPayload as Record<string, unknown>
    },
    headers,
  }
}

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', ...extraHeaders },
  })
}

const SAMPLE_AD = {
  ad_archive_id: '1718441079275663',
  page_id: '486981367841666',
  page_name: 'Fashion Drop PK',
  industry: 'fashion',
  ad_copy: 'Upto 40% Off Lawn Suit Rs. 2,499 with Cash on Delivery all Pakistan.',
  headline: '40% Off Lawn',
  media_type: 'video',
  media_thumb_url: 'https://scontent.fbcdn.net/v/thumb.jpg',
  link_url: 'https://fashiondrop.pk/sale',
  primary_cta: 'Send WhatsApp Message',
  publisher_platforms: ['facebook', 'instagram'],
  is_active: true,
  start_date: '2026-10-01T00:00:00Z',
  days_active: 48,
  collation_count: 6,
  price_pkr: 2499,
  discount_pct: 40,
  has_cod: true,
  has_open_parcel: true,
  has_free_delivery: true,
  has_whatsapp: true,
  whatsapp_number: '+92 300 4128901',
  language: 'english',
  hook_type: 'direct_offer',
  season_tag: 'blessed_friday_1111',
  first_seen_at: '2026-11-22T00:00:00Z',
  last_seen_at: '2026-11-28T00:00:00Z',
}

function withMockEnvAndFetch(
  envOverrides: Record<string, string | undefined>,
  responder: (call: MockCall) => Response | Promise<Response>,
  fn: (calls: MockCall[]) => Promise<void>,
) {
  return async () => {
    const prevEnv: Record<string, string | undefined> = {}
    const keys = [
      'SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'GEMINI_API_KEY',
      'GEMINI_DAILY_BUDGET',
      'BUDGET_ENFORCED',
      'OWNER_PASSWORD',
      'SESSION_SECRET',
    ]
    for (const k of keys) prevEnv[k] = process.env[k]

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://mock.supabase.co'
    delete process.env.SUPABASE_URL
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_test_key'
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc_test_key'
    process.env.GEMINI_API_KEY = ''
    delete process.env.GEMINI_DAILY_BUDGET
    delete process.env.BUDGET_ENFORCED
    process.env.OWNER_PASSWORD = 'test-owner-password-2026'
    process.env.SESSION_SECRET = '0123456789abcdef0123456789abcdef'

    for (const [k, v] of Object.entries(envOverrides)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }

    const calls: MockCall[] = []
    const origFetch = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString()
      const headers: Record<string, string> = {}
      if (init?.headers) {
        const entries = init.headers instanceof Headers
          ? Array.from(init.headers.entries())
          : Object.entries(init.headers as Record<string, string>)
        for (const [hk, hv] of entries) headers[hk.toLowerCase()] = String(hv)
      }
      const call: MockCall = {
        url,
        method: init?.method ?? 'GET',
        headers,
        body: typeof init?.body === 'string' ? init.body : undefined,
      }
      calls.push(call)
      return responder(call)
    }) as typeof fetch

    resetPerIpBucketsForTests()
    resetLoginRateLimitsForTests()
    try {
      await fn(calls)
    } finally {
      globalThis.fetch = origFetch
      for (const k of keys) {
        if (prevEnv[k] === undefined) delete process.env[k]
        else process.env[k] = prevEnv[k]
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 1. View 1 — Market Pulse (/api/pulse) + anon-key least privilege
// ---------------------------------------------------------------------------
test('View 1 (Pulse): uses anon key only and aggregates KPIs cleanly', withMockEnvAndFetch(
  {},
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    if (call.url.includes('/rest/v1/v_daily_volume')) {
      return jsonResponse([{ snapshot_date: '2026-11-27', tracked_ads: 1, active_ads: 1 }])
    }
    if (call.url.includes('/rest/v1/scrape_runs')) {
      return jsonResponse([{ started_at: '2026-11-28T01:00:00Z', finished_at: '2026-11-28T01:02:00Z', status: 'success', accepted_count: 50 }])
    }
    return jsonResponse([])
  },
  async (calls) => {
    const out = makeRes()
    await pulseHandler(makeReq({ query: { industry: 'fashion', days: '30' } }), out.res)
    assert.equal(out.statusCode, 200)
    assert.equal((out.body.kpis as Record<string, number>).active_ads, 1)
    assert.equal((out.body.kpis as Record<string, number>).cod_rate_pct, 100)
    assert.equal(calls.length, 3)
    for (const c of calls) {
      assert.equal(c.headers.apikey, 'anon_test_key', 'Read route must use anon key, not service_role')
    }
  },
))

// ---------------------------------------------------------------------------
// 2. View 2 — Ad Explorer + Detail Drawer (/api/ads) + injection & URL safety
// ---------------------------------------------------------------------------
test('View 2 (Explorer): sanitizes PostgREST filter injection and unsafe URLs', withMockEnvAndFetch(
  {},
  () => jsonResponse([
    {
      ...SAMPLE_AD,
      media_thumb_url: 'javascript:alert(1)',
      link_url: 'javascript:void(0)',
    },
  ], 200, { 'content-range': '0-0/1' }),
  async (calls) => {
    const out = makeRes()
    await adsHandler(
      makeReq({
        query: {
          q: 'lawn*,is_active.eq.false)',
          industry: 'fashion.eq.true', // invalid allowlist -> ignored
          cod: 'true',
        },
      }),
      out.res,
    )
    assert.equal(out.statusCode, 200)
    assert.equal(calls.length, 1)
    const sentUrl = decodeURIComponent(calls[0].url)
    assert.ok(!sentUrl.includes('industry=eq.fashion.eq.true'), 'Invalid industry must be dropped')
    assert.ok(!sentUrl.includes('is_active.eq.false'), 'PostgREST .or() breakout characters must be stripped')

    const items = out.body.items as Array<Record<string, unknown>>
    assert.equal(items[0].media_thumb_url, null, 'javascript: thumbnail must be stripped')
    assert.equal(items[0].link_url, null, 'javascript: link_url must be stripped')
  },
))

test('View 2 (Explorer Detail Drawer): rejects invalid ID and loads snapshots for valid ID', withMockEnvAndFetch(
  {},
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    return jsonResponse([{ snapshot_date: '2026-11-27', is_active: true, days_active: 48, collation_count: 6 }])
  },
  async () => {
    const bad = makeRes()
    await adsHandler(makeReq({ query: { id: '123;DROP TABLE ads' } }), bad.res)
    assert.equal(bad.statusCode, 400)

    const good = makeRes()
    await adsHandler(makeReq({ query: { id: SAMPLE_AD.ad_archive_id } }), good.res)
    assert.equal(good.statusCode, 200)
    assert.equal((good.body.snapshots as unknown[]).length, 1)
  },
))

// ---------------------------------------------------------------------------
// 3. View 3 — Winning Patterns + Price Position Checker (/api/patterns)
// ---------------------------------------------------------------------------
test('View 3 (Patterns & Price Checker): GET patterns and POST price check both work under anon key', withMockEnvAndFetch(
  {},
  () => jsonResponse([
    { days_active: 45, has_cod: true, has_whatsapp: true, has_free_delivery: true, hook_type: 'direct_offer', media_type: 'video', price_pkr: 2000 },
    { days_active: 20, has_cod: false, has_whatsapp: false, has_free_delivery: false, hook_type: 'product_showcase', media_type: 'image', price_pkr: 4000 },
  ]),
  async (calls) => {
    const getOut = makeRes()
    await patternsHandler(makeReq({ method: 'GET', query: { industry: 'fashion' } }), getOut.res)
    assert.equal(getOut.statusCode, 200)
    assert.equal(getOut.body.survivor_count, 1)

    const postOut = makeRes()
    await patternsHandler(makeReq({ method: 'POST', body: { industry: 'fashion', price_pkr: 3000 } }), postOut.res)
    assert.equal(postOut.statusCode, 200)
    assert.equal(postOut.body.percentile, 50)

    const badPrice = makeRes()
    await patternsHandler(makeReq({ method: 'POST', body: { industry: 'fashion', price_pkr: -50 } }), badPrice.res)
    assert.equal(badPrice.statusCode, 400)

    for (const c of calls) assert.equal(c.headers.apikey, 'anon_test_key')
  },
))

// ---------------------------------------------------------------------------
// 4. View 4 — Brands Directory + Detail Drawer (/api/brands)
// ---------------------------------------------------------------------------
test('View 4 (Brands + Drawer): lists v_brand_intelligence and validates page_id', withMockEnvAndFetch(
  {},
  (call) => {
    if (call.url.includes('v_brand_intelligence')) {
      return jsonResponse([{
        page_id: SAMPLE_AD.page_id,
        page_name: SAMPLE_AD.page_name,
        page_url: 'https://facebook.com/fashiondrop',
        primary_industry: 'fashion',
        page_like_count: 2806,
        active_ads_count: 6,
        total_ads_seen: 8,
        max_variants: 6,
        first_seen_at: '2026-11-22T00:00:00Z',
        last_seen_at: '2026-11-28T00:00:00Z',
        avg_days_active: 48,
        cod_pct: 100,
        whatsapp_pct: 100,
        median_pkr: 2499,
      }])
    }
    return jsonResponse([SAMPLE_AD])
  },
  async () => {
    const listOut = makeRes()
    await brandsHandler(makeReq({ query: { q: 'Fashion' } }), listOut.res)
    assert.equal(listOut.statusCode, 200)
    assert.equal((listOut.body.items as unknown[]).length, 1)

    const badId = makeRes()
    await brandsHandler(makeReq({ query: { page_id: '../etc/passwd' } }), badId.res)
    assert.equal(badId.statusCode, 400)

    const detailOut = makeRes()
    await brandsHandler(makeReq({ query: { page_id: SAMPLE_AD.page_id } }), detailOut.res)
    assert.equal(detailOut.statusCode, 200)
    assert.equal((detailOut.body.brand as Record<string, unknown>).ads, 6)
  },
))

// ---------------------------------------------------------------------------
// 5. View 5 — Ad Copy Lab (/api/lab): Grader, non-persisted focus_note,
//    DB daily budget cap, and per-IP burst limit (ZERO live Gemini calls)
// ---------------------------------------------------------------------------
test('View 5 (Lab Grader): scores copy statistically offline without Gemini or DB writes', withMockEnvAndFetch(
  {},
  () => jsonResponse([SAMPLE_AD]),
  async (calls) => {
    const out = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'grade' },
        body: {
          industry: 'fashion',
          ad_copy: 'Winter khaddar suit Rs. 2,999 with Cash on Delivery aur free delivery — abhi order karein!',
          price_pkr: '2999',
          has_cod: true,
          has_whatsapp: true,
        },
      }),
      out.res,
    )
    assert.equal(out.statusCode, 200)
    assert.equal(out.body.scoring_mode, 'statistical_v1')
    assert.ok(Number(out.body.score) >= 70)
    assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
  },
))

test('View 5 (Lab Brief): custom focus_note returns brief without persisting to public.ai_briefs', withMockEnvAndFetch(
  { GEMINI_API_KEY: '' }, // deterministic fallback; zero Gemini network calls
  () => jsonResponse([SAMPLE_AD]),
  async (calls) => {
    const out = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        headers: { 'x-forwarded-for': '203.0.113.10', cookie: `adlens_owner_session=${createSessionToken().token}` },
        body: { industry: 'fashion', focus_note: 'My confidential winter shawl Rs 3499' },
      }),
      out.res,
    )
    assert.equal(out.statusCode, 200)
    assert.equal(out.body.cached, false)
    assert.ok((out.body.brief as Record<string, unknown>).whitespace_headline)
    const writes = calls.filter((c) => c.method === 'POST' && c.url.includes('/rest/v1/ai_briefs'))
    assert.equal(writes.length, 0, 'Custom focus_note must NEVER be persisted to public.ai_briefs')
  },
))

test('View 5 (Lab Brief): returns friendly HTTP 429 when DB daily Gemini budget is exhausted', withMockEnvAndFetch(
  { GEMINI_API_KEY: 'fake_key_never_called', GEMINI_DAILY_BUDGET: '40' },
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    if (call.url.includes('/rest/v1/ai_briefs')) return jsonResponse([])
    if (call.url.includes('/rest/v1/rpc/consume_daily_budget')) {
      assert.equal(call.headers.apikey, 'svc_test_key', 'Budget RPC must use service_role')
      return jsonResponse([{
        allowed: false,
        calls_used: 40,
        daily_limit: 40,
        resets_at: '2026-11-29T00:00:00Z',
      }])
    }
    throw new Error(`Unexpected external fetch (Gemini must NOT be called!): ${call.url}`)
  },
  async () => {
    const out = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        headers: { 'x-forwarded-for': '203.0.113.10', cookie: `adlens_owner_session=${createSessionToken().token}` },
        body: { industry: 'fashion', focus_note: 'winter lawn' },
      }),
      out.res,
    )
    assert.equal(out.statusCode, 429)
    assert.equal(out.body.budget_exceeded, true)
    assert.match(String(out.body.error), /40\/40/)
    assert.match(String(out.body.error), /00:00 UTC \(05:00 Pakistan time\)/)
  },
))

test('View 5 (Lab Brief): per-IP limiter blocks 6th burst request with 429 + Retry-After', withMockEnvAndFetch(
  { GEMINI_API_KEY: 'fake_key_never_called' },
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    if (call.url.includes('/rest/v1/rpc/consume_daily_budget')) {
      return jsonResponse([{ allowed: false, calls_used: 40, daily_limit: 40, resets_at: '2026-11-29T00:00:00Z' }])
    }
    return jsonResponse([])
  },
  async () => {
    const ownerCookie = `adlens_owner_session=${createSessionToken().token}`
    // First 5 requests consume per-IP tokens (blocked by mocked DB budget before Gemini)
    for (let i = 0; i < 5; i++) {
      const r = makeRes()
      await labHandler(
        makeReq({
          method: 'POST',
          query: { action: 'brief' },
          headers: { 'x-forwarded-for': '203.0.113.10', cookie: ownerCookie },
          body: { industry: 'fashion', focus_note: `test ${i}` },
        }),
        r.res,
      )
      assert.equal(r.statusCode, 429)
      assert.equal(r.body.budget_exceeded, true)
    }
    // 6th request from same IP hits per-IP rate limiter BEFORE even calling DB RPC
    const sixth = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        headers: { 'x-forwarded-for': '203.0.113.10', cookie: ownerCookie },
        body: { industry: 'fashion', focus_note: 'test 6' },
      }),
      sixth.res,
    )
    assert.equal(sixth.statusCode, 429)
    assert.equal(sixth.body.rate_limited, true)
    assert.ok(Number(sixth.headers['retry-after']) > 0)
  },
))

// ---------------------------------------------------------------------------
// 6. View 6 — Pipeline Health (/api/pipeline) excludes error_summary
// ---------------------------------------------------------------------------
test('View 6 (Pipeline): never selects error_summary from scrape_runs', withMockEnvAndFetch(
  {},
  (call) => {
    if (call.url.includes('/rest/v1/scrape_runs')) {
      return jsonResponse([{
        id: 1,
        started_at: '2026-11-28T01:00:00Z',
        finished_at: '2026-11-28T01:02:00Z',
        status: 'success',
        industries_targeted: ['fashion'],
        raw_intercepted: 50,
        accepted_count: 40,
        inserted_new: 15,
        updated_existing: 25,
        rejected_count: 10,
        rejection_breakdown: { duplicate_content_hash: 8, low_pk_relevance: 2 },
      }])
    }
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([{ ad_archive_id: '1' }], 200, { 'content-range': '0-0/505' })
    return jsonResponse([{ snapshot_date: '2026-11-28', tracked_ads: 505, active_ads: 505 }])
  },
  async (calls) => {
    const out = makeRes()
    await pipelineHandler(makeReq({}), out.res)
    assert.equal(out.statusCode, 200)
    assert.equal(out.body.total_clean_ads, 505)
    const runsCall = calls.find((c) => c.url.includes('/rest/v1/scrape_runs'))!
    assert.ok(!runsCall.url.includes('error_summary'), 'scrape_runs query must not select error_summary')
    assert.ok(!runsCall.url.includes('select=*'), 'scrape_runs query must not use select=*')
  },
))

// ---------------------------------------------------------------------------
// 7. Missing ANON key returns clean 500 error (never escalates to service_role)
// ---------------------------------------------------------------------------
test('View 5 (Lab Brief): 30-min cooldown returns cached brief even on force_refresh=true', withMockEnvAndFetch(
  { GEMINI_API_KEY: 'fake_key_never_called' },
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    if (call.url.includes('/rest/v1/ai_briefs')) {
      return jsonResponse([{
        generated_at: new Date().toISOString(),
        ads_evaluated: 76,
        brief_json: {
          title: 'Fashion · Cached Brief',
          whitespace_headline: 'Lead with proof',
          whitespace_body: 'Proof beats generic discounts.',
          angle_headline: 'Trust-first',
          angle_body: 'Pair COD with video.',
          suggested_hooks: ['Hook 1'],
          offer_structure: 'Rs. 2,499 + COD',
        },
      }])
    }
    throw new Error(`Must not call budget RPC or Gemini on cache hit: ${call.url}`)
  },
  async () => {
    const out = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        headers: { 'x-forwarded-for': '203.0.113.10', cookie: `adlens_owner_session=${createSessionToken().token}` },
        body: { industry: 'fashion', force_refresh: true },
      }),
      out.res,
    )
    assert.equal(out.statusCode, 200)
    assert.equal(out.body.cached, true)
  },
))

test('View 5 (Lab Brief): works cleanly when service_role is absent and nothing is persisted', withMockEnvAndFetch(
  { SUPABASE_SERVICE_ROLE_KEY: undefined, GEMINI_API_KEY: '' },
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    if (call.url.includes('/rest/v1/ai_briefs')) return jsonResponse([])
    return jsonResponse([])
  },
  async (calls) => {
    const out = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        body: { industry: 'fashion' },
      }),
      out.res,
    )
    assert.equal(out.statusCode, 200)
    assert.equal(out.body.cached, false)
    assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
  },
))

test('Security (SEC-06 & SEC-09): missing ANON key never falls back to service_role and returns clean generic 500', withMockEnvAndFetch(
  { NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined, SUPABASE_SERVICE_ROLE_KEY: 'svc_must_not_be_used' },
  () => {
    throw new Error('fetch should not be called when anon key is missing!')
  },
  async (calls) => {
    const out = makeRes()
    await pulseHandler(makeReq({}), out.res)
    assert.equal(out.statusCode, 500)
    assert.equal(calls.length, 0, 'Must NOT fall back to SUPABASE_SERVICE_ROLE_KEY')
    const errMsg = String(out.body.error || '')
    assert.ok(!errMsg.includes('SUPABASE'), 'Error response must not leak env var names')
    assert.ok(!errMsg.includes('svc_must_not_be_used'), 'Error response must not leak key values')
  },
))

// ---------------------------------------------------------------------------
// 8. Public Phone / WhatsApp Masking (Unit + API List/Detail/Brand Drawers)
// ---------------------------------------------------------------------------
test('Privacy: maskPhoneNumber, maskPhoneNumbersInText, and maskPhoneInUrl mask PK numbers while keeping PKR prices', () => {
  assert.equal(maskPhoneNumber('+92 300 4128901'), '+92 300 ****901')
  assert.equal(maskPhoneNumber('0300-4128901'), '+92 300 ****901')
  assert.equal(maskPhoneNumber('03214128901'), '+92 321 ****901')
  assert.equal(maskPhoneNumber('0092 345 1234567'), '+92 345 ****567')
  assert.equal(maskPhoneNumber('𝟎𝟑𝟎𝟎 𝟒𝟏𝟐𝟖𝟗𝟎𝟏'), '+92 300 ****901')
  assert.equal(maskPhoneNumber('+92 300 ****901'), '+92 300 ****901')
  assert.equal(maskPhoneNumber(null), null)

  const sampleText = 'Winter Suit Rs. 2,999/- & Free Delivery in 2026! Call 0300-4128901 or +92 321 7654321 or landline 042-35761234 or https://wa.me/923004128901'
  const maskedText = maskPhoneNumbersInText(sampleText)
  assert.ok(maskedText.includes('Rs. 2,999/-'), 'PKR price must not be altered')
  assert.ok(maskedText.includes('2026'), 'Year must not be altered')
  assert.ok(maskedText.includes('+92 300 ****901'))
  assert.ok(maskedText.includes('+92 321 ****321'))
  assert.ok(maskedText.includes('+92 42 ****234'))
  assert.ok(maskedText.includes('wa.me/92300****901'))
  assert.ok(!maskedText.includes('4128901'))
  assert.ok(!maskedText.includes('7654321'))
  assert.ok(!maskedText.includes('35761234'))

  assert.equal(maskPhoneInUrl('https://wa.me/923004128901'), 'https://wa.me/92300****901')
  const apiWa = maskPhoneInUrl('https://api.whatsapp.com/send?phone=923004128901&text=Call+03217654321')
  assert.ok(apiWa && !apiWa.includes('923004128901') && !apiWa.includes('03217654321'))
  assert.equal(maskPhoneInUrl('https://fashiondrop.pk/sale'), 'https://fashiondrop.pk/sale')
})

test('View 2 (Explorer + Detail Drawer): masks WhatsApp numbers across API list & detail JSON', withMockEnvAndFetch(
  {},
  (call) => {
    const rawAd = {
      ...SAMPLE_AD,
      ad_copy: 'Order Rs. 2,499 COD. WhatsApp 0300-4128901 or 𝟎𝟑𝟐𝟏-𝟕𝟔𝟓𝟒𝟑𝟐𝟏 now!',
      headline: 'Call +92 345 9876543 today',
      link_url: 'https://wa.me/923004128901',
      whatsapp_number: '+92 300 4128901',
    }
    if (call.url.includes('/rest/v1/ad_snapshots')) {
      return jsonResponse([{ snapshot_date: '2026-11-27', is_active: true, days_active: 48, collation_count: 6 }])
    }
    return jsonResponse([rawAd], 200, { 'content-range': '0-0/1' })
  },
  async () => {
    const listOut = makeRes()
    await adsHandler(makeReq({ query: {} }), listOut.res)
    assert.equal(listOut.statusCode, 200)
    const item = (listOut.body.items as Array<Record<string, unknown>>)[0]
    assert.equal(item.whatsapp_number, '+92 300 ****901')
    assert.equal(item.link_url, 'https://wa.me/92300****901')
    assert.ok(String(item.copy).includes('Rs. 2,499'))
    const serializedList = JSON.stringify(listOut.body)
    assert.ok(!serializedList.includes('4128901'))
    assert.ok(!serializedList.includes('7654321'))
    assert.ok(!serializedList.includes('9876543'))

    const detailOut = makeRes()
    await adsHandler(makeReq({ query: { id: SAMPLE_AD.ad_archive_id } }), detailOut.res)
    assert.equal(detailOut.statusCode, 200)
    const adObj = detailOut.body.ad as Record<string, unknown>
    assert.equal(adObj.whatsapp_number, '+92 300 ****901')
    const serializedDetail = JSON.stringify(detailOut.body)
    assert.ok(!serializedDetail.includes('4128901'))
    assert.ok(!serializedDetail.includes('7654321'))
    assert.ok(!serializedDetail.includes('9876543'))
  },
))

test('View 4 (Brands + Drawer): masks inline phone numbers in Brand Detail Drawer ad copies and URLs', withMockEnvAndFetch(
  {},
  (call) => {
    if (call.url.includes('v_brand_intelligence')) {
      return jsonResponse([{
        page_id: SAMPLE_AD.page_id,
        page_name: SAMPLE_AD.page_name,
        page_url: 'https://wa.me/923004128901',
        primary_industry: 'fashion',
        page_like_count: 2806,
        active_ads_count: 6,
        total_ads_seen: 8,
        max_variants: 6,
        first_seen_at: '2026-11-22T00:00:00Z',
        last_seen_at: '2026-11-28T00:00:00Z',
        avg_days_active: 48,
        cod_pct: 100,
        whatsapp_pct: 100,
        median_pkr: 2499,
      }])
    }
    return jsonResponse([{
      ...SAMPLE_AD,
      ad_copy: 'DM on WhatsApp 0300 4128901 for Rs. 2,499',
      headline: 'Reach us at +92 321 7654321',
    }])
  },
  async () => {
    const out = makeRes()
    await brandsHandler(makeReq({ query: { page_id: SAMPLE_AD.page_id } }), out.res)
    assert.equal(out.statusCode, 200)
    const serialized = JSON.stringify(out.body)
    assert.ok(!serialized.includes('4128901'))
    assert.ok(!serialized.includes('7654321'))
    assert.ok(serialized.includes('+92 300 ****901'))
    assert.ok(serialized.includes('+92 321 ****321'))
  },
))

// ---------------------------------------------------------------------------
// 9. BUDGET_ENFORCED Fail-Open (Deploy-Before-SQL) vs Fail-Closed (Post-005)
// ---------------------------------------------------------------------------
test('View 5 (Lab Brief): fails open when BUDGET_ENFORCED is unset (deploy-before-SQL mode)', withMockEnvAndFetch(
  { BUDGET_ENFORCED: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined },
  (call) => {
    if (call.url.includes('/rest/v1/rpc/consume_daily_budget')) {
      return jsonResponse({ message: 'Could not find the function public.consume_daily_budget' }, 404)
    }
    return jsonResponse([])
  },
  async () => {
    // 1. Missing SUPABASE_SERVICE_ROLE_KEY -> fails open cleanly
    const noKeyRes = await consumeGlobalGeminiBudget('lab_brief')
    assert.equal(noKeyRes.allowed, true)
    assert.equal(noKeyRes.enforced, false)
    assert.equal(noKeyRes.unavailable, true)

    // 2. Service role present, but 005 SQL not yet applied (RPC 404) -> fails open cleanly
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc_test_key'
    const rpc404Res = await consumeGlobalGeminiBudget('lab_brief')
    assert.equal(rpc404Res.allowed, true)
    assert.equal(rpc404Res.enforced, false)
    assert.equal(rpc404Res.unavailable, true)
  },
))

test('View 5 (Lab Brief): denies live Gemini calls with 503 under BUDGET_ENFORCED=1 while still serving cached briefs', withMockEnvAndFetch(
  {
    BUDGET_ENFORCED: '1',
    GEMINI_API_KEY: 'fake_key_never_called',
    SUPABASE_SERVICE_ROLE_KEY: undefined,
  },
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    if (call.url.includes('/rest/v1/ai_briefs')) {
      return jsonResponse([{
        generated_at: new Date().toISOString(),
        ads_evaluated: 76,
        brief_json: {
          title: 'Fashion · Cached Brief',
          whitespace_headline: 'Lead with proof',
          whitespace_body: 'Proof beats generic discounts.',
          angle_headline: 'Trust-first',
          angle_body: 'Pair COD with video.',
          suggested_hooks: ['Hook 1'],
          offer_structure: 'Rs. 2,499 + COD',
        },
      }])
    }
    if (call.url.includes('/rest/v1/rpc/consume_daily_budget')) {
      return jsonResponse({ message: 'upstream database error' }, 500)
    }
    throw new Error(`Unexpected external fetch (Gemini must NOT be called!): ${call.url}`)
  },
  async () => {
    const ownerCookie = `adlens_owner_session=${createSessionToken().token}`
    // 1. Missing SUPABASE_SERVICE_ROLE_KEY -> live Gemini call DENIED with 503
    const noKeyOut = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        headers: { 'x-forwarded-for': '203.0.113.10', cookie: ownerCookie },
        body: { industry: 'fashion', focus_note: 'custom lawn suit' },
      }),
      noKeyOut.res,
    )
    assert.equal(noKeyOut.statusCode, 503)
    assert.equal(noKeyOut.body.budget_unavailable, true)
    const msg1 = String(noKeyOut.body.error || '')
    assert.match(msg1, /Cached industry playbooks remain available/)
    assert.ok(!msg1.includes('SUPABASE_SERVICE_ROLE_KEY') && !msg1.includes('BUDGET_ENFORCED'))

    // 2. Service role present, budget RPC errors (500) -> live Gemini call DENIED with 503
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc_test_key'
    const rpcErrOut = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        headers: { 'x-forwarded-for': '203.0.113.10', cookie: ownerCookie },
        body: { industry: 'fashion', focus_note: 'another custom note' },
      }),
      rpcErrOut.res,
    )
    assert.equal(rpcErrOut.statusCode, 503)
    assert.equal(rpcErrOut.body.budget_unavailable, true)

    // 3. Cached industry brief (no focus_note) STILL returns 200 even while budget RPC is down
    const cachedOut = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        body: { industry: 'fashion' },
      }),
      cachedOut.res,
    )
    assert.equal(cachedOut.statusCode, 200)
    assert.equal(cachedOut.body.cached, true)
  },
))

// ---------------------------------------------------------------------------
// 10. Single-Owner Auth & Public Preview Limits
// ---------------------------------------------------------------------------
test('Auth: single-owner login sets HttpOnly cookie, enforces 5/15m lockout, logs out, and fails closed when unconfigured', withMockEnvAndFetch(
  {},
  () => jsonResponse([]),
  async () => {
    const guestStatus = makeRes()
    await authHandler(makeReq({ method: 'GET' }), guestStatus.res)
    assert.equal(guestStatus.statusCode, 200)
    assert.equal(guestStatus.body.authenticated, false)
    assert.equal(guestStatus.body.role, 'guest')

    // 5 bad passwords -> 401, then 6th hits 429 lockout
    for (let i = 0; i < 5; i++) {
      const bad = makeRes()
      await authHandler(
        makeReq({ method: 'POST', query: { action: 'login' }, body: { password: 'wrong-password' } }),
        bad.res,
      )
      assert.equal(bad.statusCode, 401)
    }
    const locked = makeRes()
    await authHandler(
      makeReq({ method: 'POST', query: { action: 'login' }, body: { password: 'test-owner-password-2026' } }),
      locked.res,
    )
    assert.equal(locked.statusCode, 429)
    assert.ok(Number(locked.headers['retry-after']) > 0)

    // Login from another IP succeeds & issues HttpOnly cookie
    const ok = makeRes()
    await authHandler(
      makeReq({
        method: 'POST',
        query: { action: 'login' },
        headers: { 'x-forwarded-for': '198.51.100.7' },
        body: { password: 'test-owner-password-2026' },
      }),
      ok.res,
    )
    assert.equal(ok.statusCode, 200)
    assert.equal(ok.body.authenticated, true)
    assert.equal(ok.body.role, 'owner')
    const setCookie = ok.headers['set-cookie'] || ''
    assert.match(setCookie, /adlens_owner_session=/)
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /SameSite=Lax/)

    // Cookie unlocks GET /api/auth
    const cookieVal = setCookie.split(';')[0]
    const authedStatus = makeRes()
    await authHandler(makeReq({ method: 'GET', headers: { cookie: cookieVal } }), authedStatus.res)
    assert.equal(authedStatus.statusCode, 200)
    assert.equal(authedStatus.body.authenticated, true)
    assert.equal(authedStatus.body.role, 'owner')

    // Logout clears cookie
    const outRes = makeRes()
    await authHandler(makeReq({ method: 'POST', query: { action: 'logout' }, headers: { cookie: cookieVal } }), outRes.res)
    assert.equal(outRes.statusCode, 200)
    assert.match(outRes.headers['set-cookie'] || '', /Max-Age=0/)

    // Unconfigured OWNER_PASSWORD fails closed with 503
    delete process.env.OWNER_PASSWORD
    const unconf = makeRes()
    await authHandler(
      makeReq({
        method: 'POST',
        query: { action: 'login' },
        headers: { 'x-forwarded-for': '198.51.100.8' },
        body: { password: 'anything' },
      }),
      unconf.res,
    )
    assert.equal(unconf.statusCode, 503)
  },
))

test('Auth (Explorer): guest capped at page 1 (24 ads, preview_limited) and blocked on page=2; Owner unlocks full pagination', withMockEnvAndFetch(
  {},
  () => jsonResponse([SAMPLE_AD], 200, { 'content-range': '0-0/120' }),
  async (calls) => {
    const guestPage1 = makeRes()
    await adsHandler(makeReq({ query: { limit: '60', page: '1' } }), guestPage1.res)
    assert.equal(guestPage1.statusCode, 200)
    assert.equal(guestPage1.body.limit, 24)
    assert.equal(guestPage1.body.has_more, false)
    assert.equal(guestPage1.body.preview_limited, true)
    assert.match(guestPage1.headers['cache-control'] || '', /no-store/)
    assert.match(decodeURIComponent(calls[0].url), /limit=24/)

    const guestPage2 = makeRes()
    await adsHandler(makeReq({ query: { page: '2' } }), guestPage2.res)
    assert.equal(guestPage2.statusCode, 401)
    assert.equal(guestPage2.body.auth_required, true)

    const ownerCookie = `adlens_owner_session=${createSessionToken().token}`
    const ownerPage2 = makeRes()
    await adsHandler(
      makeReq({ query: { page: '2', limit: '30' }, headers: { cookie: ownerCookie } }),
      ownerPage2.res,
    )
    assert.equal(ownerPage2.statusCode, 200)
    assert.equal(ownerPage2.body.page, 2)
    assert.equal(ownerPage2.body.limit, 30)
    assert.equal(ownerPage2.body.has_more, true)
    assert.equal(ownerPage2.body.preview_limited, false)
  },
))

test('Auth (Brands): guest capped at Top 20 preview; Owner unlocks full directory', withMockEnvAndFetch(
  {},
  () => jsonResponse([{
    page_id: SAMPLE_AD.page_id,
    page_name: SAMPLE_AD.page_name,
    page_url: 'https://facebook.com/fashiondrop',
    primary_industry: 'fashion',
    page_like_count: 2806,
    active_ads_count: 6,
    total_ads_seen: 8,
    max_variants: 6,
    first_seen_at: '2026-11-22T00:00:00Z',
    last_seen_at: '2026-11-28T00:00:00Z',
    avg_days_active: 48,
    cod_pct: 100,
    whatsapp_pct: 100,
    median_pkr: 2499,
  }], 200, { 'content-range': '0-0/372' }),
  async (calls) => {
    const guestBrands = makeRes()
    await brandsHandler(makeReq({ query: { limit: '500' } }), guestBrands.res)
    assert.equal(guestBrands.statusCode, 200)
    assert.equal(guestBrands.body.total, 372)
    assert.equal(guestBrands.body.preview_limited, true)
    assert.match(decodeURIComponent(calls[0].url), /limit=20/)

    const ownerCookie = `adlens_owner_session=${createSessionToken().token}`
    const ownerBrands = makeRes()
    await brandsHandler(
      makeReq({ query: { limit: '500' }, headers: { cookie: ownerCookie } }),
      ownerBrands.res,
    )
    assert.equal(ownerBrands.statusCode, 200)
    assert.match(decodeURIComponent(calls[1].url), /limit=500/)
  },
))

test('Auth (Lab): guest blocked from custom focus_note and force_refresh with 401 while shared cache still loads', withMockEnvAndFetch(
  { GEMINI_API_KEY: 'fake_key_never_called' },
  (call) => {
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([SAMPLE_AD])
    if (call.url.includes('/rest/v1/ai_briefs')) {
      return jsonResponse([{
        generated_at: new Date().toISOString(),
        ads_evaluated: 76,
        brief_json: {
          title: 'Fashion · Cached Brief',
          whitespace_headline: 'Lead with proof',
          whitespace_body: 'Proof beats generic discounts.',
          angle_headline: 'Trust-first',
          angle_body: 'Pair COD with video.',
          suggested_hooks: ['Hook 1'],
          offer_structure: 'Rs. 2,499 + COD',
        },
      }])
    }
    throw new Error(`Must NOT reach Gemini or budget RPC for guest: ${call.url}`)
  },
  async () => {
    const guestCustom = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        body: { industry: 'fashion', focus_note: 'custom lawn focus' },
      }),
      guestCustom.res,
    )
    assert.equal(guestCustom.statusCode, 401)
    assert.equal(guestCustom.body.auth_required, true)

    const guestRefresh = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        body: { industry: 'fashion', force_refresh: true },
      }),
      guestRefresh.res,
    )
    assert.equal(guestRefresh.statusCode, 401)

    const guestCached = makeRes()
    await labHandler(
      makeReq({
        method: 'POST',
        query: { action: 'brief' },
        body: { industry: 'fashion' },
      }),
      guestCached.res,
    )
    assert.equal(guestCached.statusCode, 200)
    assert.equal(guestCached.body.cached, true)
  },
))

// ---------------------------------------------------------------------------
// 11. PostgREST >1,000-Row Pagination & Longitudinal v_daily_volume Range Tests
// ---------------------------------------------------------------------------
test('View 1 (Pulse): paginates ads past 1,000 rows and returns latest 7D vs 30D from v_daily_volume', withMockEnvAndFetch(
  {},
  (call) => {
    const parsedUrl = new URL(call.url)
    if (call.url.includes('/rest/v1/ads')) {
      const offset = Number(parsedUrl.searchParams.get('offset') || '0')
      if (offset === 0) {
        return jsonResponse(Array.from({ length: 1000 }, (_, i) => ({
          ...SAMPLE_AD,
          ad_archive_id: String(100000 + i),
          page_id: String(200000 + (i % 50)),
        })))
      }
      return jsonResponse(Array.from({ length: 8 }, (_, i) => ({
        ...SAMPLE_AD,
        ad_archive_id: String(200000 + i),
        page_id: '299999',
      })))
    }
    if (call.url.includes('/rest/v1/v_daily_volume')) {
      assert.equal(parsedUrl.searchParams.get('order'), 'snapshot_date.desc')
      const lim = Number(parsedUrl.searchParams.get('limit') || '30')
      const allDaysDesc = Array.from({ length: 15 }, (_, idx) => {
        const day = 15 - idx
        return {
          snapshot_date: `2026-12-${String(day).padStart(2, '0')}`,
          tracked_ads: 900 + day * 10,
          active_ads: 850 + day * 10,
        }
      })
      return jsonResponse(allDaysDesc.slice(0, lim))
    }
    return jsonResponse([{ started_at: '2026-12-06T22:41:00Z', finished_at: '2026-12-06T22:43:00Z', status: 'success', accepted_count: 280 }])
  },
  async () => {
    const out7 = makeRes()
    await pulseHandler(makeReq({ query: { days: '7' } }), out7.res)
    assert.equal(out7.statusCode, 200)
    assert.equal((out7.body.kpis as Record<string, number>).total_ads, 1008)
    assert.equal((out7.body.kpis as Record<string, number>).active_ads, 1008)
    const ts7 = out7.body.timeseries as Array<{ date: string }>
    assert.equal(ts7.length, 7)
    assert.equal(ts7[0].date, '2026-12-09')
    assert.equal(ts7[6].date, '2026-12-15')

    const out30 = makeRes()
    await pulseHandler(makeReq({ query: { days: '30' } }), out30.res)
    assert.equal(out30.statusCode, 200)
    const ts30 = out30.body.timeseries as Array<{ date: string }>
    assert.equal(ts30.length, 15)
    assert.equal(ts30[0].date, '2026-12-01')
    assert.equal(ts30[14].date, '2026-12-15')
  },
))

test('View 6 (Pipeline): queries v_daily_volume desc and restores chronological ascending order', withMockEnvAndFetch(
  {},
  (call) => {
    const parsedUrl = new URL(call.url)
    if (call.url.includes('/rest/v1/scrape_runs')) return jsonResponse([])
    if (call.url.includes('/rest/v1/ads')) return jsonResponse([{ ad_archive_id: '1' }], 200, { 'content-range': '0-0/1008' })
    if (call.url.includes('/rest/v1/v_daily_volume')) {
      assert.equal(parsedUrl.searchParams.get('order'), 'snapshot_date.desc')
      return jsonResponse([
        { snapshot_date: '2026-12-07', tracked_ads: 1008, active_ads: 1008 },
        { snapshot_date: '2026-12-06', tracked_ads: 900, active_ads: 900 },
      ])
    }
    return jsonResponse([])
  },
  async () => {
    const out = makeRes()
    await pipelineHandler(makeReq({}), out.res)
    assert.equal(out.statusCode, 200)
    assert.equal(out.body.total_clean_ads, 1008)
    const growth = out.body.daily_growth as Array<{ snapshot_date: string }>
    assert.equal(growth[0].snapshot_date, '2026-12-06')
    assert.equal(growth[1].snapshot_date, '2026-12-07')
  },
))
