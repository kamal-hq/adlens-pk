import type { VercelRequest, VercelResponse } from '@vercel/node'
import {
  buildClearSessionCookie,
  buildSessionCookie,
  checkLoginRateLimit,
  clearLoginFailures,
  createSessionToken,
  getOwnerSession,
  isAuthConfigured,
  isSameOriginPost,
  recordLoginFailure,
  verifyOwnerPassword,
} from './_lib/auth.js'
import { getClientIp } from './_lib/rateLimit.js'
import { parseJsonBody, sendServerError } from './_lib/validation.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Cookie')

  try {
    if (req.method === 'GET') {
      const session = getOwnerSession(req)
      return res.status(200).json({
        authenticated: Boolean(session),
        configured: isAuthConfigured(),
        role: session ? 'owner' : 'guest',
        expires_at: session ? new Date(session.exp * 1000).toISOString() : null,
      })
    }

    if (req.method === 'POST') {
      if (!isSameOriginPost(req)) {
        return res.status(403).json({ error: 'Cross-origin auth request rejected.' })
      }

      const body = parseJsonBody(req.body)
      if (!body) {
        return res.status(400).json({ error: 'Invalid JSON request body.' })
      }

      const action = String(req.query.action || body.action || 'login')

      if (action === 'logout') {
        res.setHeader('Set-Cookie', buildClearSessionCookie(req))
        return res.status(200).json({ authenticated: false, role: 'guest' })
      }

      if (action === 'login') {
        if (!isAuthConfigured()) {
          return res.status(503).json({ error: 'Owner login is not configured on the server.' })
        }

        const ip = getClientIp(req)
        const rate = checkLoginRateLimit(ip)
        if (!rate.allowed) {
          res.setHeader('Retry-After', String(rate.retryAfterSec))
          return res.status(429).json({
            error: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.',
            rate_limited: true,
            retry_after_seconds: rate.retryAfterSec,
          })
        }

        const password = typeof body.password === 'string' ? body.password : ''
        if (!verifyOwnerPassword(password)) {
          recordLoginFailure(ip)
          return res.status(401).json({ error: 'Invalid owner password.' })
        }

        clearLoginFailures(ip)
        const { token, exp } = createSessionToken()
        res.setHeader('Set-Cookie', buildSessionCookie(token, req))
        return res.status(200).json({
          authenticated: true,
          role: 'owner',
          expires_at: new Date(exp * 1000).toISOString(),
        })
      }

      return res.status(400).json({ error: `Unsupported auth action '${action}'.` })
    }

    return res.status(405).json({ error: 'Method not allowed' })
  } catch (err) {
    return sendServerError(res, 'auth', err)
  }
}
