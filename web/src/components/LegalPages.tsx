import { ArrowLeft, Mail, ShieldCheck, FileText } from 'lucide-react'

const CONTACT_EMAIL = 'muhammad.kamal.hq@gmail.com'
const EFFECTIVE_DATE = 'November 28, 2026'

export function PrivacyPolicyPage({ onBack }: { onBack: () => void }) {
  return (
    <div className="legalWrap">
      <div className="pageIntro">
        <div>
          <span className="eyebrow">Compliance &amp; data transparency</span>
          <h1>Privacy Policy</h1>
          <p>
            Effective {EFFECTIVE_DATE} · Plain-English disclosure of exactly what AdLens PK scrapes,
            processes, stores, and never collects.
          </p>
        </div>
        <button className="legalBackBtn" onClick={onBack}>
          <ArrowLeft size={14} /> Back to Market Pulse
        </button>
      </div>

      <article className="panel legalCard">
        <div className="legalBanner">
          <ShieldCheck size={18} />
          <span>
            <strong>Independent project — not affiliated with or endorsed by Meta.</strong> AdLens PK
            requires no accounts, sets no tracking cookies, and runs no third-party analytics.
          </span>
        </div>

        <section>
          <span className="sectionNumber">01 / WHAT DATA WE COLLECT FROM VISITORS</span>
          <h2>Minimal &amp; ephemeral by design</h2>
          <p>
            AdLens PK does not require public registration, sets no advertising or analytics
            cookies for visitors, and does not write to browser <code>localStorage</code> or{' '}
            <code>sessionStorage</code>. Only the site owner can sign in via a single strictly-necessary{' '}
            <code>HttpOnly</code> session cookie (<code>adlens_owner_session</code>) to unlock full
            dataset pagination and AI prompt controls. Web fonts (<code>DM Sans</code> and{' '}
            <code>JetBrains Mono</code>) are self-hosted so your browser makes no third-party font requests.
          </p>
          <ul>
            <li>
              <strong>Ad Copy Grader inputs:</strong> Draft ad copy, industry selection, and optional PKR
              price submitted to <code>/api/lab?action=grade</code> are evaluated transiently in server
              memory and are <strong>not stored</strong> in our database or sent to third-party AI APIs.
            </li>
            <li>
              <strong>AI Strategy Playbook inputs:</strong> If you optionally enter a custom product focus
              note in <code>/api/lab?action=brief</code>, that text is transmitted to the{' '}
              <strong>Google Gemini API</strong> to generate your response. Custom focus notes are{' '}
              <strong>never saved</strong> to our shared database cache. Do not submit confidential
              business secrets or personal data into free-text fields.
            </li>
            <li>
              <strong>Standard network metadata:</strong> Basic HTTP request metadata (IP address,
              user-agent, requested path) is transiently processed by Vercel for hosting/rate-limiting and
              by Meta&apos;s CDN when your browser loads ad preview images.
            </li>
          </ul>
        </section>

        <section>
          <span className="sectionNumber">02 / DATA SOURCE — PUBLIC META AD LIBRARY SCRAPING</span>
          <h2>How Pakistani ad records are collected</h2>
          <p>
            AdLens PK is an independent research project and is{' '}
            <strong>not affiliated with, endorsed by, or sponsored by Meta Platforms, Inc.</strong>,
            Facebook, Instagram, or WhatsApp.
          </p>
          <p>
            Because Meta&apos;s official Ad Library API restricts commercial (non-political) ad access to
            the EU and UK and does not return standard commercial ads for Pakistan, AdLens PK collects
            publicly visible Pakistani ad listings by scraping public Meta Ad Library web pages
            (<code>facebook.com/ads/library/</code>) on a scheduled automated cadence via GitHub Actions.
            Indexed fields include brand page name, page ID, active status, run duration, ad copy, media
            format, and commercial signals (PKR pricing, Cash on Delivery, WhatsApp CTAs).
          </p>
          <p>
            Where an advertiser publicly places a Pakistani WhatsApp or phone number inside their
            public ad copy, AdLens PK stores the full value only in its private database for funnel
            detection and <strong>automatically masks the middle digits for all public visitors</strong>{' '}
            (for example, <code>+92 300 ****901</code>) across the Ad Detail Drawer, Brand Detail
            Drawer, public API responses, and any exports. If you are a business owner or sole
            proprietor and want a specific ad record or masked phone reference removed completely, email
            us and we will remove it promptly.
          </p>
        </section>

        <section>
          <span className="sectionNumber">03 / THIRD-PARTY PROCESSORS &amp; EXTERNAL REQUESTS</span>
          <h2>Services actually used by this application</h2>
          <ul>
            <li>
              <strong>Vercel Inc.</strong> — hosts the web application and server-side API functions
              (processes standard HTTP request metadata and firewall rate limits).
            </li>
            <li>
              <strong>Supabase Inc.</strong> — hosts the dedicated PostgreSQL database storing scraped
              public ad records, shared industry playbook caches, and daily AI usage counters.
            </li>
            <li>
              <strong>Google LLC (Gemini API)</strong> — processes server-side AI Strategy Playbook
              prompts when invoked via <code>/api/lab?action=brief</code>.
            </li>
            <li>
              <strong>Meta Platforms CDN (<code>fbcdn.net</code>)</strong> — when ad creative thumbnails
              are shown, your browser fetches the public preview image directly from Meta&apos;s CDN with{' '}
              <code>referrerPolicy=&quot;no-referrer&quot;</code>.
            </li>
            <li>
              <strong>GitHub Inc. (GitHub Actions)</strong> — runs scheduled automated scrapes of public
              Meta Ad Library pages.
            </li>
          </ul>
        </section>

        <section>
          <span className="sectionNumber">04 / RETENTION, CHILDREN &amp; REMOVAL REQUESTS</span>
          <h2>Retention &amp; opt-out channel</h2>
          <p>
            Scraped public ad records and daily snapshots are retained longitudinally to measure Pakistani
            market trends over time. Shared industry-level AI playbooks (containing no user-submitted
            notes) are cached for up to 6 hours. AdLens PK is a business intelligence tool and is not
            directed at children under 13 (or 16 where applicable).
          </p>
          <p>
            To request removal or correction of any indexed brand listing, ad creative, or phone number,
            contact:{' '}
            <a className="legalLink" href={`mailto:${CONTACT_EMAIL}`}>
              <Mail size={13} /> {CONTACT_EMAIL}
            </a>
          </p>
        </section>

        <div className="legalDisclaimer">
          Note: This Privacy Policy is a good-faith disclosure template tailored to AdLens PK&apos;s actual
          codebase and is not legal advice.
        </div>
      </article>
    </div>
  )
}

export function TermsOfServicePage({ onBack }: { onBack: () => void }) {
  return (
    <div className="legalWrap">
      <div className="pageIntro">
        <div>
          <span className="eyebrow">Usage terms &amp; disclaimers</span>
          <h1>Terms of Service</h1>
          <p>
            Effective {EFFECTIVE_DATE} · Clear ground rules for using AdLens PK&apos;s market intelligence
            dashboard and tools.
          </p>
        </div>
        <button className="legalBackBtn" onClick={onBack}>
          <ArrowLeft size={14} /> Back to Market Pulse
        </button>
      </div>

      <article className="panel legalCard">
        <div className="legalBanner">
          <FileText size={18} />
          <span>
            <strong>Not affiliated with or endorsed by Meta.</strong> AdLens PK is an independent research
            project and has no affiliation with Meta Platforms, Inc., Facebook, Instagram, WhatsApp, or
            Google LLC.
          </span>
        </div>

        <section>
          <span className="sectionNumber">01 / ACCEPTABLE USE</span>
          <h2>What you may and may not do</h2>
          <p>
            AdLens PK is provided for lawful competitive research, educational analysis, and marketing
            strategy benchmarking in Pakistan. You agree not to:
          </p>
          <ul>
            <li>
              Abuse, overload, or run automated scraping against AdLens PK&apos;s API endpoints (especially
              rate-limited AI playbook generation endpoints).
            </li>
            <li>
              Attempt to unmask, reverse, or use extracted advertiser contact details (such as masked
              public WhatsApp numbers) for unsolicited spam, harassment, or unlawful outreach.
            </li>
            <li>
              Submit personal data, regulated information, or confidential third-party secrets into the
              Ad Copy Lab tools.
            </li>
          </ul>
        </section>

        <section>
          <span className="sectionNumber">02 / DATA SOURCE, INTELLECTUAL PROPERTY &amp; TAKEDOWN</span>
          <h2>Scraped public listings &amp; open-source code</h2>
          <p>
            Ad records shown in AdLens PK are collected from publicly viewable Meta Ad Library web pages
            targeting Pakistan. All third-party brand names, trademarks, ad copy, and creative thumbnails
            remain the property of their respective owners and are referenced strictly for informational
            market analysis. The AdLens PK application code is licensed under the MIT License (Copyright ©
            2026 Muhammad Kamal).
          </p>
          <p>
            If you believe any indexed listing or phone number infringes your rights or should be removed,
            email{' '}
            <a className="legalLink" href={`mailto:${CONTACT_EMAIL}`}>
              <Mail size={13} /> {CONTACT_EMAIL}
            </a>{' '}
            with the relevant Ad ID or brand name for prompt removal.
          </p>
        </section>

        <section>
          <span className="sectionNumber">03 / NO WARRANTY (&quot;AS-IS&quot;) &amp; LIMITATION OF LIABILITY</span>
          <h2>Informational insights, not guaranteed ROI</h2>
          <p>
            AdLens PK is provided on an <strong>&quot;AS IS&quot; and &quot;AS AVAILABLE&quot;</strong>{' '}
            basis without warranties of any kind, express or implied. Because data is sampled from public
            web pages, coverage may be incomplete, delayed, or interrupted at any time. Statistical
            benchmarks, survival durations, PKR price bands, copy scores, and AI-generated playbooks are
            informational estimates only.
          </p>
          <p>
            You are solely responsible for your advertising spend, legal compliance, and campaign
            decisions. To the maximum extent permitted by applicable law, the project author shall not be
            liable for any indirect, incidental, or consequential damages arising from use of this
            service.
          </p>
        </section>

        <div className="legalDisclaimer">
          Note: These Terms of Service are a project template tailored to AdLens PK and do not constitute
          legal advice.
        </div>
      </article>
    </div>
  )
}
