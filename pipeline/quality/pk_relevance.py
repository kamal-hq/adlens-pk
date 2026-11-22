"""Pakistan relevance scoring & non-PK/spam blocker for the zero-garbage quality gate."""

from __future__ import annotations

import re
import unicodedata
from typing import Optional, Tuple

from pipeline.schemas import RawMetaAd

# Meta page categories that are almost never commercial Pakistani D2C / SME ads
_BLOCKED_PAGE_CATEGORIES = {
    "games/toys",
    "video game",
    "gaming video creator",
    "political organization",
    "politician",
    "political candidate",
    "government organization",
    "media/news company",
    "news & media website",
    "religious organization",
    "non-governmental organization (ngo)",
}

_PK_CITIES_RE = re.compile(
    r"\b(pakistan|karachi|lahore|islamabad|rawalpindi|faisalabad|multan|peshawar|"
    r"quetta|sialkot|gujranwala|sargodha|hyderabad|bahawalpur|abbottabad|"
    r"bahria\s*town|dha\s+(?:lahore|karachi|islamabad|multan|gujranwala|peshawar))\b",
    re.IGNORECASE,
)

_PK_PHONE_RE = re.compile(r"(?:\+92|0092|\b0)[\s\-]?3\d{2}[\s\-]?\d{3}[\s\-]?\d{4}\b")
_PK_PRICE_RE = re.compile(r"(?:\brs\.?\s*\d|\bpkr\s*\d|\b\d{3,6}\s*/-|\b\d[\d,]+\s*pkr\b|روپے)", re.IGNORECASE)
_PK_DOMAIN_RE = re.compile(r"\.[a-z0-9-]*\.?pk\b|\.com\.pk\b|\.pk(?:/|$|\s)", re.IGNORECASE)
_URDU_SCRIPT_RE = re.compile(r"[\u0600-\u06FF]")
_COD_RE = re.compile(r"\b(cash\s*on\s*delivery|cod|allow\s*to\s*open|open\s*parcel|payment\s*on\s*delivery)\b", re.IGNORECASE)
_ROMAN_URDU_MARKERS = {
    "karein", "karo", "bachat", "dastiyab", "muft", "kapray", "fauri", "mangwayen",
    "rabta", "khareedein", "chhoot", "behtareen", "asli", "sasta", "ghar", "baithe",
    "marla", "kanal", "zameen", "khaddar", "lawn", "kurti", "chappal", "peshawari",
    "biryani", "mithai", "mehndi", "shalwar", "kameez", "dupatta", "abhi", "sirf",
}

_FOREIGN_CURRENCY_RE = re.compile(r"(€|£|₹|\bKHR\b|\bEUR\b|\bGBP\b|\bINR\b|\bAUD\b|\bCAD\b|\bNGN\b|\bKES\b)")
_FOREIGN_SPAM_BRANDS = {
    "cgtn", "zalando", "shopee", "lazada", "interio by godrej", "godrej",
    "meta for developers", "kingdom of peace on earth", "temu",
}


def normalize_nfkc(text: str) -> str:
    """Normalize Unicode styled fonts (e.g. '𝗣𝗥𝗜𝗖𝗘 1750/-') to plain searchable text."""
    return unicodedata.normalize("NFKC", text or "")


def evaluate_pk_relevance(ad: RawMetaAd) -> Tuple[bool, Optional[str], float]:
    """Return (accepted, rejection_reason, pk_confidence_score)."""
    # 1. Hard compliance / non-commercial blockers provided natively by Meta
    if ad.state_media_run_label:
        return False, "state_media", 0.0
    if ad.disclaimer_label:
        low_disc = ad.disclaimer_label.lower()
        if any(k in low_disc for k in ("paid for by", "political", "election", "state-controlled")):
            return False, "political_or_state_disclaimer", 0.0

    page_low = normalize_nfkc(ad.page_name).lower().strip()
    if page_low in _FOREIGN_SPAM_BRANDS:
        return False, "known_non_pk_brand", 0.0

    # Combine searchable text after NFKC normalization
    combined = normalize_nfkc(
        " ".join(
            part for part in (ad.page_name, ad.body_text, ad.headline or "", ad.link_description or "", ad.caption or "", ad.link_url or "")
            if part
        )
    )
    combined_low = combined.lower()

    # Compute Pakistan-specific commercial signal score
    strong_signals = 0
    score = 0.0

    if _PK_DOMAIN_RE.search(ad.link_url or "") or _PK_DOMAIN_RE.search(ad.caption or "") or _PK_DOMAIN_RE.search(combined_low):
        score += 0.45
        strong_signals += 1

    if _PK_PHONE_RE.search(combined):
        score += 0.40
        strong_signals += 1

    if _PK_PRICE_RE.search(combined):
        score += 0.35
        strong_signals += 1

    if _PK_CITIES_RE.search(combined):
        score += 0.35
        strong_signals += 1

    if _URDU_SCRIPT_RE.search(combined):
        score += 0.40
        strong_signals += 1

    words = set(re.findall(r"\b[a-z]+\b", combined_low))
    roman_hits = len(words & _ROMAN_URDU_MARKERS)
    if roman_hits >= 2:
        score += 0.35
        strong_signals += 1
    elif roman_hits == 1:
        score += 0.20

    if _COD_RE.search(combined):
        score += 0.25

    if (ad.cta_type or "").upper() == "WHATSAPP_MESSAGE" or "whatsapp.com" in (ad.link_url or "").lower() or "wa.me" in (ad.link_url or "").lower():
        score += 0.15

    # Check blocked Meta page categories (e.g. Games/toys matching 'Lawn Mowing Simulator')
    cats_low = {c.lower().strip() for c in ad.page_categories}
    if cats_low and cats_low.issubset(_BLOCKED_PAGE_CATEGORIES) and strong_signals == 0:
        return False, "blocked_page_category", round(min(score, 1.0), 3)

    # Reject EU DSA / global transparency ads unless they show genuine Pakistani signals
    if ad.is_aaa_eligible and strong_signals == 0:
        return False, "eu_global_non_pk", round(min(score, 1.0), 3)

    # Reject obvious foreign currency ads with no Pakistani signal
    if _FOREIGN_CURRENCY_RE.search(combined) and strong_signals == 0:
        return False, "foreign_currency_non_pk", round(min(score, 1.0), 3)

    # Base country=PK prior when no foreign red flags exist
    final_score = round(min(1.0, score + 0.20), 3)

    # Require at least one local/commercial relevance signal above base prior
    if final_score < 0.35:
        return False, "low_pk_relevance", final_score

    return True, None, final_score
