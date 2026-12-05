import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Activity, ArrowRight, Bookmark, Boxes, Check, Clipboard, Database,
  ExternalLink, Filter, Gauge, HeartPulse, LayoutDashboard, Lock, LogOut, Menu,
  PackageSearch, RefreshCw, Search, ShieldCheck, Sparkles, TrendingUp, X, Zap,
} from 'lucide-react'
import { PrivacyPolicyPage, TermsOfServicePage } from './components/LegalPages'
import {
  apiCheckPrice,
  apiGenerateBrief,
  apiGetAdDetail,
  apiGetAds,
  apiGetAuth,
  apiGetBrandDetail,
  apiGetBrands,
  apiGetPatterns,
  apiGetPipeline,
  apiGetPulse,
  apiGradeCopy,
  apiOwnerLogin,
  apiOwnerLogout,
  CANONICAL_INDUSTRIES,
  formatPkrClient,
  formatRelativeTime,
  SEASON_LABELS,
  type AdDetailResponse,
  type AdDto,
  type BrandDetailResponse,
  type BrandItem,
  type BriefResponse,
  type GradeResponse,
  type PatternsResponse,
  type PipelineResponse,
  type PriceCheckResponse,
  type PulseResponse,
} from './lib/api'

type Page = 'pulse' | 'explorer' | 'patterns' | 'brands' | 'lab' | 'pipeline' | 'privacy' | 'terms'

function maskPhoneDisplay(raw: string | null | undefined): string | null {
  if (!raw) return null
  const s = raw.normalize('NFKC').trim()
  if (!s) return null
  if (s.includes('****')) return s
  const m = s.match(/^(?:\+92|0092|92|0)[\s.\-]?(3\d{2})[\s.\-]?(\d{3})[\s.\-]?(\d{4})$/)
  if (m) return `+92 ${m[1]} ****${m[3].slice(-3)}`
  const digits = s.replace(/\D/g, '')
  if (digits.length >= 10) return `${s.startsWith('+') ? '+' : ''}${digits.slice(0, 2)} ${digits.slice(2, 5)} ****${digits.slice(-3)}`
  if (digits.length >= 7) return `${digits.slice(0, 3)}****${digits.slice(-3)}`
  return '****'
}

function getInitialPage(): Page {
  if (typeof window === 'undefined') return 'pulse'
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase()
  if (path === '/privacy') return 'privacy'
  if (path === '/terms') return 'terms'
  return 'pulse'
}

const nav = [
  ['pulse', 'Market pulse', LayoutDashboard],
  ['explorer', 'Ad explorer', PackageSearch],
  ['patterns', 'Winning patterns', TrendingUp],
  ['brands', 'Brands', Boxes],
  ['lab', 'Ad copy lab', Sparkles],
] as const

function Logo() {
  return (
    <div className="logo">
      <span className="logoMark"><span /></span>
      <div>
        <strong>ADLENS</strong>
        <small>PAKISTAN</small>
      </div>
    </div>
  )
}

function Sidebar({
  page,
  setPage,
  open,
  close,
  syncText,
  seasonLabel,
  isOwner,
  onOpenLogin,
  onLogout,
}: {
  page: Page
  setPage: (p: Page) => void
  open: boolean
  close: () => void
  syncText: string
  seasonLabel: string
  isOwner: boolean
  onOpenLogin: () => void
  onLogout: () => void
}) {
  return (
    <>
      {open && <button aria-label="Close navigation" className="scrim" onClick={close} />}
      <aside className={`sidebar ${open ? 'mobileOpen' : ''}`}>
        <div className="sideTop">
          <Logo />
          <button className="iconButton closeNav" onClick={close}><X size={18} /></button>
        </div>
        <div className="seasonCard">
          <div><span className="liveDot" /> LIVE MARKET</div>
          <strong>{seasonLabel}</strong>
          <small>Zero-garbage Pakistani Meta feed</small>
        </div>
        <nav>
          <span className="navLabel">Intelligence</span>
          {nav.map(([id, label, Icon]) => (
            <button
              key={id}
              className={page === id ? 'active' : ''}
              onClick={() => { setPage(id); close() }}
            >
              <Icon size={17} />
              <span>{label}</span>
              {page === id && <ArrowRight size={14} />}
            </button>
          ))}
        </nav>
        <div className="sideBottom">
          <button
            className={page === 'pipeline' ? 'active' : ''}
            onClick={() => { setPage('pipeline'); close() }}
          >
            <HeartPulse size={17} />
            <span>Pipeline health</span>
            <i />
          </button>
          <div className="sync">
            <span className="syncIcon"><Database size={15} /></span>
            <div>
              <strong>Supabase live</strong>
              <small>{syncText}</small>
            </div>
          </div>
          {isOwner ? (
            <div className="ownerBadge">
              <span><ShieldCheck size={13} /> Owner · Full access</span>
              <button type="button" onClick={onLogout} title="Sign out of Owner session">
                <LogOut size={13} /> Sign out
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="ownerBtn"
              onClick={() => { onOpenLogin(); close() }}
            >
              <Lock size={13} /> <span>Owner sign in</span>
            </button>
          )}
          <div className="beta">PK DATASET <b>V2</b></div>
          <div className="sideLegal">
            <button
              className={page === 'privacy' ? 'activeLegal' : ''}
              onClick={() => { setPage('privacy'); close() }}
            >
              Privacy
            </button>
            <span>·</span>
            <button
              className={page === 'terms' ? 'activeLegal' : ''}
              onClick={() => { setPage('terms'); close() }}
            >
              Terms
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}

function OwnerLoginModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean
  onClose: () => void
  onSuccess: () => void
}) {
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password) {
      setError('Enter your owner password.')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      const res = await apiOwnerLogin(password)
      if (res.authenticated) {
        setPassword('')
        onSuccess()
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <button type="button" aria-label="Close sign-in dialog" className="modalScrim" onClick={onClose} />
      <div className="loginModal" role="dialog" aria-modal="true" aria-labelledby="owner-login-title">
        <div className="drawerHead">
          <div>
            <span className="eyebrow">Single-owner access</span>
            <h2 id="owner-login-title">Owner sign in</h2>
          </div>
          <button type="button" className="iconButton" onClick={onClose}><X size={18} /></button>
        </div>
        <p className="loginCopy">
          Public visitors see preview slices only. Sign in with the owner password to unlock full Explorer pagination, the complete Brands directory, and custom Lab playbooks.
        </p>
        {error && <div className="statusNotice"><span>{error}</span></div>}
        <form onSubmit={submit}>
          <label className="loginField">
            <span>OWNER PASSWORD</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter owner password"
              autoComplete="current-password"
              autoFocus
            />
          </label>
          <div className="loginActions">
            <button type="button" className="legalBackBtn" onClick={onClose}>Cancel</button>
            <button type="submit" className="primaryButton" disabled={submitting}>
              <Lock size={14} /> {submitting ? 'Verifying...' : 'Unlock full access'}
            </button>
          </div>
        </form>
      </div>
    </>
  )
}

function Header({
  title,
  menu,
  globalIndustry,
  setGlobalIndustry,
  onQuickSearch,
}: {
  title: string
  menu: () => void
  globalIndustry: string
  setGlobalIndustry: (v: string) => void
  onQuickSearch: () => void
}) {
  return (
    <header>
      <button className="iconButton menuButton" onClick={menu}><Menu size={19} /></button>
      <div className="crumb"><span>AdLens PK</span><b>/</b><strong>{title}</strong></div>
      <div className="headerActions">
        <select
          aria-label="Global industry filter"
          className="industrySelect"
          value={globalIndustry}
          onChange={(e) => setGlobalIndustry(e.target.value)}
        >
          {CANONICAL_INDUSTRIES.map((i) => (
            <option key={i.slug} value={i.slug}>{i.label}</option>
          ))}
        </select>
        <button className="searchButton" onClick={onQuickSearch}>
          <Search size={16} />
          <span>Search brands or hooks</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="avatar">PK</div>
      </div>
    </header>
  )
}

function PageIntro({
  eyebrow,
  title,
  copy,
  children,
}: {
  eyebrow: string
  title: string
  copy: string
  children?: React.ReactNode
}) {
  return (
    <div className="pageIntro">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{copy}</p>
      </div>
      {children}
    </div>
  )
}

function TrendSvg({ values, yellow = false }: { values: number[]; yellow?: boolean }) {
  const safe = values.length >= 2 ? values : values.length === 1 ? [values[0], values[0]] : [1, 1]
  const min = Math.min(...safe)
  const max = Math.max(...safe)
  const span = Math.max(1, max - min)
  const step = 560 / Math.max(1, safe.length - 1)
  const points = safe
    .map((v, i) => `${(i * step).toFixed(1)},${(148 - ((v - min) / span) * 112).toFixed(1)}`)
    .join(' ')
  const gradId = yellow ? 'fillY' : 'fillB'

  return (
    <svg viewBox="0 0 560 170" preserveAspectRatio="none" className="chartSvg" aria-label="Longitudinal trend">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={yellow ? '#f7e84f' : '#82b0d8'} stopOpacity=".3" />
          <stop offset="1" stopColor={yellow ? '#f7e84f' : '#82b0d8'} stopOpacity="0" />
        </linearGradient>
      </defs>
      {[28, 62, 96, 130].map((y) => (
        <line key={y} x1="0" x2="560" y1={y} y2={y} className="gridLine" />
      ))}
      <polygon points={`0,170 ${points} 560,170`} fill={`url(#${gradId})`} />
      <polyline
        points={points}
        fill="none"
        stroke={yellow ? '#f7e84f' : '#82b0d8'}
        strokeWidth="2.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

function CreativeFrame({
  ad,
  large = false,
}: {
  ad: Pick<AdDto, 'id' | 'monogram' | 'format' | 'accent' | 'media_thumb_url'>
  large?: boolean
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const showImg = Boolean(ad.media_thumb_url && !imgFailed)
  return (
    <div
      className={`creative ${large ? 'large' : ''}`}
      style={{ '--accent': ad.accent } as React.CSSProperties}
    >
      {showImg ? (
        <img
          src={ad.media_thumb_url!}
          alt={`${ad.monogram} ad creative`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <>
          <div className="creativeOrb" />
          <strong>{ad.monogram}</strong>
        </>
      )}
      <span className="format">{ad.format}</span>
      <small>{ad.format.toUpperCase()} · #{ad.id.slice(-4)}</small>
    </div>
  )
}

function Pulse({
  globalIndustry,
  onOpenExplorer,
  onSelectBrand,
  onMetaUpdate,
}: {
  globalIndustry: string
  onOpenExplorer: () => void
  onSelectBrand: (pageId: string) => void
  onMetaUpdate: (syncText: string, seasonLabel: string) => void
}) {
  const [range, setRange] = useState<7 | 30 | 90>(30)
  const [data, setData] = useState<PulseResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    apiGetPulse(globalIndustry, range)
      .then((res) => {
        if (!active) return
        setData(res)
        const sync = `${formatRelativeTime(res.last_sync_at)} · ${res.kpis.total_ads.toLocaleString()} clean ads`
        onMetaUpdate(sync, SEASON_LABELS[res.season_tag] ?? 'Live retail cycle')
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load Market Pulse')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [globalIndustry, range])

  if (loading && !data) {
    return (
      <>
        <PageIntro eyebrow="Live market overview" title="Pakistan's ad market, in motion." copy="Loading verified Pakistani Meta Ad Library intelligence from Supabase..." />
        <section className="kpiGrid">{[1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton" />)}</section>
      </>
    )
  }

  const k = data?.kpis
  const kpiCards = [
    { label: 'Active PK ads', value: (k?.active_ads ?? 0).toLocaleString(), delta: `+${k?.new_this_week ?? 0}`, note: 'new (7d)', tone: 'blue' },
    { label: 'Tracked brands', value: (k?.unique_brands ?? 0).toLocaleString(), delta: `${k?.total_ads ?? 0}`, note: 'total ads', tone: 'navy' },
    { label: 'COD adoption', value: `${k?.cod_rate_pct ?? 0}%`, delta: 'PK signal', note: 'cash on delivery', tone: 'yellow' },
    { label: 'WhatsApp funnels', value: `${k?.whatsapp_rate_pct ?? 0}%`, delta: `${k?.website_rate_pct ?? 0}%`, note: 'website split', tone: 'blue' },
    { label: '30d+ survivors', value: `${k?.survivor_30d_pct ?? 0}%`, delta: 'verified', note: 'enduring ads', tone: 'yellow' },
  ]

  const tsValues = (data?.timeseries ?? []).map((t) => t.active)
  const tsDates = (data?.timeseries ?? []).map((t) => t.date.slice(5))
  const axisLabels = tsDates.length >= 2
    ? [tsDates[0], tsDates[Math.floor(tsDates.length / 2)], tsDates[tsDates.length - 1]]
    : ['Day 1', 'Snapshot builds daily', 'Today']

  const maxInd = Math.max(1, ...(data?.industry_breakdown ?? []).map((i) => i.pct))
  const maxHook = Math.max(1, ...(data?.hook_breakdown ?? []).map((h) => h.pct))

  return (
    <>
      <PageIntro
        eyebrow="Live market overview"
        title="Pakistan's ad market, in motion."
        copy={`Signals from ${(k?.total_ads ?? 0).toLocaleString()} verified Meta ads—cleaned, classified, and tracked over time.`}
      >
        <button className="primaryButton" onClick={onOpenExplorer}>
          <Zap size={15} /> Explore active ads
        </button>
      </PageIntro>

      {error && <div className="statusNotice"><span>{error}</span></div>}

      <section className="kpiGrid">
        {kpiCards.map((c, i) => (
          <article className={`kpiCard ${c.tone}`} key={c.label}>
            <div className="kpiHead"><span>{c.label}</span><small>0{i + 1}</small></div>
            <strong>{c.value}</strong>
            <div className="delta"><b>{c.delta}</b> {c.note}</div>
          </article>
        ))}
      </section>

      <section className="mainGrid">
        <article className="panel chartPanel">
          <div className="panelHead">
            <div>
              <span className="sectionNumber">01 / TRAJECTORY</span>
              <h2>Longitudinal ad volume</h2>
            </div>
            <div className="segments">
              {([7, 30, 90] as const).map((d) => (
                <button key={d} className={range === d ? 'selected' : ''} onClick={() => setRange(d)}>
                  {d}D
                </button>
              ))}
            </div>
          </div>
          <div className="chartStats">
            <div><span className="legend blue" />Active ads <b>{(k?.active_ads ?? 0).toLocaleString()}</b></div>
            <div><span className="legend yellow" />New (7d) <b>{(k?.new_this_week ?? 0).toLocaleString()}</b></div>
            <strong>{data?.timeseries.length ?? 0}d <small>tracked snapshots</small></strong>
          </div>
          <TrendSvg values={tsValues} />
          <div className="axis">{axisLabels.map((l, idx) => <span key={idx}>{l}</span>)}</div>
        </article>

        <article className="panel brandsPanel">
          <div className="panelHead">
            <div>
              <span className="sectionNumber">02 / MOMENTUM</span>
              <h2>Top scaling brands</h2>
            </div>
          </div>
          <div className="brandList">
            {(data?.top_brands ?? []).length === 0 ? (
              <div className="emptyState">No brands ingested yet.</div>
            ) : (
              data!.top_brands.map((b, i) => (
                <button key={b.page_id} onClick={() => onSelectBrand(b.page_id)}>
                  <span className="rank">0{i + 1}</span>
                  <span className="brandAvatar">{b.initials}</span>
                  <span className="brandName">
                    <strong>{b.name}</strong>
                    <small>{b.industry} · {b.ads} active ads</small>
                  </span>
                  <span className="variant">×{b.variants}</span>
                </button>
              ))
            )}
          </div>
        </article>
      </section>

      <section className="bottomGrid">
        <article className="panel metricPanel">
          <div className="panelHead">
            <div><span className="sectionNumber">03 / CATEGORY</span><h2>Industry share</h2></div>
          </div>
          <div className="barList">
            {(data?.industry_breakdown ?? []).slice(0, 6).map((item) => (
              <div key={item.slug}>
                <span>{item.label}</span>
                <div><i style={{ width: `${(item.pct / maxInd) * 100}%` }} /></div>
                <b>{item.pct}%</b>
              </div>
            ))}
          </div>
        </article>

        <article className="panel metricPanel">
          <div className="panelHead">
            <div><span className="sectionNumber">04 / CREATIVE</span><h2>Hook psychology</h2></div>
          </div>
          <div className="barList hookBars">
            {(data?.hook_breakdown ?? []).map((item) => (
              <div key={item.slug}>
                <span>{item.label}</span>
                <div><i style={{ width: `${(item.pct / maxHook) * 100}%` }} /></div>
                <b>{item.pct}%</b>
              </div>
            ))}
          </div>
        </article>

        <article className="panel metricPanel splitPanel">
          <div className="panelHead">
            <div><span className="sectionNumber">05 / CONVERSION</span><h2>Language & checkout</h2></div>
          </div>
          <label>AD LANGUAGE</label>
          <div className="stacked">
            {(data?.language_mix ?? []).map((l) => (
              <i key={l.key} style={{ width: `${Math.max(l.pct, 1)}%` }} />
            ))}
          </div>
          <div className="stackLegend">
            {(data?.language_mix ?? []).map((l) => (
              <span key={l.key}><i />{l.label} <b>{l.pct}%</b></span>
            ))}
          </div>
          <label>CHECKOUT PATH</label>
          <div className="checkout">
            <div style={{ flex: Math.max(10, k?.website_rate_pct ?? 50) }}>
              <b>{k?.website_rate_pct ?? 0}%</b><span>Website</span>
            </div>
            <div style={{ flex: Math.max(10, k?.whatsapp_rate_pct ?? 50) }}>
              <b>{k?.whatsapp_rate_pct ?? 0}%</b><span>WhatsApp</span>
            </div>
          </div>
        </article>
      </section>
    </>
  )
}

function AdCard({ ad, inspect }: { ad: AdDto; inspect: (a: AdDto) => void }) {
  return (
    <article className="adCard">
      <div className="adTop">
        <span className="brandAvatar">{ad.monogram}</span>
        <div>
          <strong>{ad.brand}</strong>
          <small>{ad.industry}</small>
        </div>
        <span className="activePill">
          {ad.is_active ? 'Active' : 'Ended'} · {ad.days}d
        </span>
      </div>
      <CreativeFrame ad={ad} />
      <p dir="auto">{ad.copy}</p>
      <div className="signalRow">
        <b>{ad.price}</b>
        {ad.variants > 1 && <span>×{ad.variants} variants</span>}
        {ad.signals.slice(0, 2).map((s) => <span key={s}>{s}</span>)}
      </div>
      <div className="adFoot">
        <span>{ad.cta}</span>
        <button onClick={() => inspect(ad)}>Inspect <ArrowRight size={14} /></button>
      </div>
    </article>
  )
}

function Explorer({
  globalIndustry,
  isOwner,
  onOpenLogin,
}: {
  globalIndustry: string
  isOwner: boolean
  onOpenLogin: () => void
}) {
  const [query, setQuery] = useState('')
  const [industry, setIndustry] = useState(globalIndustry)
  const [activeOnly, setActiveOnly] = useState(true)
  const [showMore, setShowMore] = useState(false)
  const [cod, setCod] = useState(false)
  const [whatsapp, setWhatsapp] = useState(false)
  const [freeDelivery, setFreeDelivery] = useState(false)
  const [minDays, setMinDays] = useState(0)
  const [lang, setLang] = useState('all')
  const [media, setMedia] = useState('all')
  const [sort, setSort] = useState('days_desc')
  const [page, setPage] = useState(1)

  const [items, setItems] = useState<AdDto[]>([])
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [previewLimited, setPreviewLimited] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<AdDto | null>(null)
  const [detail, setDetail] = useState<AdDetailResponse | null>(null)

  useEffect(() => { setIndustry(globalIndustry) }, [globalIndustry])

  useEffect(() => {
    setPage(1)
  }, [query, industry, activeOnly, cod, whatsapp, freeDelivery, minDays, lang, media, sort, isOwner])

  useEffect(() => {
    let alive = true
    const activePage = isOwner ? page : 1
    const timer = setTimeout(() => {
      setLoading(true)
      setError(null)
      apiGetAds({
        q: query,
        industry,
        active: activeOnly,
        cod,
        whatsapp,
        free_delivery: freeDelivery,
        min_days: minDays,
        lang,
        media,
        sort,
        page: activePage,
        limit: 24,
      })
        .then((res) => {
          if (!alive) return
          setItems(res.items)
          setTotal(res.total)
          setHasMore(res.has_more)
          setPreviewLimited(Boolean(res.preview_limited))
        })
        .catch((e) => {
          if (alive) setError(e instanceof Error ? e.message : 'Failed to load ads')
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }, 220)
    return () => { alive = false; clearTimeout(timer) }
  }, [query, industry, activeOnly, cod, whatsapp, freeDelivery, minDays, lang, media, sort, page, isOwner])

  useEffect(() => {
    if (!selected) { setDetail(null); return }
    let alive = true
    apiGetAdDetail(selected.id)
      .then((res) => { if (alive) setDetail(res) })
      .catch(() => { if (alive) setDetail(null) })
    return () => { alive = false }
  }, [selected])

  const activeFilterCount = Number(cod) + Number(whatsapp) + Number(freeDelivery) + Number(minDays > 0) + Number(lang !== 'all') + Number(media !== 'all')

  return (
    <>
      <PageIntro
        eyebrow="Creative intelligence"
        title="Ad explorer"
        copy="Search and dissect clean Pakistani ads that keep running—zero UI clutter, zero duplicates."
      />
      <div className="filterBar">
        <label className="filterSearch">
          <Search size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search brand, hook, copy..."
          />
        </label>
        <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
          {CANONICAL_INDUSTRIES.map((i) => (
            <option key={i.slug} value={i.slug}>{i.label}</option>
          ))}
        </select>
        <button className={activeOnly ? 'toggleOn' : ''} onClick={() => setActiveOnly(!activeOnly)}>
          <i /> Active only
        </button>
        <button className={cod ? 'chipOn' : ''} onClick={() => setCod(!cod)}>COD</button>
        <button className={whatsapp ? 'chipOn' : ''} onClick={() => setWhatsapp(!whatsapp)}>WhatsApp</button>
        <button onClick={() => setShowMore(!showMore)}>
          <Filter size={15} /> Filters {activeFilterCount > 0 && <span>{activeFilterCount}</span>}
        </button>
      </div>

      {showMore && (
        <div className="advancedFilters">
          <button className={minDays === 30 ? 'chipOn' : ''} onClick={() => setMinDays(minDays === 30 ? 0 : 30)}>
            30d+ Survivors
          </button>
          <button className={freeDelivery ? 'chipOn' : ''} onClick={() => setFreeDelivery(!freeDelivery)}>
            Free delivery
          </button>
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="all">All languages</option>
            <option value="english">English</option>
            <option value="roman_urdu">Roman-Urdu</option>
            <option value="urdu">Urdu</option>
            <option value="mixed">Mixed</option>
          </select>
          <select value={media} onChange={(e) => setMedia(e.target.value)}>
            <option value="all">All formats</option>
            <option value="video">Video</option>
            <option value="image">Image</option>
            <option value="carousel">Carousel</option>
            <option value="dpa">DPA Catalog</option>
          </select>
        </div>
      )}

      {error && <div className="statusNotice"><span>{error}</span></div>}

      <div className="resultsHead">
        <span><b>{total.toLocaleString()}</b> clean ads matched (showing {items.length})</span>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="days_desc">Longest running</option>
          <option value="variants_desc">Most variants</option>
          <option value="newest">Newest launched</option>
        </select>
      </div>

      {loading ? (
        <section className="adGrid">{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton" style={{ minHeight: 330 }} />)}</section>
      ) : items.length === 0 ? (
        <div className="emptyState">
          <strong>No matching ads found</strong>
          Try clearing one of your filters or switching to All industries.
        </div>
      ) : (
        <>
          <section className="adGrid">
            {items.map((a) => <AdCard key={a.id} ad={a} inspect={setSelected} />)}
          </section>
          {previewLimited && !isOwner && (
            <div className="previewBanner">
              <span>
                <strong>Public preview:</strong> showing {items.length} of {total.toLocaleString()} clean Pakistani ads. Owner sign-in unlocks full pagination.
              </span>
              <button type="button" className="legalBackBtn" onClick={onOpenLogin}>
                <Lock size={13} /> Owner sign in
              </button>
            </div>
          )}
          {isOwner && total > 24 && (
            <div className="paginationBar">
              <button
                type="button"
                className="legalBackBtn"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span>Page {page} of {Math.max(1, Math.ceil(total / 24))}</span>
              <button
                type="button"
                className="legalBackBtn"
                disabled={!hasMore}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {selected && (
        <>
          <button className="drawerScrim" onClick={() => setSelected(null)} />
          <aside className="drawer">
            <div className="drawerHead">
              <div>
                <span className="eyebrow">Ad intelligence file · #{selected.id}</span>
                <h2>{selected.brand}</h2>
              </div>
              <button className="iconButton" onClick={() => setSelected(null)}><X size={20} /></button>
            </div>
            <CreativeFrame ad={selected} large />
            <section>
              <label>FULL AD COPY</label>
              <p dir="auto">{selected.copy}</p>
            </section>
            <div className="detailTable">
              {[
                ['Price', selected.price],
                ['Survival', `${selected.days} days (${selected.is_active ? 'Active' : 'Ended'})`],
                ['Variants', `×${selected.variants}`],
                ['CTA', selected.cta],
                ['WhatsApp', maskPhoneDisplay(selected.whatsapp_number) || (selected.signals.includes('WhatsApp') ? 'Direct WA link' : '—')],
                ['Landing domain', selected.domain || 'Facebook / Direct'],
                ['Platforms', selected.platforms.join(', ') || 'Meta'],
              ].map(([k, v]) => (
                <div key={k}><span>{k}</span><b>{v}</b></div>
              ))}
            </div>
            <section>
              <label>SURVIVAL & VARIANT HISTORY ({detail?.snapshots.length ?? 0} SNAPSHOTS)</label>
              <TrendSvg
                yellow
                values={(detail?.snapshots ?? []).map((s) => s.collation_count || 1)}
              />
            </section>
            <a
              className="primaryButton full"
              href={selected.meta_library_url}
              target="_blank"
              rel="noopener noreferrer"
            >
              View on Meta Ad Library <ExternalLink size={15} />
            </a>
          </aside>
        </>
      )}
    </>
  )
}

function Patterns({ globalIndustry }: { globalIndustry: string }) {
  const [industry, setIndustry] = useState(globalIndustry === 'all' ? 'fashion' : globalIndustry)
  const [data, setData] = useState<PatternsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [priceInput, setPriceInput] = useState('2999')
  const [priceResult, setPriceResult] = useState<PriceCheckResponse | null>(null)
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (globalIndustry !== 'all') setIndustry(globalIndustry)
  }, [globalIndustry])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    setPriceResult(null)
    apiGetPatterns(industry)
      .then((res) => { if (alive) setData(res) })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Failed to load patterns') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [industry])

  const handleCheckPrice = async () => {
    const num = Number(priceInput.replace(/[^0-9.]/g, ''))
    if (!num) return
    setChecking(true)
    try {
      const res = await apiCheckPrice(industry, num)
      setPriceResult(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Price check failed')
    } finally {
      setChecking(false)
    }
  }

  const ins = data?.insights
  const cards = [
    [
      ins?.cod_lift ? `${ins.cod_lift}×` : `${ins?.avg_days_cod ?? 0}d`,
      'COD survival lift',
      `${ins?.avg_days_cod ?? 0}d COD vs ${ins?.avg_days_non_cod ?? 0}d non-COD`,
    ],
    [
      `${ins?.avg_days_whatsapp ?? 0}d`,
      'WhatsApp funnels',
      `vs ${ins?.avg_days_website ?? 0}d average for website`,
    ],
    [
      ins?.whitespace_hook ? `${ins.whitespace_hook.pct}%` : '—',
      'Whitespace opportunity',
      ins?.whitespace_hook ? `${ins.whitespace_hook.label} is underused` : 'Collecting hook signal',
    ],
    [
      `${ins?.top_media_pct ?? 0}%`,
      `${(ins?.top_media_format ?? 'video').toUpperCase()} leads survival`,
      `Across ${data?.industry_label ?? ''} winners`,
    ],
  ]

  const bands = data?.price_stats.bands ?? []
  const maxBand = Math.max(1, ...bands.map((b) => b.count))

  return (
    <>
      <PageIntro
        eyebrow="Survivor intelligence"
        title="What makes ads endure."
        copy="Patterns derived from verified Pakistani ads—honest sample counts, zero fabricated metrics."
      >
        <span className="sampleBadge">
          {data?.survivor_count ?? 0} verified 30d+ {data?.industry_label ?? ''} survivors
          {data?.low_sample_warning ? ' · Building sample' : ''}
        </span>
      </PageIntro>

      <div className="pillSelector">
        {CANONICAL_INDUSTRIES.filter((i) => i.slug !== 'all').map((ind) => (
          <button
            key={ind.slug}
            className={industry === ind.slug ? 'selected' : ''}
            onClick={() => setIndustry(ind.slug)}
          >
            {ind.label}
          </button>
        ))}
      </div>

      {error && <div className="statusNotice"><span>{error}</span></div>}

      {loading && !data ? (
        <div className="skeleton" style={{ minHeight: 220 }} />
      ) : (
        <>
          <section className="insightGrid">
            {cards.map(([v, t, d], i) => (
              <article className="insight" key={t}>
                <span>0{i + 1}</span>
                <strong>{v}</strong>
                <h3>{t}</h3>
                <p>{d}</p>
              </article>
            ))}
          </section>

          <section className="patternGrid">
            <article className="panel priceBands">
              <div className="panelHead">
                <div>
                  <span className="sectionNumber">PRICE ARCHITECTURE ({data?.price_stats.count ?? 0} PRICED ADS)</span>
                  <h2>PKR price band distribution</h2>
                </div>
              </div>
              <div className="verticalBars">
                {bands.map((b) => (
                  <div key={b.label} className={b.count === maxBand && b.count > 0 ? 'peak' : ''}>
                    <i style={{ height: `${Math.max(4, (b.count / maxBand) * 100)}%` }} />
                    <span>{b.label}</span>
                  </div>
                ))}
              </div>
              <div className="statStrip">
                <span>MIN <b>{formatPkrClient(data?.price_stats.min)}</b></span>
                <span>MEDIAN <b>{formatPkrClient(data?.price_stats.median)}</b></span>
                <span>P75 <b>{formatPkrClient(data?.price_stats.p75)}</b></span>
              </div>
            </article>

            <article className="checker">
              <span className="sectionNumber">POSITION CHECKER</span>
              <h2>Where does your price sit?</h2>
              <p>Benchmark your offer against active {data?.industry_label ?? ''} ads in Supabase.</p>
              <label>PRODUCT PRICE (PKR)</label>
              <div className="priceInput">
                <span>Rs.</span>
                <input
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCheckPrice()}
                />
              </div>
              <button className="primaryButton full" disabled={checking} onClick={handleCheckPrice}>
                {checking ? 'Checking...' : 'Check market position'} <ArrowRight size={15} />
              </button>
              {priceResult && (
                <div className="result">
                  <span>{priceResult.percentile}TH PERCENTILE</span>
                  <strong>{priceResult.tier}</strong>
                  <div><i style={{ width: `${Math.max(4, priceResult.percentile)}%` }} /></div>
                  <p>{priceResult.recommendation}</p>
                </div>
              )}
            </article>
          </section>
        </>
      )}
    </>
  )
}

function BrandsPage({
  globalIndustry,
  selectedPageId,
  setSelectedPageId,
  isOwner,
  onOpenLogin,
}: {
  globalIndustry: string
  selectedPageId: string | null
  setSelectedPageId: (id: string | null) => void
  isOwner: boolean
  onOpenLogin: () => void
}) {
  const [q, setQ] = useState('')
  const [industry, setIndustry] = useState(globalIndustry)
  const [items, setItems] = useState<BrandItem[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [previewLimited, setPreviewLimited] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [brandDetail, setBrandDetail] = useState<BrandDetailResponse | null>(null)

  useEffect(() => { setIndustry(globalIndustry) }, [globalIndustry])

  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => {
      setLoading(true)
      setError(null)
      apiGetBrands(q, industry, isOwner ? 500 : 20)
        .then((res) => {
          if (!alive) return
          setItems(res.items)
          setTotalCount(res.total)
          setPreviewLimited(Boolean(res.preview_limited))
        })
        .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Failed to load brands') })
        .finally(() => { if (alive) setLoading(false) })
    }, 200)
    return () => { alive = false; clearTimeout(timer) }
  }, [q, industry, isOwner])

  useEffect(() => {
    if (!selectedPageId) { setBrandDetail(null); return }
    let alive = true
    apiGetBrandDetail(selectedPageId)
      .then((res) => { if (alive) setBrandDetail(res) })
      .catch(() => { if (alive) setBrandDetail(null) })
    return () => { alive = false }
  }, [selectedPageId])

  return (
    <>
      <PageIntro
        eyebrow="Competitive directory"
        title="Brands shaping the market."
        copy="Track Pakistani advertiser velocity, creative variants, COD adoption, and median PKR pricing."
      />
      <div className="filterBar">
        <label className="filterSearch">
          <Search size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a Pakistani brand..." />
        </label>
        <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
          {CANONICAL_INDUSTRIES.map((i) => (
            <option key={i.slug} value={i.slug}>{i.label}</option>
          ))}
        </select>
        <button title="Personal Watchlists unlock with Supabase Auth in Phase 4">
          <Bookmark size={15} /> Watchlist (Phase 4)
        </button>
      </div>

      {error && <div className="statusNotice"><span>{error}</span></div>}

      <div className="tableWrap" style={{ marginTop: 14 }}>
        <table>
          <thead>
            <tr>
              <th>Brand</th>
              <th>Industry</th>
              <th>Active ads</th>
              <th>Max variants</th>
              <th>Avg survival</th>
              <th>COD</th>
              <th>Median price</th>
              <th>Momentum</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8}>Loading brands from Supabase...</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={8}>No brands match this filter yet.</td></tr>
            ) : (
              items.map((b) => (
                <tr key={b.page_id} className="clickable" onClick={() => setSelectedPageId(b.page_id)}>
                  <td><span className="brandAvatar">{b.initials}</span><strong>{b.name}</strong></td>
                  <td>{b.industry}</td>
                  <td><b>{b.ads}</b></td>
                  <td>×{b.variants}</td>
                  <td>{b.avg_days}d</td>
                  <td>{b.cod_pct}%</td>
                  <td>{b.median_price}</td>
                  <td>
                    <span className={b.momentum === 'Scaling' ? 'momentum' : 'momentum steady'}>
                      {b.momentum}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {previewLimited && !isOwner && (
        <div className="previewBanner">
          <span>
            <strong>Public preview:</strong> showing Top {items.length} of {totalCount.toLocaleString()} tracked Pakistani brands. Owner sign-in unlocks the full directory.
          </span>
          <button type="button" className="legalBackBtn" onClick={onOpenLogin}>
            <Lock size={13} /> Owner sign in
          </button>
        </div>
      )}

      {selectedPageId && brandDetail && (
        <>
          <button className="drawerScrim" onClick={() => setSelectedPageId(null)} />
          <aside className="drawer">
            <div className="drawerHead">
              <div>
                <span className="eyebrow">Brand intelligence · {brandDetail.brand.industry}</span>
                <h2>{brandDetail.brand.name}</h2>
              </div>
              <button className="iconButton" onClick={() => setSelectedPageId(null)}><X size={20} /></button>
            </div>
            <div className="detailTable">
              {[
                ['Active ads', String(brandDetail.brand.ads)],
                ['Total seen', String(brandDetail.brand.total_ads)],
                ['Max variants', `×${brandDetail.brand.variants}`],
                ['COD adoption', `${brandDetail.brand.cod_pct}%`],
                ['WhatsApp rate', `${brandDetail.brand.whatsapp_pct}%`],
                ['Median PKR', brandDetail.brand.median_price],
                ['FB Page likes', brandDetail.brand.page_like_count?.toLocaleString() ?? '—'],
              ].map(([k, v]) => (
                <div key={k}><span>{k}</span><b>{v}</b></div>
              ))}
            </div>
            <section>
              <label>TRACKED CREATIVES ({brandDetail.ads.length})</label>
              <div className="miniAdList">
                {brandDetail.ads.slice(0, 10).map((a) => (
                  <div className="miniAd" key={a.ad_archive_id}>
                    <small>
                      {a.is_active ? 'ACTIVE' : 'ENDED'} · {a.days_active ?? 1}d · ×{a.collation_count} · {a.media_type.toUpperCase()}
                    </small>
                    <p dir="auto">{a.ad_copy.slice(0, 180)}{a.ad_copy.length > 180 ? '...' : ''}</p>
                    <small>{formatPkrClient(a.price_pkr)} · {a.primary_cta}</small>
                  </div>
                ))}
              </div>
            </section>
          </aside>
        </>
      )}
    </>
  )
}

function Lab({
  globalIndustry,
  isOwner,
  onOpenLogin,
}: {
  globalIndustry: string
  isOwner: boolean
  onOpenLogin: () => void
}) {
  const [tab, setTab] = useState<'grade' | 'brief'>('grade')
  const [industry, setIndustry] = useState(globalIndustry === 'all' ? 'fashion' : globalIndustry)
  const [copy, setCopy] = useState(
    'Sardi ka perfect look ab sirf Rs. 2,999 mein. Premium winter khaddar, nationwide Cash on Delivery aur free delivery all Pakistan. Stock limited hai—abhi WhatsApp par order karein.',
  )
  const [pricePkr, setPricePkr] = useState('2999')
  const [hasCod, setHasCod] = useState(true)
  const [hasWhatsapp, setHasWhatsapp] = useState(true)
  const [grade, setGrade] = useState<GradeResponse | null>(null)
  const [grading, setGrading] = useState(false)

  const [focusNote, setFocusNote] = useState('')
  const [briefRes, setBriefRes] = useState<BriefResponse | null>(null)
  const [generating, setGenerating] = useState(false)
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const runGrade = async () => {
    setGrading(true)
    setError(null)
    try {
      const res = await apiGradeCopy({
        ad_copy: copy,
        industry,
        price_pkr: pricePkr,
        has_cod: hasCod,
        has_whatsapp: hasWhatsapp,
      })
      setGrade(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Grading failed')
    } finally {
      setGrading(false)
    }
  }

  const runBrief = async (forceRefresh = false) => {
    setGenerating(true)
    setError(null)
    try {
      const res = await apiGenerateBrief({
        industry,
        focus_note: isOwner ? focusNote : '',
        force_refresh: isOwner ? forceRefresh : false,
      })
      setBriefRes(res)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Brief generation failed')
    } finally {
      setGenerating(false)
    }
  }

  useEffect(() => {
    if (tab === 'brief' && !generating) {
      runBrief(false)
    }
  }, [tab, industry])

  const scorePct = grade?.score ?? 0
  const ringBg = `conic-gradient(var(--yellow) ${scorePct}%, #27385f 0)`

  return (
    <>
      <PageIntro
        eyebrow="Creative workshop"
        title="Turn market evidence into better ads."
        copy="Grade your draft copy against live Pakistani winners or generate a Gemini 2.5 Flash tactical brief."
      />
      <div className="labTabs">
        <button className={tab === 'grade' ? 'selected' : ''} onClick={() => setTab('grade')}>
          <Gauge size={16} /> Ad copy grader
        </button>
        <button className={tab === 'brief' ? 'selected' : ''} onClick={() => setTab('brief')}>
          <Sparkles size={16} /> AI strategy playbook
        </button>
      </div>

      {error && <div className="statusNotice"><span>{error}</span></div>}

      {tab === 'grade' ? (
        <section className="labGrid">
          <article className="editor panel">
            <label>YOUR AD COPY (ENGLISH / ROMAN-URDU / URDU)</label>
            <textarea value={copy} onChange={(e) => setCopy(e.target.value)} dir="auto" />
            <div className="formRow">
              <label>
                INDUSTRY
                <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
                  {CANONICAL_INDUSTRIES.filter((i) => i.slug !== 'all').map((i) => (
                    <option key={i.slug} value={i.slug}>{i.label}</option>
                  ))}
                </select>
              </label>
              <label>
                PRICE (PKR)
                <input value={pricePkr} onChange={(e) => setPricePkr(e.target.value)} placeholder="e.g. 2999" />
              </label>
            </div>
            <div className="checks">
              <button type="button" className={hasCod ? 'on' : ''} onClick={() => setHasCod(!hasCod)}>
                <Check size={13} /> COD
              </button>
              <button type="button" className={hasWhatsapp ? 'on' : ''} onClick={() => setHasWhatsapp(!hasWhatsapp)}>
                <Check size={13} /> WhatsApp
              </button>
            </div>
            <button className="primaryButton full" disabled={grading} onClick={runGrade}>
              <Zap size={15} /> {grading ? 'Scoring against live DB...' : 'Score against winners'}
            </button>
          </article>

          <article className="scoreCard">
            <div className="scoreRing" style={{ background: ringBg }}>
              <div>
                <strong>{grade ? grade.score : '—'}</strong>
                <span>/ 100</span>
              </div>
            </div>
            <h2>{grade ? grade.tier : 'Ready to benchmark'}</h2>
            <p>
              {grade
                ? `Statistical Benchmark v1 · ${grade.survivor_sample} verified 30d+ survivors`
                : 'Click "Score against winners" to benchmark against live Supabase ads'}
            </p>
            <div className="recommendations">
              <h3>How to beat market winners</h3>
              {(grade?.recommendations ?? []).map((rec) => (
                <div key={rec.text} className={rec.done ? 'done' : ''}>
                  <span>{rec.done ? <Check size={14} /> : <ArrowRight size={14} />}</span>
                  {rec.text}
                </div>
              ))}
            </div>
          </article>
        </section>
      ) : (
        <section className="playbook">
          <div className="playControls">
            <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
              {CANONICAL_INDUSTRIES.filter((i) => i.slug !== 'all').map((i) => (
                <option key={i.slug} value={i.slug}>{i.label}</option>
              ))}
            </select>
            <input
              value={isOwner ? focusNote : ''}
              disabled={!isOwner}
              onChange={(e) => setFocusNote(e.target.value)}
              placeholder={
                isOwner
                  ? 'Optional focus (e.g. Unstitched winter khaddar Rs. 2,999)'
                  : 'Owner sign-in unlocks custom product focus & manual refresh'
              }
            />
            {isOwner ? (
              <button className="primaryButton" disabled={generating} onClick={() => runBrief(true)}>
                <RefreshCw size={14} /> {generating ? 'Synthesizing...' : 'Generate brief'}
              </button>
            ) : (
              <button type="button" className="legalBackBtn" onClick={onOpenLogin}>
                <Lock size={14} /> Owner sign in
              </button>
            )}
          </div>

          {briefRes ? (
            <>
              <div className="playHead">
                <div>
                  <span className="sectionNumber">GEMINI 2.5 FLASH · TACTICAL BRIEF</span>
                  <h2>{briefRes.brief.title}</h2>
                </div>
                <span>{briefRes.cached ? 'Cached' : 'Fresh'} · {formatRelativeTime(briefRes.generated_at)}</span>
              </div>
              <div className="playSections">
                <section>
                  <span>01</span>
                  <div>
                    <label>MARKET WHITESPACE</label>
                    <h3>{briefRes.brief.whitespace_headline}</h3>
                    <p>{briefRes.brief.whitespace_body}</p>
                  </div>
                </section>
                <section>
                  <span>02</span>
                  <div>
                    <label>RECOMMENDED ANGLE</label>
                    <h3>{briefRes.brief.angle_headline}</h3>
                    <p>{briefRes.brief.angle_body}</p>
                  </div>
                </section>
                <section>
                  <span>03</span>
                  <div>
                    <label>COPY-READY PAKISTANI HOOKS</label>
                    {briefRes.brief.suggested_hooks.map((hook, idx) => (
                      <div className="hookQuoteBox" key={idx}>
                        <blockquote dir="auto">“{hook}”</blockquote>
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(hook)
                            setCopiedIdx(idx)
                            setTimeout(() => setCopiedIdx(null), 1500)
                          }}
                        >
                          <Clipboard size={13} /> {copiedIdx === idx ? 'Copied!' : 'Copy hook'}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
                <section>
                  <span>04</span>
                  <div>
                    <label>RECOMMENDED OFFER & FUNNEL</label>
                    <p>{briefRes.brief.offer_structure}</p>
                  </div>
                </section>
              </div>
              <div className="evidence">
                Grounded in {briefRes.evidence.total_ads} clean ads · {briefRes.evidence.cod_pct}% COD · {briefRes.evidence.whatsapp_pct}% WhatsApp · Median {briefRes.evidence.median_pkr}
              </div>
            </>
          ) : (
            <div className="emptyState">
              <strong>{generating ? 'Synthesizing tactical playbook with Gemini 2.5 Flash...' : 'Click Generate brief to build a live playbook'}</strong>
            </div>
          )}
        </section>
      )}
    </>
  )
}

function PipelinePage() {
  const [data, setData] = useState<PipelineResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    apiGetPipeline()
      .then((res) => { if (alive) setData(res) })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : 'Failed to load pipeline status') })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
  }, [])

  const growthVals = useMemo(() => (data?.daily_growth ?? []).map((d) => d.tracked_ads), [data])
  const maxRej = Math.max(1, ...(data?.rejection_breakdown ?? []).map((r) => r.pct))

  return (
    <>
      <PageIntro
        eyebrow="Data transparency"
        title="The signal is only as good as the filter."
        copy="A live audit of headless Meta GraphQL ingestion, SHA-256 deduplication, and Pakistan quality gates."
      />
      {error && <div className="statusNotice"><span>{error}</span></div>}

      <section className="healthBanner">
        <span className="healthIcon"><Activity size={22} /></span>
        <div>
          <span>AUTOMATED INGESTION (GITHUB ACTIONS · 8H CRON)</span>
          <h2>{data?.last_run?.status === 'failed' ? 'Last run needs attention' : 'All systems healthy'}</h2>
        </div>
        <dl>
          <div><dt>LAST RUN</dt><dd>{formatRelativeTime(data?.last_run?.finished_at ?? data?.last_run?.started_at ?? null)}</dd></div>
          <div><dt>CLEAN ADS</dt><dd>{(data?.total_clean_ads ?? 0).toLocaleString()}</dd></div>
          <div><dt>ACCEPTANCE</dt><dd>{data?.acceptance_rate_pct ?? 0}%</dd></div>
        </dl>
      </section>

      <section className="mainGrid">
        <article className="panel chartPanel">
          <div className="panelHead">
            <div><span className="sectionNumber">DATABASE</span><h2>Clean dataset growth</h2></div>
            <b className="bigStat">{(data?.total_clean_ads ?? 0).toLocaleString()}</b>
          </div>
          <TrendSvg values={growthVals} />
        </article>
        <article className="panel metricPanel">
          <div className="panelHead">
            <div><span className="sectionNumber">QUALITY GATES</span><h2>Rejected noise</h2></div>
          </div>
          <div className="barList rejection">
            {(data?.rejection_breakdown ?? []).map((r) => (
              <div key={r.label}>
                <span>{r.label}</span>
                <div><i style={{ width: `${(r.pct / maxRej) * 100}%` }} /></div>
                <b>{r.pct}%</b>
              </div>
            ))}
          </div>
        </article>
      </section>

      <div className="tableWrap runs">
        <div className="tableTitle"><h2>Recent scheduled runs</h2><span>GitHub Actions</span></div>
        <table>
          <thead>
            <tr>
              {['Run time', 'Industries', 'Intercepted', 'Accepted', 'New', 'Updated', 'Rejected', 'Status'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8}>Loading scrape_runs from Supabase...</td></tr>
            ) : (data?.recent_runs ?? []).length === 0 ? (
              <tr><td colSpan={8}>No ingestion runs logged yet.</td></tr>
            ) : (
              data!.recent_runs.map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.started_at).toLocaleString('en-PK', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                  <td>{r.industries_targeted.length >= 7 ? 'All 8' : r.industries_targeted.join(', ')}</td>
                  <td>{r.raw_intercepted}</td>
                  <td>{r.accepted_count}</td>
                  <td>{r.inserted_new}</td>
                  <td>{r.updated_existing}</td>
                  <td>{r.rejected_count}</td>
                  <td>
                    <span className={`momentum ${r.status === 'partial' ? 'partial' : ''}`}>
                      {r.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}

export default function App() {
  const [page, setPageState] = useState<Page>(getInitialPage)
  const [menu, setMenu] = useState(false)
  const [globalIndustry, setGlobalIndustry] = useState('all')
  const [selectedBrandId, setSelectedBrandId] = useState<string | null>(null)
  const [syncText, setSyncText] = useState('Connecting...')
  const [seasonLabel, setSeasonLabel] = useState('Live PK market')
  const [isOwner, setIsOwner] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)

  useEffect(() => {
    apiGetAuth()
      .then((res) => setIsOwner(Boolean(res.authenticated)))
      .catch(() => setIsOwner(false))
  }, [])

  const handleLogout = async () => {
    try {
      await apiOwnerLogout()
    } finally {
      setIsOwner(false)
    }
  }

  const setPage = (next: Page) => {
    setPageState(next)
    if (typeof window !== 'undefined') {
      const targetPath = next === 'privacy' ? '/privacy' : next === 'terms' ? '/terms' : '/'
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath)
      }
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  useEffect(() => {
    const onPop = () => setPageState(getInitialPage())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const titles: Record<Page, string> = {
    pulse: 'Market pulse',
    explorer: 'Ad explorer',
    patterns: 'Winning patterns',
    brands: 'Brands',
    lab: 'Ad copy lab',
    pipeline: 'Pipeline health',
    privacy: 'Privacy policy',
    terms: 'Terms of service',
  }

  return (
    <div className="app">
      <Sidebar
        page={page}
        setPage={setPage}
        open={menu}
        close={() => setMenu(false)}
        syncText={syncText}
        seasonLabel={seasonLabel}
        isOwner={isOwner}
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={handleLogout}
      />
      <OwnerLoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={() => setIsOwner(true)}
      />
      <div className="workspace">
        <Header
          title={titles[page]}
          menu={() => setMenu(true)}
          globalIndustry={globalIndustry}
          setGlobalIndustry={setGlobalIndustry}
          onQuickSearch={() => setPage('explorer')}
        />
        <main>
          {page === 'pulse' && (
            <Pulse
              globalIndustry={globalIndustry}
              onOpenExplorer={() => setPage('explorer')}
              onSelectBrand={(pid) => { setSelectedBrandId(pid); setPage('brands') }}
              onMetaUpdate={(s, season) => { setSyncText(s); setSeasonLabel(season) }}
            />
          )}
          {page === 'explorer' && (
            <Explorer
              globalIndustry={globalIndustry}
              isOwner={isOwner}
              onOpenLogin={() => setLoginOpen(true)}
            />
          )}
          {page === 'patterns' && <Patterns globalIndustry={globalIndustry} />}
          {page === 'brands' && (
            <BrandsPage
              globalIndustry={globalIndustry}
              selectedPageId={selectedBrandId}
              setSelectedPageId={setSelectedBrandId}
              isOwner={isOwner}
              onOpenLogin={() => setLoginOpen(true)}
            />
          )}
          {page === 'lab' && (
            <Lab
              globalIndustry={globalIndustry}
              isOwner={isOwner}
              onOpenLogin={() => setLoginOpen(true)}
            />
          )}
          {page === 'pipeline' && <PipelinePage />}
          {page === 'privacy' && <PrivacyPolicyPage onBack={() => setPage('pulse')} />}
          {page === 'terms' && <TermsOfServicePage onBack={() => setPage('pulse')} />}
          <footer className="appFooter">
            <span>AdLens PK · Independent Pakistani Ad Intelligence · MIT License</span>
            <div className="footerLinks">
              <a
                href="/privacy"
                onClick={(e) => { e.preventDefault(); setPage('privacy') }}
              >
                Privacy Policy
              </a>
              <span>·</span>
              <a
                href="/terms"
                onClick={(e) => { e.preventDefault(); setPage('terms') }}
              >
                Terms of Service
              </a>
            </div>
          </footer>
        </main>
      </div>
    </div>
  )
}
