import { ArrowLeft, Mail, ShieldCheck, FileText } from 'lucide-react'

const CONTACT_EMAIL = 'muhammad.kamal.hq@gmail.com'
const EFFECTIVE_DATE = 'November 27, 2026'

export function PrivacyPolicyPage({ onBack }: { onBack: () => void }) {
  return (
    <div className="legalWrap">
      <div className="pageIntro">
        <div>
          <span className="eyebrow">Compliance & data transparency</span>
          <h1>Privacy Policy</h1>
          <p>
            Effective {EFFECTIVE_DATE} · Plain-English disclosure of exactly what AdLens PK processes,
            stores, and never collects.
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
            <strong>No accounts, no tracking cookies, no third-party analytics.</strong> AdLens PK is a
            public read-only market intelligence tool.
          </span>
        </div>

        <section>
          <span className="sectionNumber">01 / WHAT DATA WE COLLECT FROM VISITORS</span>
          <h2>Minimal & ephemeral by design</h2>
          <p>
            AdLens PK does not require user registration, does not provide user login, does not set
            advertising or analytics cookies, and does not store data in browser <code>localStorage</code>{' '}
            or <code>sessionStorage</code>.
          </p>
          <ul>
            <li>
              <strong>Ad Copy Grader inputs:</strong> Draft ad copy, industry selection, and optional PKR
              price submitted to <code>/api/lab?action=grade</code> are evaluated transiently in server
              memory and are <strong>not stored</strong> in our database or shared with third-party AI
              providers.
            </li>
            <li>
              <strong>AI Strategy Playbook inputs:</strong> If you optionally enter a custom product focus
              note in <code>/api/lab?action=brief</code>, that text is transmitted to the{' '}
              <strong>Google Gemini API</strong> to generate your response. Custom focus notes are{' '}
              <strong>not saved</strong> to our shared database cache. Please do not enter confidential
              business secrets or personal data into free-text fields.
            </li>
            <li>
              <strong>Standard network metadata:</strong> Like any web service, basic request metadata (IP
              address, browser user-agent, requested URL) is transiently handled by our hosting and asset
              providers listed below.
            </li>
          </ul>
        </section>

        <section>
          <span className="sectionNumber">02 / PUBLIC ADVERTISING DATA INDEXED</span>
          <h2>Public Meta Ad Library records</h2>
          <p>
            AdLens PK periodically indexes publicly available advertising disclosures targeting Pakistan
            from the public Meta Ad Library (brand page name, page ID, active status, run duration,
            ad copy, media format, and commercial mechanics such as PKR pricing, COD, and WhatsApp CTA
            availability).
          </p>
          <p>
            Where an advertiser publicly embeds a Pakistani WhatsApp or business phone number inside their
            public ad copy, AdLens PK may extract and display that number as part of market funnel
            intelligence. If you are a business owner or sole proprietor and want a specific ad record or
            phone number removed or corrected, email us and we will remove it promptly.
          </p>
        </section>

        <section>
          <span className="sectionNumber">03 / THIRD-PARTY PROCESSORS & EXTERNAL REQUESTS</span>
          <h2>Services actually used by this application</h2>
          <ul>
            <li>
              <strong>Vercel Inc.</strong> — hosts the web application and server-side API functions
              (processes standard HTTP request logs).
            </li>
            <li>
              <strong>Supabase Inc.</strong> — hosts the PostgreSQL database storing indexed public ad
              records and shared industry playbook caches.
            </li>
            <li>
              <strong>Google LLC (Gemini API &amp; Google Fonts)</strong> — processes server-side AI
              Strategy Playbook prompts (when invoked) and serves the <code>DM Sans</code> and{' '}
              <code>JetBrains Mono</code> web fonts directly to your browser.
            </li>
            <li>
              <strong>Meta Platforms CDN (<code>fbcdn.net</code>)</strong> — when ad creative previews are
              displayed, your browser loads the public thumbnail image directly from Meta&apos;s CDN with{' '}
              <code>referrerPolicy=&quot;no-referrer&quot;</code>.
            </li>
            <li>
              <strong>GitHub Inc. (GitHub Actions)</strong> — executes scheduled public-ad indexing runs.
            </li>
          </ul>
        </section>

        <section>
          <span className="sectionNumber">04 / RETENTION, CHILDREN &amp; YOUR RIGHTS</span>
          <h2>Retention &amp; removal requests</h2>
          <p>
            Public ad records and daily snapshots are retained longitudinally to measure Pakistani market
            trends over time. Shared industry-level AI playbooks (containing no user-submitted notes) are
            cached for up to 6 hours to reduce API calls. AdLens PK is a business intelligence tool and is
            not directed at children under 13 (or 16 where applicable).
          </p>
          <p>
            You may request access, correction, or removal of any publicly indexed contact detail or
            advertiser listing by contacting:{' '}
            <a className="legalLink" href={`mailto:${CONTACT_EMAIL}`}>
              <Mail size={13} /> {CONTACT_EMAIL}
            </a>
          </p>
        </section>

        <div className="legalDisclaimer">
          Note: This Privacy Policy is a good-faith disclosure template tailored to AdLens PK&apos;s actual
          codebase and is not formal legal advice.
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
            <strong>Independent research project.</strong> AdLens PK is not affiliated with, endorsed by,
            or sponsored by Meta Platforms, Inc., Facebook, Instagram, WhatsApp, or Google LLC.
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
              AI playbook generation endpoints).
            </li>
            <li>
              Use extracted advertiser contact details (such as public WhatsApp numbers) for unsolicited
              spam, harassment, or unlawful outreach.
            </li>
            <li>
              Submit personal data, regulated information, or confidential third-party secrets into the
              Ad Copy Lab tools.
            </li>
          </ul>
        </section>

        <section>
          <span className="sectionNumber">02 / INTELLECTUAL PROPERTY &amp; TAKEDOWN</span>
          <h2>Third-party ad creatives &amp; open-source code</h2>
          <p>
            All third-party brand names, trademarks, ad copy, and creative thumbnails remain the property
            of their respective owners and are referenced strictly for informational market analysis. The
            AdLens PK application codebase is licensed under the MIT License (Copyright © 2026 Muhammad
            Kamal).
          </p>
          <p>
            If you believe any indexed listing infringes your rights or should be removed, contact{' '}
            <a className="legalLink" href={`mailto:${CONTACT_EMAIL}`}>
              <Mail size={13} /> {CONTACT_EMAIL}
            </a>{' '}
            with the relevant Ad ID or brand name.
          </p>
        </section>

        <section>
          <span className="sectionNumber">03 / NO WARRANTY (&quot;AS-IS&quot;) &amp; LIMITATION OF LIABILITY</span>
          <h2>Informational insights, not guaranteed ROI</h2>
          <p>
            AdLens PK is provided on an <strong>&quot;AS IS&quot; and &quot;AS AVAILABLE&quot;</strong>{' '}
            basis without warranties of any kind, express or implied. Statistical benchmarks, survival
            durations, PKR price bands, copy scores, and AI-generated strategy briefs are estimates based
            on sampled public ads and may be incomplete or delayed.
          </p>
          <p>
            You are solely responsible for your advertising spend, regulatory compliance, and campaign
            decisions. To the maximum extent permitted by applicable law, the project author shall not be
            liable for any indirect, incidental, or consequential damages arising from use of this
            service.
          </p>
        </section>

        <div className="legalDisclaimer">
          Note: These Terms of Service are a project template tailored to AdLens PK and do not constitute
          formal legal advice.
        </div>
      </article>
    </div>
  )
}
