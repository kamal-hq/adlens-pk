/**
 * Server-side Supabase PostgREST client for Vercel Serverless Functions.
 * Never imported into browser bundles.
 */

export interface SupabaseQueryOptions {
  params?: Record<string, string | number | undefined>
  useServiceRole?: boolean
  method?: 'GET' | 'POST' | 'PATCH'
  body?: unknown
  prefer?: string
}

function getConfig(useServiceRole = false) {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '')
  // Least privilege: read routes must use the RLS-enforced anon key, never silently escalate to service_role.
  const key = useServiceRole
    ? (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
    : (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim()
  if (!url || !key) {
    throw new Error('Supabase environment variables are not configured on the server.')
  }
  return { url, key }
}

export async function sbFetch<T = unknown>(
  path: string,
  options: SupabaseQueryOptions = {},
): Promise<{ data: T; count: number | null }> {
  const { url, key } = getConfig(options.useServiceRole)
  const qs = new URLSearchParams()
  if (options.params) {
    for (const [k, v] of Object.entries(options.params)) {
      if (v !== undefined && v !== '') {
        qs.set(k, String(v))
      }
    }
  }
  const fullUrl = `${url}/rest/v1/${path.replace(/^\//, '')}${qs.toString() ? `?${qs.toString()}` : ''}`
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  }
  if (options.prefer) {
    headers.Prefer = options.prefer
  }

  const res = await fetch(fullUrl, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  })

  if (!res.ok) {
    const errText = await res.text()
    throw new Error(`Supabase ${res.status} on ${path}: ${errText.slice(0, 260)}`)
  }

  const contentRange = res.headers.get('content-range')
  let count: number | null = null
  if (contentRange && contentRange.includes('/')) {
    const totalPart = contentRange.split('/')[1]
    if (totalPart && totalPart !== '*') {
      const parsed = Number(totalPart)
      if (!Number.isNaN(parsed)) count = parsed
    }
  }

  const text = await res.text()
  const data = (text.trim() ? JSON.parse(text) : null) as T
  return { data, count }
}

/**
 * Fetch past Supabase PostgREST's 1,000-row default response cap cleanly via offset pagination.
 */
export async function sbFetchAll<T = unknown>(
  path: string,
  options: SupabaseQueryOptions = {},
  maxRows = 10000,
): Promise<{ data: T[] }> {
  const pageSize = 1000
  const all: T[] = []
  let offset = 0

  while (all.length < maxRows) {
    const batchLimit = Math.min(pageSize, maxRows - all.length)
    const { data } = await sbFetch<T[]>(path, {
      ...options,
      params: {
        ...(options.params ?? {}),
        limit: batchLimit,
        offset,
      },
    })
    const chunk = Array.isArray(data) ? data : []
    all.push(...chunk)
    if (chunk.length < batchLimit) {
      break
    }
    offset += chunk.length
  }

  return { data: all.slice(0, maxRows) }
}

export function setCorsAndCache(
  res: { setHeader: (k: string, v: string) => void },
  maxAgeSec = 60,
) {
  res.setHeader('Cache-Control', `s-maxage=${maxAgeSec}, stale-while-revalidate=${maxAgeSec * 5}`)
}
