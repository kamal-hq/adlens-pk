"""CLI & GitHub Actions entrypoint for AdLens PK v2 zero-garbage ingestion."""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import List

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from pipeline.config import CANONICAL_INDUSTRIES, INDUSTRY_SEARCH_SEEDS, IndustrySlug, settings
from pipeline.enrich.pipeline import process_raw_ads
from pipeline.schemas import EnrichedAd, RawMetaAd, ScrapeRunSummary
from pipeline.scraper.graphql_client import scrape_meta_graphql
from pipeline.storage.supabase_repo import SupabaseRepository

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("pipeline.run_ingest")


def _print_quality_scorecard(
    enriched: List[EnrichedAd],
    summary: ScrapeRunSummary,
) -> None:
    print("\n" + "=" * 68)
    print("  ADLENS PK v2 — ZERO-GARBAGE INGESTION QUALITY SCORECARD")
    print("=" * 68)
    print(f"  Industries targeted : {', '.join(summary.industries_targeted)}")
    print(f"  Raw intercepted     : {summary.raw_intercepted}")
    print(f"  Accepted (clean PK) : {summary.accepted_count}")
    print(f"  Rejected (blocked)  : {summary.rejected_count}")
    if summary.rejection_breakdown:
        print(f"  Rejection breakdown : {dict(sorted(summary.rejection_breakdown.items(), key=lambda kv: -kv[1]))}")
    print(f"  DB Inserted / Upd   : {summary.inserted_new} new / {summary.updated_existing} updated")

    if enriched:
        n = len(enriched)
        real_ids = sum(1 for a in enriched if a.ad_archive_id.isdigit())
        valid_days = sum(1 for a in enriched if a.days_active is not None and a.days_active >= 1)
        cod_cnt = sum(1 for a in enriched if a.has_cod)
        wa_cnt = sum(1 for a in enriched if a.has_whatsapp)
        price_cnt = sum(1 for a in enriched if a.price_pkr is not None)
        print("-" * 68)
        print(f"  Real Meta IDs       : {real_ids}/{n} ({real_ids/n*100:.1f}%)")
        print(f"  Valid days_active   : {valid_days}/{n} ({valid_days/n*100:.1f}%)")
        print(f"  COD detected        : {cod_cnt}/{n} ({cod_cnt/n*100:.1f}%)")
        print(f"  WhatsApp detected   : {wa_cnt}/{n} ({wa_cnt/n*100:.1f}%)")
        print(f"  PKR Price detected  : {price_cnt}/{n} ({price_cnt/n*100:.1f}%)")
        print("  Industry split      :", dict(Counter(a.industry for a in enriched)))
        print("  Hook distribution   :", dict(Counter(a.hook_type for a in enriched)))
        print("  Language split      :", dict(Counter(a.language for a in enriched)))
        print("  Media format split  :", dict(Counter(a.media_type for a in enriched)))
    print("=" * 68 + "\n")


_MAJOR_PK_CITIES = ("karachi", "lahore", "islamabad", "rawalpindi", "multan")


def _apply_cycle_modifier(query: str, industry: IndustrySlug, cycle_idx: int) -> str:
    """Append a non-redundant Pakistan commercial/city modifier across multi-day passes."""
    q_low = query.lower()
    if cycle_idx == 1:
        if industry in ("real_estate", "education"):
            if not any(c in q_low for c in _MAJOR_PK_CITIES):
                return f"{query} Islamabad"
        elif "cod" not in q_low and "cash on delivery" not in q_low and "installment" not in q_low:
            return f"{query} COD"
    elif cycle_idx == 2:
        if not any(c in q_low for c in _MAJOR_PK_CITIES):
            return f"{query} Karachi"
    elif cycle_idx == 3:
        if not any(c in q_low for c in _MAJOR_PK_CITIES):
            return f"{query} Lahore"
    return query


def select_rotated_seeds(
    industry: IndustrySlug,
    queries_per_industry: int,
    seed_slot: int | None = None,
    now: datetime | None = None,
) -> List[str]:
    """Rotate across all configured Pakistani search seeds every 8 hours with multi-cycle modifiers."""
    all_seeds = INDUSTRY_SEARCH_SEEDS.get(industry, [])
    n = len(all_seeds)
    if n == 0 or queries_per_industry <= 0:
        return []
    ref_now = now or datetime.now(timezone.utc)
    slot = seed_slot if seed_slot is not None else int(ref_now.timestamp() // (8 * 3600))
    take = min(queries_per_industry, n)
    slots_per_pass = max(1, (n + take - 1) // take)
    cycle_idx = (slot // slots_per_pass) % 4
    pass_slot = slot % slots_per_pass
    start = (pass_slot * take) % n
    return [
        _apply_cycle_modifier(all_seeds[(start + i) % n], industry, cycle_idx)
        for i in range(take)
    ]


async def run_ingestion(
    industries: List[IndustrySlug],
    queries_per_industry: int = 2,
    max_ads_per_query: int = 25,
    dry_run: bool = False,
    headless: bool = True,
    save_json_path: str | None = None,
    seed_slot: int | None = None,
) -> ScrapeRunSummary:
    summary = ScrapeRunSummary(
        started_at=datetime.now(timezone.utc),
        industries_targeted=list(industries),
        status="running",
    )
    repo = SupabaseRepository()
    run_id = None if dry_run or not repo.is_configured else repo.start_scrape_run(list(industries))

    all_raw: List[RawMetaAd] = []
    errors: List[str] = []
    slot_used = seed_slot if seed_slot is not None else int(datetime.now(timezone.utc).timestamp() // (8 * 3600))
    logger.info("Using 8h seed rotation slot=%d", slot_used)

    for ind in industries:
        seeds = select_rotated_seeds(ind, queries_per_industry, seed_slot=slot_used)
        logger.info("Seeds for %s: %s", ind, seeds)
        for query in seeds:
            try:
                batch = await scrape_meta_graphql(
                    query=query,
                    seed_industry=ind,
                    max_ads=max_ads_per_query,
                    active_only=True,
                    headless=headless,
                )
                all_raw.extend(batch)
                await asyncio.sleep(1.5)
            except Exception as exc:
                msg = f"{ind}/{query}: {exc}"
                logger.error("Scrape error: %s", msg)
                errors.append(msg)

    summary.raw_intercepted = len(all_raw)
    enriched, rejections = process_raw_ads(all_raw)
    summary.accepted_count = len(enriched)
    summary.rejected_count = sum(rejections.values())
    summary.rejection_breakdown = rejections

    if save_json_path:
        out = Path(save_json_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(
            json.dumps([a.model_dump(mode="json") for a in enriched], indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        logger.info("Saved %d clean ads to %s", len(enriched), out)

    if not dry_run and repo.is_configured and enriched:
        try:
            inserted, updated = repo.upsert_ads_batch(enriched)
            summary.inserted_new = inserted
            summary.updated_existing = updated
        except Exception as exc:
            errors.append(f"supabase_upsert: {exc}")
            logger.error("Supabase upsert failed: %s", exc)
    elif not dry_run and not repo.is_configured:
        logger.warning("Supabase env vars not set — running in local dry-run mode.")

    summary.finished_at = datetime.now(timezone.utc)
    if errors and summary.accepted_count == 0:
        summary.status = "failed"
    elif errors:
        summary.status = "partial"
    else:
        summary.status = "success"
    summary.error_summary = "; ".join(errors)[:500] if errors else None

    if run_id is not None:
        repo.finish_scrape_run(run_id, summary)

    _print_quality_scorecard(enriched, summary)
    return summary


def main() -> int:
    parser = argparse.ArgumentParser(description="AdLens PK v2 Zero-Garbage Ingestion Pipeline")
    parser.add_argument(
        "--industries",
        type=str,
        default=",".join(CANONICAL_INDUSTRIES),
        help="Comma-separated canonical industry slugs",
    )
    parser.add_argument("--queries-per-industry", type=int, default=2)
    parser.add_argument("--max-per-query", type=int, default=settings.PIPELINE_MAX_ADS_PER_QUERY)
    parser.add_argument("--dry-run", action="store_true", help="Skip Supabase writes")
    parser.add_argument("--headed", action="store_true", help="Show Chromium window")
    parser.add_argument("--save-json", type=str, default=None, help="Optional JSON output path")
    parser.add_argument("--seed-slot", type=int, default=None, help="Optional 8h seed rotation slot override")
    args = parser.parse_args()

    requested = [s.strip().lower() for s in args.industries.split(",") if s.strip()]
    valid_industries: List[IndustrySlug] = [
        ind for ind in requested if ind in CANONICAL_INDUSTRIES  # type: ignore[misc]
    ]
    if not valid_industries:
        logger.error("No valid canonical industries specified. Valid: %s", CANONICAL_INDUSTRIES)
        return 1

    summary = asyncio.run(
        run_ingestion(
            industries=valid_industries,
            queries_per_industry=args.queries_per_industry,
            max_ads_per_query=args.max_per_query,
            dry_run=args.dry_run,
            headless=not args.headed,
            save_json_path=args.save_json,
            seed_slot=args.seed_slot,
        )
    )
    return 0 if summary.status in ("success", "partial") else 1


if __name__ == "__main__":
    raise SystemExit(main())
