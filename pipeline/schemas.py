"""Strict Pydantic v2 data contracts for the v2 zero-garbage ingestion pipeline."""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field

from pipeline.config import HookType, IndustrySlug, LanguageCode, MediaType


class RawMetaAd(BaseModel):
    """Canonical representation parsed directly from Meta Ad Library GraphQL JSON."""

    ad_archive_id: str
    page_id: str
    page_name: str
    page_url: Optional[str] = None
    page_categories: List[str] = Field(default_factory=list)
    page_like_count: Optional[int] = None

    body_text: str = ""
    headline: Optional[str] = None
    caption: Optional[str] = None
    link_description: Optional[str] = None

    cta_type: Optional[str] = None
    cta_text: Optional[str] = None
    link_url: Optional[str] = None
    media_type: MediaType = "unknown"
    media_thumb_url: Optional[str] = None
    publisher_platforms: List[str] = Field(default_factory=list)

    is_active: bool = True
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    collation_count: int = 1

    # Compliance / Spam signals provided natively by Meta GraphQL
    is_aaa_eligible: bool = False
    state_media_run_label: Optional[str] = None
    disclaimer_label: Optional[str] = None
    currency: Optional[str] = None

    search_query: str = ""
    seed_industry: IndustrySlug = "general"
    extraction_source: Literal["graphql", "ssr", "dom_fallback"] = "graphql"


class EnrichedAd(BaseModel):
    """Verified, zero-garbage, enriched Pakistani ad ready for Supabase upsert."""

    ad_archive_id: str
    page_id: str
    page_name: str
    normalized_page_name: str
    page_url: Optional[str] = None
    page_categories: List[str] = Field(default_factory=list)
    page_like_count: Optional[int] = None

    content_hash: str
    industry: IndustrySlug
    ad_copy: str
    headline: Optional[str] = None
    raw_hook: str = ""

    media_type: MediaType = "unknown"
    media_thumb_url: Optional[str] = None
    link_url: Optional[str] = None
    cta_type: Optional[str] = None
    cta_text: Optional[str] = None
    primary_cta: str = "Other"
    publisher_platforms: List[str] = Field(default_factory=list)

    is_active: bool = True
    start_date: Optional[datetime] = None
    end_date: Optional[datetime] = None
    days_active: Optional[int] = None
    collation_count: int = 1

    # Pakistan commercial signals
    price_pkr: Optional[int] = None
    discount_pct: Optional[int] = None
    has_cod: bool = False
    has_open_parcel: bool = False
    has_free_delivery: bool = False
    has_whatsapp: bool = False
    whatsapp_number: Optional[str] = None
    language: LanguageCode = "english"
    hook_type: HookType = "other"
    season_tag: str = "regular"
    pk_confidence: float = 0.5

    search_query: str = ""


class GateDecision(BaseModel):
    accepted: bool
    reason: Optional[str] = None
    pk_confidence: float = 0.0
    content_hash: str = ""


class ScrapeRunSummary(BaseModel):
    started_at: datetime
    finished_at: Optional[datetime] = None
    status: Literal["running", "success", "partial", "failed"] = "running"
    industries_targeted: List[str] = Field(default_factory=list)
    raw_intercepted: int = 0
    accepted_count: int = 0
    inserted_new: int = 0
    updated_existing: int = 0
    rejected_count: int = 0
    rejection_breakdown: Dict[str, int] = Field(default_factory=dict)
    error_summary: Optional[str] = None
