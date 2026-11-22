"""Pure enrichment orchestrator: RawMetaAd[] -> (EnrichedAd[], rejection_breakdown)."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from pipeline.enrich.classifier import (
    classify_hook,
    classify_industry,
    detect_language,
    extract_raw_hook,
)
from pipeline.enrich.extractor import extract_commercial_signals
from pipeline.enrich.season_tagger import tag_season
from pipeline.quality.gate import filter_raw_ads
from pipeline.quality.pk_relevance import normalize_nfkc
from pipeline.schemas import EnrichedAd, RawMetaAd


def _normalize_brand_name(name: str) -> str:
    norm = normalize_nfkc(name).lower().strip()
    return re.sub(r"[^a-z0-9\u0600-\u06ff]+", "", norm)


def enrich_single_ad(
    ad: RawMetaAd,
    content_hash: str,
    pk_confidence: float,
    now: Optional[datetime] = None,
) -> EnrichedAd:
    ref_now = now or datetime.now(timezone.utc)
    ad_copy = (ad.body_text or "").strip() or (ad.headline or "").strip()
    signals = extract_commercial_signals(ad, now=ref_now)
    language = detect_language(f"{ad_copy} {ad.headline or ''}")
    raw_hook = extract_raw_hook(ad_copy)
    hook_type = classify_hook(ad_copy, ad.headline or "")
    industry = classify_industry(ad)
    season_tag = tag_season(ad.start_date or ref_now)

    return EnrichedAd(
        ad_archive_id=ad.ad_archive_id,
        page_id=ad.page_id,
        page_name=ad.page_name.strip(),
        normalized_page_name=_normalize_brand_name(ad.page_name),
        page_url=ad.page_url,
        page_categories=ad.page_categories,
        page_like_count=ad.page_like_count,
        content_hash=content_hash,
        industry=industry,
        ad_copy=ad_copy,
        headline=ad.headline,
        raw_hook=raw_hook,
        media_type=ad.media_type,
        media_thumb_url=ad.media_thumb_url,
        link_url=ad.link_url,
        cta_type=ad.cta_type,
        cta_text=ad.cta_text,
        primary_cta=signals["primary_cta"],
        publisher_platforms=ad.publisher_platforms,
        is_active=ad.is_active,
        start_date=ad.start_date,
        end_date=ad.end_date,
        days_active=signals["days_active"],
        collation_count=ad.collation_count,
        price_pkr=signals["price_pkr"],
        discount_pct=signals["discount_pct"],
        has_cod=signals["has_cod"],
        has_open_parcel=signals["has_open_parcel"],
        has_free_delivery=signals["has_free_delivery"],
        has_whatsapp=signals["has_whatsapp"],
        whatsapp_number=signals["whatsapp_number"],
        language=language,
        hook_type=hook_type,
        season_tag=season_tag,
        pk_confidence=pk_confidence,
        search_query=ad.search_query,
    )


def process_raw_ads(
    raw_ads: List[RawMetaAd],
    now: Optional[datetime] = None,
) -> Tuple[List[EnrichedAd], Dict[str, int]]:
    """Run quality gate + full Pakistani enrichment pipeline on raw ads."""
    accepted_pairs, rejections = filter_raw_ads(raw_ads)
    enriched = [
        enrich_single_ad(
            ad=raw_ad,
            content_hash=decision.content_hash,
            pk_confidence=decision.pk_confidence,
            now=now,
        )
        for raw_ad, decision in accepted_pairs
    ]
    return enriched, rejections
