"""Zero-garbage ingestion quality gate & deterministic SHA-256 deduplicator."""

from __future__ import annotations

import hashlib
import re
from typing import Dict, List, Set, Tuple

from pipeline.quality.pk_relevance import evaluate_pk_relevance, normalize_nfkc
from pipeline.schemas import GateDecision, RawMetaAd

_BAD_PAGE_NAMES = {
    "unknown",
    "video player",
    "sponsored",
    "ad library",
    "active",
    "inactive",
    "eu transparency",
    "play.google.com",
    "instagram.com",
    "facebook",
    "learn more",
    "shop now",
    "see ad details",
    "started running on",
    "this ad has multiple versions",
}

_UI_LEAK_PATTERNS = (
    "see summary details",
    "this ad has multiple versions",
    "library id:",
    "open drop-down",
    "this ad is not active for some audiences",
    "ads use this creative and text",
    "see more in the ad library",
)


def compute_content_hash(text: str) -> str:
    """Deterministic SHA-256 fingerprint on NFKC-normalized alphanumeric text.

    Obeys rule.md: NEVER uses Python's process-randomized hash().
    """
    norm = normalize_nfkc(text).lower()
    compact = re.sub(r"[^a-z0-9\u0600-\u06ff]+", "", norm)
    return hashlib.sha256(compact.encode("utf-8")).hexdigest()[:32]


def is_valid_page_name(page_name: str) -> bool:
    cleaned = normalize_nfkc(page_name).strip()
    if not cleaned or len(cleaned) < 2 or len(cleaned) > 85:
        return False
    if "\n" in cleaned or cleaned.isdigit():
        return False
    low = cleaned.lower()
    if low in _BAD_PAGE_NAMES:
        return False
    if low.startswith(("http://", "https://", "www.")):
        return False
    return True


def evaluate_ad_quality(
    ad: RawMetaAd,
    seen_ids: Set[str],
    seen_hashes: Set[str],
) -> GateDecision:
    """Validate a single RawMetaAd against all zero-garbage rules before enrichment."""
    ad_id = (ad.ad_archive_id or "").strip()
    if not ad_id or not (ad_id.isdigit() or ad_id.startswith("dom_")):
        return GateDecision(accepted=False, reason="invalid_ad_id")

    if ad_id in seen_ids:
        return GateDecision(accepted=False, reason="duplicate_ad_id")

    if not is_valid_page_name(ad.page_name):
        return GateDecision(accepted=False, reason="invalid_page_name")

    primary_copy = (ad.body_text or "").strip() or (ad.headline or "").strip()
    compact_len = len(re.sub(r"\s+", "", primary_copy))
    if compact_len < 20:
        return GateDecision(accepted=False, reason="copy_too_short")

    low_copy = normalize_nfkc(primary_copy).lower()
    if any(leak in low_copy for leak in _UI_LEAK_PATTERNS):
        return GateDecision(accepted=False, reason="ui_chrome_leak")

    content_hash = compute_content_hash(f"{ad.page_id}:{primary_copy[:300]}")
    if content_hash in seen_hashes:
        return GateDecision(accepted=False, reason="duplicate_content_hash", content_hash=content_hash)

    pk_ok, pk_reason, pk_score = evaluate_pk_relevance(ad)
    if not pk_ok:
        return GateDecision(
            accepted=False,
            reason=pk_reason or "non_pk_rejected",
            pk_confidence=pk_score,
            content_hash=content_hash,
        )

    seen_ids.add(ad_id)
    seen_hashes.add(content_hash)
    return GateDecision(
        accepted=True,
        reason=None,
        pk_confidence=pk_score,
        content_hash=content_hash,
    )


def filter_raw_ads(ads: List[RawMetaAd]) -> Tuple[List[Tuple[RawMetaAd, GateDecision]], Dict[str, int]]:
    """Run quality gate across a batch and return (accepted_pairs, rejection_breakdown)."""
    seen_ids: Set[str] = set()
    seen_hashes: Set[str] = set()
    accepted: List[Tuple[RawMetaAd, GateDecision]] = []
    rejections: Dict[str, int] = {}

    for ad in ads:
        decision = evaluate_ad_quality(ad, seen_ids, seen_hashes)
        if decision.accepted:
            accepted.append((ad, decision))
        else:
            reason = decision.reason or "unknown_rejection"
            rejections[reason] = rejections.get(reason, 0) + 1

    return accepted, rejections
