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
        "embroidered pret Pakistan",
        "winter velvet suit pk",
        "abaya Pakistan COD",
        "pashmina shawl Pakistan",
        "mens kurta shalwar pk",
        "ladies handbags Pakistan COD",
        "leather shoes Lahore COD",
        "hoodies Pakistan cash on delivery",
    ],
    "electronics": [
        "earbuds Pakistan COD",
        "Audionic Pakistan",
        "smart watch price Pakistan",
        "mobile accessories pk",
        "solar inverter Pakistan price",
        "power bank Pakistan COD",
        "wireless neckband Pakistan",
        "gaming headphones pk",
        "ring light Pakistan COD",
        "airpods price in Pakistan",
        "laptop sale Karachi",
        "CCTV camera Pakistan price",
        "hair straightener Pakistan COD",
        "car accessories Pakistan COD",
    ],
    "beauty_health": [
        "skincare serum Pakistan",
        "hair oil Pakistan COD",
        "sunblock Pakistan",
        "organic honey Pakistan",
        "herbal cream Pakistan",
        "vitamin c serum Pakistan",
        "perfume Pakistan COD",
        "attar Pakistan free delivery",
        "whitening cream Pakistan",
        "beard oil Pakistan COD",
        "shilajit Pakistan original",
        "acne face wash Pakistan",
        "collagen supplement Pakistan",
        "makeup kit Pakistan COD",
    ],
    "food_beverage": [
        "biryani Karachi",
        "food delivery Lahore",
        "dry fruits Pakistan COD",
        "desighee Pakistan",
        "mithai delivery Pakistan",
        "pure honey Pakistan COD",
        "kashmiri chai Pakistan",
        "ajwa dates Pakistan delivery",
        "cold pressed oil Pakistan",
        "saffron zafran Pakistan",
        "pickles achar Pakistan COD",
        "organic spices Pakistan",
        "coffee beans Lahore delivery",
        "homemade snacks Karachi",
    ],
    "real_estate": [
        "plot for sale Lahore",
        "DHA Karachi property",
        "Bahria Town installment",
        "Zameen.com",
        "apartment Islamabad installment",
        "5 marla house Lahore installment",
        "farmhouse Islamabad booking",
        "commercial shop Karachi installment",
        "Capital Smart City Islamabad",
        "Lahore Smart City booking",
        "flat for sale Rawalpindi",
        "plots on installment Multan",
        "DHA Multan file rate",
        "Blue World City Islamabad",
    ],
    "education": [
        "online course Pakistan",
        "freelancing course Pakistan",
        "IELTS preparation Lahore",
        "digital marketing course pk",
        "IT bootcamp Pakistan",
        "Shopify dropshipping course Pakistan",
        "Amazon FBA training Lahore",
        "AI course Pakistan online",
        "graphic design course Karachi",
        "spoken English course Pakistan",
        "web development bootcamp pk",
        "ACCA online classes Pakistan",
        "video editing course Pakistan",
        "MDCAT preparation online pk",
    ],
    "home_living": [
        "bedsheet Pakistan COD",
        "kitchen gadgets Pakistan",
        "furniture sale Lahore",
        "home decor Pakistan",
        "curtains Pakistan COD",
        "carpet rug Pakistan COD",
        "mattress price in Pakistan",
        "wall clock Pakistan COD",
        "solar lights Pakistan COD",
        "sofa cover Pakistan COD",
        "dinner set Pakistan delivery",
        "water dispenser price Pakistan",
        "storage organizer Pakistan",
        "prayer mat janamaz Pakistan",
    ],
    "general": [
        "cash on delivery all Pakistan",
        "free delivery all Pakistan",
        "muft delivery Pakistan",
        "open parcel cash on delivery Pakistan",
        "order on WhatsApp Pakistan",
        "nationwide delivery Pakistan COD",
        "wholesale market Lahore COD",
        "gift box Karachi delivery",
        "pet food delivery Lahore",
        "watches Pakistan cash on delivery",
        "sunglasses Pakistan COD",
        "travel bag Pakistan COD",
        "fitness gym equipment Pakistan",
        "baby products Pakistan COD",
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
