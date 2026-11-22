"""NFKC-aware Pakistani commercial mechanics extractor (PKR, COD, Open Parcel, WhatsApp, CTA)."""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Dict, Optional, Tuple

from pipeline.quality.pk_relevance import normalize_nfkc
from pipeline.schemas import RawMetaAd

_CTA_TYPE_MAP: Dict[str, str] = {
    "WHATSAPP_MESSAGE": "Send WhatsApp Message",
    "SHOP_NOW": "Shop Now",
    "ORDER_NOW": "Order Now",
    "CALL_NOW": "Call Now",
    "SEND_MESSAGE": "Send Message",
    "MESSAGE_PAGE": "Send Message",
    "LEARN_MORE": "Learn More",
    "SIGN_UP": "Sign Up",
    "APPLY_NOW": "Sign Up",
    "GET_OFFER": "Get Offer",
    "GET_QUOTE": "Get Quote",
    "BOOK_NOW": "Book Now",
    "BOOK_TRAVEL": "Book Now",
    "DOWNLOAD": "Download",
    "CONTACT_US": "Contact Us",
}

# Patterns executed on NFKC-normalized text so '𝗣𝗥𝗜𝗖𝗘 1750/-' and '𝐅𝐋𝐀𝐓 3𝟬% 𝗢𝗙𝗙' match!
_PKR_MILLION_RE = re.compile(
    r"(?:rs\.?|pkr)\s*(\d+(?:\.\d+)?)\s*(crore|cr|lac|lakh|million|m)\b",
    re.IGNORECASE,
)
_PKR_K_RE = re.compile(r"(?:rs\.?|pkr)\s*(\d+(?:\.\d+)?)\s*k\b", re.IGNORECASE)
_PKR_PREFIX_RE = re.compile(r"(?:rs\.?|pkr|روپے)\s*[:\-]?\s*(\d{1,3}(?:,\d{3})+|\d{3,8})\b", re.IGNORECASE)
_PKR_SUFFIX_RE = re.compile(r"\b(\d{1,3}(?:,\d{3})+|\d{3,7})\s*(?:/-|pkr\b|rs\.?\b|روپے)", re.IGNORECASE)
_PKR_PRICE_WORD_RE = re.compile(r"\bprice\s*[:\-]?\s*(?:rs\.?|pkr)?\s*(\d{1,3}(?:,\d{3})+|\d{3,7})\b", re.IGNORECASE)

_DISCOUNT_RE = re.compile(
    r"(?:flat|upto|up\s*to|save|get|enjoy)?\s*(\d{1,2})\s*%\s*(?:off|discount|chhoot|bachat)?",
    re.IGNORECASE,
)

_COD_RE = re.compile(r"\b(cash\s*on\s*delivery|cod|payment\s*on\s*delivery|pay\s*on\s*delivery)\b|کیش\s*آن\s*ڈلیوری", re.IGNORECASE)
_OPEN_PARCEL_RE = re.compile(r"\b(allow\s*to\s*open|open\s*parcel|check\s*before\s*pay|transparent\s*packing)\b", re.IGNORECASE)
_FREE_DELIVERY_RE = re.compile(
    r"\b(free\s+(?:home\s+)?delivery|free\s+shipping|muft\s+delivery|zero\s+delivery(?:\s+charges)?|dc\s*free)\b|مفت\s*(?:شپنگ|ڈلیوری)",
    re.IGNORECASE,
)

_WHATSAPP_WORD_RE = re.compile(r"\b(whatsapp|whats\s*app|wa\.me|watsapp|whtsapp)\b", re.IGNORECASE)
_PK_MOBILE_RE = re.compile(r"(?:\+92|0092|\b92|\b0)[\s\-]?(3\d{2})[\s\-]?(\d{3})[\s\-]?(\d{4})\b")


def extract_price_pkr(text: str) -> Optional[int]:
    """Extract first plausible PKR integer price from NFKC-normalized text."""
    norm = normalize_nfkc(text)

    # 1. Crore / Lac / Million (e.g. Real Estate: Rs. 7.5M, Rs. 45 Lac)
    m_big = _PKR_MILLION_RE.search(norm)
    if m_big:
        num = float(m_big.group(1))
        unit = m_big.group(2).lower()
        mult = {
            "crore": 10_000_000,
            "cr": 10_000_000,
            "lac": 100_000,
            "lakh": 100_000,
            "million": 1_000_000,
            "m": 1_000_000,
        }[unit]
        val = int(round(num * mult))
        if 100 <= val <= 500_000_000:
            return val

    # 2. Shorthand k (Rs. 2.5k -> 2500)
    m_k = _PKR_K_RE.search(norm)
    if m_k:
        val = int(round(float(m_k.group(1)) * 1000))
        if 100 <= val <= 50_000_000:
            return val

    # 3. Standard prefixes / suffixes / 'PRICE 1750/-'
    for pattern in (_PKR_PREFIX_RE, _PKR_SUFFIX_RE, _PKR_PRICE_WORD_RE):
        m = pattern.search(norm)
        if m:
            try:
                val = int(m.group(1).replace(",", ""))
                if 50 <= val <= 500_000_000:
                    return val
            except ValueError:
                continue

    return None


def extract_discount_pct(text: str) -> Optional[int]:
    norm = normalize_nfkc(text)
    for m in _DISCOUNT_RE.finditer(norm):
        # Require discount context either before or after the '%'
        span_text = norm[max(0, m.start() - 12) : min(len(norm), m.end() + 14)].lower()
        if any(k in span_text for k in ("off", "flat", "upto", "up to", "discount", "sale", "chhoot", "bachat", "save")):
            pct = int(m.group(1))
            if 5 <= pct <= 95:
                return pct
    return None


def extract_whatsapp_signals(ad: RawMetaAd, combined_norm: str) -> Tuple[bool, Optional[str]]:
    """Detect WhatsApp funnels via Meta CTA type, link URL, copy keywords, or PK mobile."""
    whatsapp_number: Optional[str] = None
    m_phone = _PK_MOBILE_RE.search(combined_norm)
    if m_phone:
        whatsapp_number = f"+92 {m_phone.group(1)} {m_phone.group(2)}{m_phone.group(3)}"

    link_low = (ad.link_url or "").lower()
    caption_low = (ad.caption or "").lower()
    cta_up = (ad.cta_type or "").upper()

    is_wa_cta = cta_up == "WHATSAPP_MESSAGE" or "whatsapp" in (ad.cta_text or "").lower()
    is_wa_link = "whatsapp.com" in link_low or "wa.me" in link_low or "whatsapp.com" in caption_low
    is_wa_text = bool(_WHATSAPP_WORD_RE.search(combined_norm))

    has_whatsapp = is_wa_cta or is_wa_link or is_wa_text or (whatsapp_number is not None)
    return has_whatsapp, whatsapp_number


def normalize_primary_cta(ad: RawMetaAd, combined_norm: str) -> str:
    cta_up = (ad.cta_type or "").upper().strip()
    if cta_up in _CTA_TYPE_MAP:
        return _CTA_TYPE_MAP[cta_up]

    cta_text_low = normalize_nfkc(ad.cta_text or "").lower()
    if "whatsapp" in cta_text_low:
        return "Send WhatsApp Message"
    if "shop" in cta_text_low:
        return "Shop Now"
    if "order" in cta_text_low:
        return "Order Now"
    if "call" in cta_text_low:
        return "Call Now"
    if "message" in cta_text_low:
        return "Send Message"
    if "learn" in cta_text_low:
        return "Learn More"

    low = combined_norm.lower()
    if "whatsapp" in low or "wa.me" in low:
        return "Send WhatsApp Message"
    if "shop now" in low:
        return "Shop Now"
    if "order now" in low or "order karein" in low:
        return "Order Now"
    return "Other"


def compute_days_active(ad: RawMetaAd, now: Optional[datetime] = None) -> Optional[int]:
    """Compute honest survival duration.

    Obeys rule.md: NEVER compute (now - start_date) on an inactive ad.
    """
    if ad.start_date is None:
        return None
    ref_now = now or datetime.now(timezone.utc)

    if ad.is_active:
        delta = (ref_now - ad.start_date).days
        return max(1, delta)

    if ad.end_date is not None and ad.end_date >= ad.start_date:
        delta = (ad.end_date - ad.start_date).days
        return max(1, delta)

    return None


def extract_commercial_signals(ad: RawMetaAd, now: Optional[datetime] = None) -> dict:
    """Extract all Pakistan commercial signals from a RawMetaAd."""
    combined_norm = normalize_nfkc(
        "\n".join(
            part for part in (ad.body_text, ad.headline or "", ad.link_description or "") if part
        )
    )
    has_whatsapp, whatsapp_number = extract_whatsapp_signals(ad, combined_norm)

    return {
        "price_pkr": extract_price_pkr(combined_norm),
        "discount_pct": extract_discount_pct(combined_norm),
        "has_cod": bool(_COD_RE.search(combined_norm)),
        "has_open_parcel": bool(_OPEN_PARCEL_RE.search(combined_norm)),
        "has_free_delivery": bool(_FREE_DELIVERY_RE.search(combined_norm)),
        "has_whatsapp": has_whatsapp,
        "whatsapp_number": whatsapp_number,
        "primary_cta": normalize_primary_cta(ad, combined_norm),
        "days_active": compute_days_active(ad, now=now),
    }
