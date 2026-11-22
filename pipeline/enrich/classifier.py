"""Language detection, honest 8-category hook classification, and canonical industry normalizer."""

from __future__ import annotations

import re
from typing import Dict, List, Set

from pipeline.config import CANONICAL_INDUSTRIES, HookType, IndustrySlug, LanguageCode
from pipeline.quality.pk_relevance import normalize_nfkc
from pipeline.schemas import RawMetaAd

_URDU_SCRIPT_RE = re.compile(r"[\u0600-\u06FF]")

ROMAN_URDU_WORDS: Set[str] = {
    "karein", "karo", "hai", "hain", "apna", "apni", "aap", "bhi", "yeh", "woh",
    "ke", "ki", "ka", "ko", "se", "par", "mein", "fauri", "bachat", "asli",
    "muft", "sasta", "behtareen", "rabta", "mangwayen", "dastiyab", "abhi",
    "sirf", "khareedein", "lekin", "aur", "nahi", "kya", "pareshan", "seekhein",
    "banayen", "ghar", "baithe", "chhoot", "jaldi", "bilkul", "mazaydar",
    "khas", "behtreen", "yaqeen", "sath", "har", "sab", "kamayen", "hasil",
    "order", "shuru", "milay", "miley", "tayyar", "khasoos", "qeemti",
}

# Page-category substrings -> canonical industry slug (high confidence!)
_PAGE_CATEGORY_MAP: Dict[str, IndustrySlug] = {
    "clothing": "fashion",
    "apparel": "fashion",
    "fashion": "fashion",
    "footwear": "fashion",
    "jewelry": "fashion",
    "boutique": "fashion",
    "textile": "fashion",
    "electronics": "electronics",
    "mobile phone": "electronics",
    "computer": "electronics",
    "consumer electronics": "electronics",
    "appliance": "electronics",
    "solar": "electronics",
    "beauty": "beauty_health",
    "cosmetic": "beauty_health",
    "skincare": "beauty_health",
    "health": "beauty_health",
    "medical": "beauty_health",
    "pharmacy": "beauty_health",
    "fitness": "beauty_health",
    "restaurant": "food_beverage",
    "food": "food_beverage",
    "bakery": "food_beverage",
    "grocery": "food_beverage",
    "cafe": "food_beverage",
    "real estate": "real_estate",
    "property": "real_estate",
    "construction": "real_estate",
    "housing": "real_estate",
    "education": "education",
    "school": "education",
    "college": "education",
    "university": "education",
    "tutor": "education",
    "training": "education",
    "furniture": "home_living",
    "home decor": "home_living",
    "home improvement": "home_living",
    "kitchen": "home_living",
    "bedding": "home_living",
}

_INDUSTRY_KEYWORDS: Dict[IndustrySlug, List[str]] = {
    "fashion": [
        "lawn", "khaddar", "chiffon", "linen", "unstitched", "stitched", "pret",
        "kurti", "kurta", "shalwar", "kameez", "dupatta", "embroidered", "3pc",
        "2-piece", "3-piece", "dress", "suit", "kapray", "abayas", "hijab",
        "chappal", "footwear", "shoes", "handbag", "wardrobe", "apparel", "fabric",
        "textile", "boutique", "collection",
    ],
    "electronics": [
        "earbuds", "airbud", "headphones", "smart watch", "smartwatch", "mobile",
        "phone", "laptop", "charger", "power bank", "bluetooth", "anc", "enc",
        "solar", "inverter", "ups", "battery", "ac", "refrigerator", "tv", "gadget",
        "electronics", "gaming", "wireless", "speaker", "camera",
    ],
    "beauty_health": [
        "serum", "skincare", "skin care", "sunblock", "sunscreen", "whitening",
        "hair oil", "shampoo", "vitamin", "supplement", "collagen", "acne", "glow",
        "dermatologist", "moisturizer", "cleanser", "perfume", "fragrance", "attar",
        "organic honey", "herbal", "weight loss", "clinic", "dental", "beauty",
    ],
    "food_beverage": [
        "biryani", "pizza", "burger", "restaurant", "menu", "khana", "mithai",
        "dry fruits", "desi ghee", "honey", "chai", "tea", "coffee", "spices",
        "masala", "bakery", "cake", "dessert", "food delivery", "taste", "recipe",
    ],
    "real_estate": [
        "plot", "marla", "kanal", "property", "zameen", "apartment", "flat",
        "villa", "house", "housing", "society", "bahria", "dha", "possession",
        "installment", "instalment", "commercial", "residential", "real estate",
        "booking", "down payment",
    ],
    "education": [
        "course", "bootcamp", "academy", "institute", "university", "admission",
        "ielts", "freelancing", "mentorship", "certificate", "diploma", "training",
        "workshop", "webinar", "class", "classes", "tuition", "degree", "learn",
        "scholarship", "students", "curriculum",
    ],
    "home_living": [
        "bedsheet", "bedding", "curtain", "sofa", "furniture", "mattress",
        "kitchen", "cookware", "dinner set", "home decor", "carpet", "rug",
        "lighting", "lamp", "organizer", "storage", "towel", "quilt", "blanket",
    ],
    "general": [],
}

_LEGACY_INDUSTRY_ALIASES: Dict[str, IndustrySlug] = {
    "fashion": "fashion",
    "clothing": "fashion",
    "apparel": "fashion",
    "electronics": "electronics",
    "tech": "electronics",
    "health": "beauty_health",
    "beauty": "beauty_health",
    "health & beauty": "beauty_health",
    "beauty_health": "beauty_health",
    "food": "food_beverage",
    "food & grocery": "food_beverage",
    "food_beverage": "food_beverage",
    "real estate": "real_estate",
    "real_estate": "real_estate",
    "education": "education",
    "edtech": "education",
    "home": "home_living",
    "home & living": "home_living",
    "home_living": "home_living",
    "general": "general",
    "e-commerce": "general",
    "marketing": "general",
}


def detect_language(text: str) -> LanguageCode:
    norm = normalize_nfkc(text)
    has_urdu = bool(_URDU_SCRIPT_RE.search(norm))
    latin_words = re.findall(r"\b[a-z]+\b", norm.lower())

    if not latin_words:
        return "urdu" if has_urdu else "english"

    roman_hits = sum(1 for w in latin_words if w in ROMAN_URDU_WORDS)
    roman_ratio = roman_hits / max(len(latin_words), 1)

    if has_urdu and len(latin_words) >= 4:
        return "mixed"
    if has_urdu:
        return "urdu"
    if roman_hits >= 2 and roman_ratio >= 0.08:
        return "roman_urdu"
    return "english"


def extract_raw_hook(text: str) -> str:
    """Extract the opening 1–2 lines/sentences (up to 180 chars) as the ad hook."""
    norm = normalize_nfkc(text)
    lines = [line.strip() for line in norm.splitlines() if line.strip()]
    if not lines:
        return ""
    first = lines[0]
    sentences = re.split(r"(?<=[.!?؟])\s+", first)
    hook = " ".join(sentences[:2]) if len(sentences) > 1 else first
    return hook[:180].strip()


def classify_hook(ad_copy: str, headline: str = "") -> HookType:
    """Honest 8-category hook classifier.

    Obeys rule.md: NEVER falls back blindly to 'problem_agitation'.
    """
    hook_block = normalize_nfkc(f"{extract_raw_hook(ad_copy)} {headline or ''}").strip()
    t = hook_block.lower()
    if not t:
        return "other"

    # 1. Curiosity / Question
    if "?" in hook_block or "؟" in hook_block or re.search(
        r"\b(kya aap|are you|ever wondered|looking for|want to know|how to|why most)\b", t
    ):
        return "curiosity_question"

    # 2. Urgency / FOMO
    if re.search(
        r"\b(limited\s+stock|limited\s+time|hurry|last\s+chance|ending\s+soon|flash\s+sale|"
        r"clearance|only\s+\d+\s+left|don't\s+miss|fauri|jaldi|aaj\s+hi|abhi\s+order)\b",
        t,
    ):
        return "urgency_fomo"

    # 3. Direct Offer / Discount
    if re.search(
        r"\b(flat|upto|up\s*to|\d{1,2}%\s*off|sale|discount|chhoot|bachat|free\s+delivery|"
        r"muft|rs\.?\s*\d|pkr\s*\d|\d{3,6}/-|combo\s+deal|bundle\s+offer|price)\b",
        t,
    ):
        return "direct_offer"

    # 4. Problem-Agitation (explicit pain / frustration signals ONLY)
    if re.search(
        r"\b(tired\s+of|stop\s+wasting|struggling|pareshan|say\s+goodbye|no\s+more|"
        r"hair\s*fall|dark\s*spots|dull\s*skin|acne|wrinkles|belly\s*fat|weight\s*loss|"
        r"load\s*shedding|high\s+bill|electricity\s+bill|nuqsan|suffering|pain\s+relief)\b",
        t,
    ):
        return "problem_agitation"

    # 5. Social Proof / Trust
    if re.search(
        r"\b(\d+[\d,]*\+?\s*(?:happy\s+|satisfied\s+)?(customers|students|reviews|clients|orders|families)|"
        r"trusted|verified|dermatologist|lab\s*tested|100%\s*(?:pure|authentic|original)|"
        r"asli|guarantee|money\s*back|best\s*seller|most\s*trending|allow\s*to\s*open|rated)\b",
        t,
    ):
        return "social_proof"

    # 6. Product Showcase
    if re.search(
        r"\b(new\s+arrival|just\s+dropped|introducing|new\s+edition|collection|unstitched|stitched|"
        r"3pc|2-piece|3-piece|embroidered|printed|handcrafted|leather|playtime|battery|"
        r"marla|kanal|installment|bootcamp|course|curriculum|ready\s+to\s+wear)\b",
        t,
    ):
        return "product_showcase"

    # 7. Lifestyle / Brand Aspiration
    if re.search(
        r"\b(discover|elevate|luxury|luxurious|elegant|elegance|style|dream|future|"
        r"crafted|season|experience|comfort|confidence|premium|signature)\b",
        t,
    ):
        return "lifestyle_brand"

    # 8. Honest fallback
    return "other"


def normalize_industry_label(raw_label: str) -> IndustrySlug:
    low = (raw_label or "").strip().lower()
    if low in CANONICAL_INDUSTRIES:
        return low  # type: ignore[return-value]
    return _LEGACY_INDUSTRY_ALIASES.get(low, "general")


def classify_industry(ad: RawMetaAd) -> IndustrySlug:
    """Assign one of the 8 canonical industry slugs using page_categories + copy signals."""
    scores: Dict[IndustrySlug, float] = {ind: 0.0 for ind in CANONICAL_INDUSTRIES}

    # 1. High-confidence signal from Meta's native page_categories
    for cat in ad.page_categories:
        cat_low = cat.lower().strip()
        for needle, slug in _PAGE_CATEGORY_MAP.items():
            if needle in cat_low:
                scores[slug] += 3.0

    # 2. Content signal from NFKC-normalized copy + headline + page_name
    text_low = normalize_nfkc(
        f"{ad.page_name} {ad.headline or ''} {ad.body_text}"
    ).lower()
    for slug, keywords in _INDUSTRY_KEYWORDS.items():
        if slug == "general":
            continue
        for kw in keywords:
            if re.search(rf"\b{re.escape(kw)}\b", text_low):
                scores[slug] += 1.0

    # Pick highest non-general industry if there is clear signal
    best_slug = max(
        (s for s in CANONICAL_INDUSTRIES if s != "general"),
        key=lambda s: scores[s],
    )
    if scores[best_slug] >= 1.5:
        return best_slug

    # Mild tie-breaker: trust seed_industry if it also got >= 1 hit or nothing else scored
    seed = normalize_industry_label(ad.seed_industry)
    if scores[best_slug] >= 1.0:
        return best_slug
    return seed
