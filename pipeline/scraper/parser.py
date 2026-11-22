"""Parses Meta Ad Library GraphQL / SSR JSON payloads into RawMetaAd models."""

from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from pipeline.config import IndustrySlug, MediaType
from pipeline.schemas import RawMetaAd

_TEMPLATE_RE = re.compile(r"\{\{[^}]+\}\}")

_FORMAT_MAP: Dict[str, MediaType] = {
    "IMAGE": "image",
    "VIDEO": "video",
    "CAROUSEL": "carousel",
    "MULTI_IMAGES": "carousel",
    "DPA": "dpa",
    "DCO": "dco",
}


def parse_json_stream(text: str) -> List[Any]:
    """Decode single JSON, 'for (;;);'-prefixed JSON, or newline-delimited Meta GraphQL streams."""
    cleaned = text.strip()
    if cleaned.startswith("for (;;);"):
        cleaned = cleaned[len("for (;;);"):].strip()
    if not cleaned:
        return []

    try:
        return [json.loads(cleaned)]
    except json.JSONDecodeError:
        pass

    objects: List[Any] = []
    for line in cleaned.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            objects.append(json.loads(line))
        except json.JSONDecodeError:
            continue
    return objects


def find_ad_nodes(obj: Any, found: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    """Recursively locate Meta Ad Library ad dicts containing ad_archive_id + snapshot."""
    if found is None:
        found = []

    if isinstance(obj, dict):
        has_id = "ad_archive_id" in obj or "adArchiveID" in obj
        has_payload = "snapshot" in obj or "page_name" in obj or "pageName" in obj
        if has_id and has_payload:
            found.append(obj)
            return found
        for val in obj.values():
            find_ad_nodes(val, found)
    elif isinstance(obj, list):
        for item in obj:
            find_ad_nodes(item, found)

    return found


def _epoch_to_utc(value: Any) -> Optional[datetime]:
    if value is None:
        return None
    if isinstance(value, (int, float)) and value > 1_000_000_000:
        try:
            return datetime.fromtimestamp(float(value), tz=timezone.utc)
        except (ValueError, OSError, OverflowError):
            return None
    if isinstance(value, str) and value.isdigit() and len(value) >= 10:
        try:
            return datetime.fromtimestamp(float(value), tz=timezone.utc)
        except (ValueError, OSError, OverflowError):
            return None
    return None


def _clean_text(val: Any) -> str:
    if not isinstance(val, str):
        return ""
    return val.replace("\u200b", "").replace("\u200c", "").replace("\u200d", "").strip()


def _has_template_placeholder(val: str) -> bool:
    return bool(_TEMPLATE_RE.search(val))


def _extract_thumbnail(snap: Dict[str, Any]) -> Optional[str]:
    for img in snap.get("images") or []:
        if isinstance(img, dict):
            url = img.get("resized_image_url") or img.get("original_image_url")
            if url:
                return str(url)
    for vid in snap.get("videos") or []:
        if isinstance(vid, dict):
            url = vid.get("video_preview_image_url")
            if url:
                return str(url)
    for card in snap.get("cards") or []:
        if isinstance(card, dict):
            url = (
                card.get("resized_image_url")
                or card.get("original_image_url")
                or card.get("video_preview_image_url")
            )
            if url:
                return str(url)
    return None


def parse_graphql_ad_node(
    node: Dict[str, Any],
    search_query: str = "",
    seed_industry: IndustrySlug = "general",
    extraction_source: str = "graphql",
) -> Optional[RawMetaAd]:
    """Convert a single raw Meta GraphQL ad node into a typed RawMetaAd."""
    ad_archive_id = str(node.get("ad_archive_id") or node.get("adArchiveID") or "").strip()
    if not ad_archive_id:
        return None

    snap = node.get("snapshot")
    if not isinstance(snap, dict):
        snap = {}

    page_id = str(node.get("page_id") or snap.get("page_id") or "").strip()
    page_name = _clean_text(node.get("page_name") or snap.get("page_name") or "")
    if not page_id or not page_name:
        return None

    # Extract body text cleanly, handling DPA/carousel cards & {{product.*}} templates
    raw_body = snap.get("body")
    body_text = _clean_text(raw_body.get("text") if isinstance(raw_body, dict) else raw_body)
    cards = snap.get("cards") if isinstance(snap.get("cards"), list) else []

    if (not body_text or _has_template_placeholder(body_text)) and cards:
        for card in cards:
            if isinstance(card, dict):
                c_body = _clean_text(card.get("body"))
                if c_body and not _has_template_placeholder(c_body):
                    body_text = c_body
                    break

    # Extract headline cleanly, falling back to first non-template card title
    headline = _clean_text(snap.get("title"))
    if (not headline or _has_template_placeholder(headline)) and cards:
        for card in cards:
            if isinstance(card, dict):
                c_title = _clean_text(card.get("title"))
                if c_title and not _has_template_placeholder(c_title):
                    headline = c_title
                    break
    if _has_template_placeholder(headline):
        headline = ""

    # Clean link description & caption
    link_description = _clean_text(snap.get("link_description"))
    if (not link_description or _has_template_placeholder(link_description)) and cards:
        for card in cards:
            if isinstance(card, dict):
                c_desc = _clean_text(card.get("link_description"))
                if c_desc and not _has_template_placeholder(c_desc):
                    link_description = c_desc
                    break
    if _has_template_placeholder(link_description):
        link_description = ""

    caption = _clean_text(snap.get("caption"))
    cta_type = _clean_text(snap.get("cta_type")) or None
    cta_text = _clean_text(snap.get("cta_text")) or None
    link_url = _clean_text(snap.get("link_url")) or None

    # Pull missing CTA / link from first card when top-level snapshot omits them
    if cards and isinstance(cards[0], dict):
        first_card = cards[0]
        cta_type = cta_type or (_clean_text(first_card.get("cta_type")) or None)
        cta_text = cta_text or (_clean_text(first_card.get("cta_text")) or None)
        link_url = link_url or (_clean_text(first_card.get("link_url")) or None)

    fmt_raw = _clean_text(snap.get("display_format")).upper()
    media_type: MediaType = _FORMAT_MAP.get(fmt_raw, "unknown")
    if media_type == "unknown":
        if snap.get("videos"):
            media_type = "video"
        elif len(cards) > 1:
            media_type = "carousel"
        elif snap.get("images"):
            media_type = "image"

    raw_cats = snap.get("page_categories")
    page_categories = [
        _clean_text(c) for c in (raw_cats if isinstance(raw_cats, list) else []) if _clean_text(c)
    ]

    like_count_raw = snap.get("page_like_count")
    page_like_count = int(like_count_raw) if isinstance(like_count_raw, (int, float)) else None

    raw_plats = node.get("publisher_platform")
    publisher_platforms = [
        str(p).strip().lower()
        for p in (raw_plats if isinstance(raw_plats, list) else [])
        if str(p).strip()
    ]

    collation_raw = node.get("collation_count")
    collation_count = max(1, int(collation_raw)) if isinstance(collation_raw, (int, float)) else 1

    # State media / political / EU transparency flags
    state_media = node.get("state_media_run_label")
    state_media_str = _clean_text(state_media) if isinstance(state_media, str) else None
    disclaimer = snap.get("disclaimer_label") or snap.get("byline")
    disclaimer_str = _clean_text(disclaimer) if isinstance(disclaimer, str) and _clean_text(disclaimer) else None

    is_active = bool(node.get("is_active", True))
    start_date = _epoch_to_utc(node.get("start_date"))
    end_date = _epoch_to_utc(node.get("end_date"))

    return RawMetaAd(
        ad_archive_id=ad_archive_id,
        page_id=page_id,
        page_name=page_name,
        page_url=_clean_text(snap.get("page_profile_uri")) or None,
        page_categories=page_categories,
        page_like_count=page_like_count,
        body_text=body_text,
        headline=headline or None,
        caption=caption or None,
        link_description=link_description or None,
        cta_type=cta_type,
        cta_text=cta_text,
        link_url=link_url,
        media_type=media_type,
        media_thumb_url=_extract_thumbnail(snap),
        publisher_platforms=publisher_platforms,
        is_active=is_active,
        start_date=start_date,
        end_date=end_date,
        collation_count=collation_count,
        is_aaa_eligible=bool(node.get("is_aaa_eligible", False)),
        state_media_run_label=state_media_str,
        disclaimer_label=disclaimer_str,
        currency=_clean_text(node.get("currency")) or None,
        search_query=search_query,
        seed_industry=seed_industry,
        extraction_source=extraction_source,  # type: ignore[arg-type]
    )
