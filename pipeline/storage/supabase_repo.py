"""Idempotent Supabase PostgreSQL repository via PostgREST (requests).

Uses Supabase's native PostgREST HTTP API directly so there is zero namespace
shadowing with the repo's `supabase/migrations/` directory and minimal CI deps.
"""

from __future__ import annotations

import logging
import re
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import requests

from pipeline.config import settings
from pipeline.schemas import EnrichedAd, ScrapeRunSummary

logger = logging.getLogger(__name__)

_SAFE_AD_ID_RE = re.compile(r"^(?:\d{6,30}|dom_\d{6,30})$")


class SupabaseRepository:
    """Handles idempotent upserts for brands, ads, daily snapshots, and scrape runs."""

    def __init__(self, url: Optional[str] = None, service_role_key: Optional[str] = None) -> None:
        raw_url = url or settings.resolved_supabase_url or ""
        self.url = raw_url.rstrip("/")
        self.key = (service_role_key or settings.SUPABASE_SERVICE_ROLE_KEY or "").strip()
        self._session = requests.Session()

    @property
    def is_configured(self) -> bool:
        return bool(self.url and self.key)

    def _headers(self, prefer: Optional[str] = None) -> Dict[str, str]:
        if not self.is_configured:
            raise RuntimeError(
                "Supabase is not configured. Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) "
                "and SUPABASE_SERVICE_ROLE_KEY in environment."
            )
        hdrs = {
            "apikey": self.key,
            "Authorization": f"Bearer {self.key}",
            "Content-Type": "application/json",
        }
        if prefer:
            hdrs["Prefer"] = prefer
        return hdrs

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: Optional[Dict[str, str]] = None,
        json_body: Any = None,
        prefer: Optional[str] = None,
        timeout: int = 30,
    ) -> Any:
        endpoint = f"{self.url}/rest/v1/{path.lstrip('/')}"
        resp = self._session.request(
            method,
            endpoint,
            headers=self._headers(prefer=prefer),
            params=params,
            json=json_body,
            timeout=timeout,
        )
        if not resp.ok:
            raise RuntimeError(f"Supabase {method} {path} failed ({resp.status_code}): {resp.text[:400]}")
        if resp.text.strip():
            return resp.json()
        return None

    def start_scrape_run(self, industries: List[str]) -> Optional[int]:
        if not self.is_configured:
            return None
        data = self._request(
            "POST",
            "scrape_runs",
            json_body={
                "started_at": datetime.now(timezone.utc).isoformat(),
                "status": "running",
                "industries_targeted": industries,
            },
            prefer="return=representation",
        )
        if isinstance(data, list) and data:
            return int(data[0]["id"])
        return None

    def finish_scrape_run(self, run_id: Optional[int], summary: ScrapeRunSummary) -> None:
        if not self.is_configured or run_id is None:
            return
        self._request(
            "PATCH",
            "scrape_runs",
            params={"id": f"eq.{run_id}"},
            json_body={
                "finished_at": (summary.finished_at or datetime.now(timezone.utc)).isoformat(),
                "status": summary.status,
                "raw_intercepted": summary.raw_intercepted,
                "accepted_count": summary.accepted_count,
                "inserted_new": summary.inserted_new,
                "updated_existing": summary.updated_existing,
                "rejected_count": summary.rejected_count,
                "rejection_breakdown": summary.rejection_breakdown,
                "error_summary": summary.error_summary,
            },
            prefer="return=minimal",
        )

    def upsert_ads_batch(self, ads: List[EnrichedAd]) -> Tuple[int, int]:
        """Upsert brands, ads, and daily ad_snapshots. Returns (inserted_new, updated_existing)."""
        if not ads:
            return 0, 0
        now_iso = datetime.now(timezone.utc).isoformat()
        today_str = date.today().isoformat()

        # 1. Check which ad_archive_ids already exist so we track accurate new vs updated counts
        all_ids = [ad.ad_archive_id for ad in ads if _SAFE_AD_ID_RE.match(ad.ad_archive_id)]
        existing_ids = set()
        chunk_size = 100
        for i in range(0, len(all_ids), chunk_size):
            batch_ids = all_ids[i : i + chunk_size]
            in_filter = "(" + ",".join(batch_ids) + ")"
            rows = self._request(
                "GET",
                "ads",
                params={"select": "ad_archive_id", "ad_archive_id": f"in.{in_filter}"},
            )
            for row in rows or []:
                existing_ids.add(str(row["ad_archive_id"]))

        # 2. Upsert deduplicated brands keyed by page_id
        brands_map: Dict[str, Dict[str, Any]] = {}
        for ad in ads:
            brands_map[ad.page_id] = {
                "page_id": ad.page_id,
                "page_name": ad.page_name,
                "normalized_name": ad.normalized_page_name,
                "page_url": ad.page_url,
                "page_categories": ad.page_categories,
                "page_like_count": ad.page_like_count,
                "primary_industry": ad.industry,
                "last_seen_at": now_iso,
            }
        brand_rows = list(brands_map.values())
        for i in range(0, len(brand_rows), chunk_size):
            self._request(
                "POST",
                "brands",
                params={"on_conflict": "page_id"},
                json_body=brand_rows[i : i + chunk_size],
                prefer="resolution=merge-duplicates,return=minimal",
            )

        # 3. Upsert canonical ads (preserves DB default first_seen_at on existing rows)
        ad_rows: List[Dict[str, Any]] = []
        snapshot_rows: List[Dict[str, Any]] = []
        for ad in ads:
            ad_rows.append(
                {
                    "ad_archive_id": ad.ad_archive_id,
                    "page_id": ad.page_id,
                    "page_name": ad.page_name,
                    "content_hash": ad.content_hash,
                    "industry": ad.industry,
                    "ad_copy": ad.ad_copy,
                    "headline": ad.headline,
                    "raw_hook": ad.raw_hook,
                    "media_type": ad.media_type,
                    "media_thumb_url": ad.media_thumb_url,
                    "link_url": ad.link_url,
                    "cta_type": ad.cta_type,
                    "cta_text": ad.cta_text,
                    "primary_cta": ad.primary_cta,
                    "publisher_platforms": ad.publisher_platforms,
                    "is_active": ad.is_active,
                    "start_date": ad.start_date.isoformat() if ad.start_date else None,
                    "end_date": ad.end_date.isoformat() if ad.end_date else None,
                    "days_active": ad.days_active,
                    "collation_count": ad.collation_count,
                    "price_pkr": ad.price_pkr,
                    "discount_pct": ad.discount_pct,
                    "has_cod": ad.has_cod,
                    "has_open_parcel": ad.has_open_parcel,
                    "has_free_delivery": ad.has_free_delivery,
                    "has_whatsapp": ad.has_whatsapp,
                    "whatsapp_number": ad.whatsapp_number,
                    "language": ad.language,
                    "hook_type": ad.hook_type,
                    "season_tag": ad.season_tag,
                    "pk_confidence": ad.pk_confidence,
                    "last_seen_at": now_iso,
                    "search_query": ad.search_query,
                }
            )
            snapshot_rows.append(
                {
                    "ad_archive_id": ad.ad_archive_id,
                    "snapshot_date": today_str,
                    "is_active": ad.is_active,
                    "days_active": ad.days_active,
                    "collation_count": ad.collation_count,
                }
            )

        for i in range(0, len(ad_rows), chunk_size):
            self._request(
                "POST",
                "ads",
                params={"on_conflict": "ad_archive_id"},
                json_body=ad_rows[i : i + chunk_size],
                prefer="resolution=merge-duplicates,return=minimal",
            )

        # 4. Upsert daily longitudinal checkpoints
        for i in range(0, len(snapshot_rows), chunk_size):
            self._request(
                "POST",
                "ad_snapshots",
                params={"on_conflict": "ad_archive_id,snapshot_date"},
                json_body=snapshot_rows[i : i + chunk_size],
                prefer="resolution=merge-duplicates,return=minimal",
            )

        # 5. Refresh cached brand rollup stats via SQL RPC
        try:
            self._request("POST", "rpc/refresh_brand_rollups", json_body={})
        except Exception as exc:
            logger.debug("refresh_brand_rollups RPC skipped: %s", exc)

        inserted_new = sum(1 for aid in all_ids if aid not in existing_ids)
        updated_existing = len(all_ids) - inserted_new
        return inserted_new, updated_existing
