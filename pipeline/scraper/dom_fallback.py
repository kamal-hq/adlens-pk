"""Strict card-root DOM fallback used ONLY if Meta alters GraphQL payload keys.

Obeys rule.md: NEVER iterates all <div> elements on the page. Locates only the
minimal ancestor card containing a unique 'Library ID: <digits>' span.
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from typing import List

from pipeline.config import IndustrySlug
from pipeline.schemas import RawMetaAd

logger = logging.getLogger(__name__)

_DOM_FALLBACK_JS = """() => {
    const spans = Array.from(document.querySelectorAll('span'));
    const seenIds = new Set();
    const cards = [];

    for (const span of spans) {
        const txt = (span.innerText || '').trim();
        const m = txt.match(/^Library ID:\\s*(\\d{10,25})$/);
        if (!m) continue;
        const adId = m[1];
        if (seenIds.has(adId)) continue;

        // Walk up to the smallest container that holds both the Library ID and an advertiser link
        let root = span.parentElement;
        let depth = 0;
        let matched = null;
        while (root && depth < 10) {
            const fullText = (root.innerText || '').trim();
            const links = root.querySelectorAll('a[href*="facebook.com"]');
            if (links.length > 0 && fullText.length >= 80 && fullText.length <= 4500) {
                // Ensure we did not walk up to a multi-card grid wrapper
                const idMatches = fullText.match(/Library ID:\\s*\\d{10,25}/g) || [];
                if (idMatches.length === 1) {
                    matched = root;
                } else if (idMatches.length > 1) {
                    break;
                }
            }
            root = root.parentElement;
            depth += 1;
        }
        if (!matched) continue;
        seenIds.add(adId);

        let pageName = '';
        let pageUrl = '';
        for (const a of matched.querySelectorAll('a[href*="facebook.com"]')) {
            const label = (a.innerText || '').trim();
            if (label && label.length >= 2 && label.length <= 70 && !label.includes('\\n')) {
                pageName = label;
                pageUrl = a.href || '';
                break;
            }
        }
        cards.push({
            ad_archive_id: adId,
            page_name: pageName,
            page_url: pageUrl,
            raw_text: (matched.innerText || '').trim(),
        });
    }
    return cards;
}"""


def _parse_start_date(raw_text: str) -> datetime | None:
    m = re.search(r"Started running on\s+(\d{1,2}\s+\w+\s+\d{4})", raw_text, re.IGNORECASE)
    if not m:
        return None
    for fmt in ("%d %b %Y", "%d %B %Y"):
        try:
            return datetime.strptime(m.group(1), fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


async def extract_dom_fallback_ads(
    page,
    search_query: str = "",
    seed_industry: IndustrySlug = "general",
) -> List[RawMetaAd]:
    """Strict Library-ID-anchored fallback extraction."""
    try:
        raw_cards = await page.evaluate(_DOM_FALLBACK_JS)
    except Exception as exc:
        logger.warning("DOM fallback evaluation failed: %s", exc)
        return []

    results: List[RawMetaAd] = []
    for item in raw_cards or []:
        ad_id = str(item.get("ad_archive_id") or "").strip()
        page_name = str(item.get("page_name") or "").strip()
        raw_text = str(item.get("raw_text") or "").strip()
        if not ad_id or not page_name or not raw_text:
            continue

        # Strip header lines before "Sponsored" to isolate clean copy
        body_text = raw_text
        if "Sponsored" in raw_text:
            body_text = raw_text.split("Sponsored", 1)[1].strip()

        results.append(
            RawMetaAd(
                ad_archive_id=ad_id,
                page_id=f"dom_{ad_id}",
                page_name=page_name,
                page_url=item.get("page_url") or None,
                body_text=body_text,
                is_active="Inactive" not in raw_text[:120],
                start_date=_parse_start_date(raw_text),
                search_query=search_query,
                seed_industry=seed_industry,
                extraction_source="dom_fallback",
            )
        )
    return results
