"""Centralized configuration, controlled vocabularies, and Pakistani search seeds."""

from __future__ import annotations

from typing import Dict, List, Literal, Optional, Tuple
from pydantic_settings import BaseSettings, SettingsConfigDict

IndustrySlug = Literal[
    "fashion",
    "electronics",
    "beauty_health",
    "food_beverage",
    "real_estate",
    "education",
    "home_living",
    "general",
]

HookType = Literal[
    "direct_offer",
    "problem_agitation",
    "curiosity_question",
    "social_proof",
    "urgency_fomo",
    "product_showcase",
    "lifestyle_brand",
    "other",
]

MediaType = Literal["image", "video", "carousel", "dpa", "dco", "unknown"]

LanguageCode = Literal["english", "roman_urdu", "urdu", "mixed"]

CANONICAL_INDUSTRIES: Tuple[IndustrySlug, ...] = (
    "fashion",
    "electronics",
    "beauty_health",
    "food_beverage",
    "real_estate",
    "education",
    "home_living",
    "general",
)

HOOK_TYPES: Tuple[HookType, ...] = (
    "direct_offer",
    "problem_agitation",
    "curiosity_question",
    "social_proof",
    "urgency_fomo",
    "product_showcase",
    "lifestyle_brand",
    "other",
)

# High-signal Pakistan-focused search queries per industry.
# Avoid single generic English words (e.g. "sale") that pull global/EU noise.
INDUSTRY_SEARCH_SEEDS: Dict[IndustrySlug, List[str]] = {
    "fashion": [
        "lawn sale Pakistan",
        "unstitched lawn pk",
        "khaddar suit cash on delivery",
        "Bonanza Satrangi",
        "Khaadi Pakistan",
        "kurti Pakistan COD",
    ],
    "electronics": [
        "earbuds Pakistan COD",
        "Audionic Pakistan",
        "smart watch price Pakistan",
        "mobile accessories pk",
        "solar inverter Pakistan price",
    ],
    "beauty_health": [
        "skincare serum Pakistan",
        "hair oil Pakistan COD",
        "sunblock Pakistan",
        "organic honey Pakistan",
        "herbal cream Pakistan",
    ],
    "food_beverage": [
        "biryani Karachi",
        "food delivery Lahore",
        "dry fruits Pakistan COD",
        "desighee Pakistan",
        "mithai delivery Pakistan",
    ],
    "real_estate": [
        "plot for sale Lahore",
        "DHA Karachi property",
        "Bahria Town installment",
        "Zameen.com",
        "apartment Islamabad installment",
    ],
    "education": [
        "online course Pakistan",
        "freelancing course Pakistan",
        "IELTS preparation Lahore",
        "digital marketing course pk",
        "IT bootcamp Pakistan",
    ],
    "home_living": [
        "bedsheet Pakistan COD",
        "kitchen gadgets Pakistan",
        "furniture sale Lahore",
        "home decor Pakistan",
        "curtains Pakistan COD",
    ],
    "general": [
        "cash on delivery all Pakistan",
        "free delivery all Pakistan",
        "muft delivery Pakistan",
    ],
}


class PipelineSettings(BaseSettings):
    NEXT_PUBLIC_SUPABASE_URL: Optional[str] = None
    SUPABASE_URL: Optional[str] = None
    SUPABASE_SERVICE_ROLE_KEY: Optional[str] = None
    GEMINI_API_KEY: Optional[str] = None
    META_STORAGE_STATE_B64: Optional[str] = None
    PIPELINE_HEADLESS: bool = True
    PIPELINE_MAX_ADS_PER_QUERY: int = 35

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def resolved_supabase_url(self) -> Optional[str]:
        return self.SUPABASE_URL or self.NEXT_PUBLIC_SUPABASE_URL


settings = PipelineSettings()
