"""Offline fixture-based test suite for AdLens PK v2 zero-garbage pipeline."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pytest

from pipeline.enrich.classifier import (
    classify_hook,
    classify_industry,
    detect_language,
    normalize_industry_label,
)
from pipeline.enrich.extractor import (
    compute_days_active,
    extract_discount_pct,
    extract_price_pkr,
)
from pipeline.enrich.pipeline import process_raw_ads
from pipeline.enrich.season_tagger import tag_season
from pipeline.quality.gate import compute_content_hash, evaluate_ad_quality
from pipeline.run_ingest import select_rotated_seeds
from pipeline.schemas import RawMetaAd
from pipeline.scraper.parser import find_ad_nodes, parse_graphql_ad_node, parse_json_stream

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "meta_graphql_sample.json"


def _load_fixture_nodes():
    return json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))


def test_parse_json_stream_handles_facebook_prefix_and_ndjson():
    raw = 'for (;;);{"a": 1}\n{"b": 2}\n'
    objs = parse_json_stream(raw)
    assert objs == [{"a": 1}, {"b": 2}]


def test_real_graphql_fixture_parsing_and_quality_gate():
    nodes = _load_fixture_nodes()
    assert len(nodes) == 5

    raw_ads = [
        parse_graphql_ad_node(n, search_query="lawn sale", seed_industry="fashion")
        for n in nodes
    ]
    raw_ads = [a for a in raw_ads if a is not None]
    assert len(raw_ads) == 5

    # Ad #0 is 'Games 4 Sale' ('Lawn Mowing Simulator' DPA, Games/toys, is_aaa_eligible=True)
    # Template placeholder '{{product.name}}' must be stripped/replaced from card title
    games_ad = raw_ads[0]
    assert games_ad.page_name == "Games 4 Sale"
    assert "{{" not in (games_ad.headline or "")
    assert games_ad.media_type == "dpa"

    # Full pipeline MUST reject 'Games 4 Sale' and keep genuine Pakistani fashion ads
    enriched, rejections = process_raw_ads(raw_ads, now=datetime(2026, 11, 22, tzinfo=timezone.utc))
    kept_names = {a.page_name for a in enriched}
    assert "Games 4 Sale" not in kept_names
    assert rejections.get("blocked_page_category", 0) >= 1
    assert "Fashion Drop" in kept_names
    assert "Saphhire textile" in kept_names

    # Verify Fashion Drop signals (WhatsApp CTA + COD + Open Parcel + 40% discount + Video)
    fd = next(a for a in enriched if a.page_name == "Fashion Drop")
    assert fd.ad_archive_id == "1718441079275663"
    assert fd.industry == "fashion"
    assert fd.media_type == "video"
    assert fd.has_whatsapp is True
    assert fd.primary_cta == "Send WhatsApp Message"
    assert fd.has_cod is True
    assert fd.has_open_parcel is True
    assert fd.discount_pct == 40
    assert fd.days_active is not None and fd.days_active > 100

    # Verify Saphhire textile NFKC Unicode bold font extraction ('𝗣𝗥𝗜𝗖𝗘 1750/-')
    saph = next(a for a in enriched if a.page_name == "Saphhire textile")
    assert saph.price_pkr == 1750
    assert saph.has_free_delivery is True
    assert saph.has_whatsapp is True


def test_nfkc_unicode_bold_fonts_and_pkr_formats():
    assert extract_price_pkr("Branded 𝐒𝐚𝐩𝐡𝐡𝐢𝐫𝐞 𝗣𝗥𝗜𝗖𝗘 1750/- Free Delivery") == 1750
    assert extract_discount_pct("𝗝𝘂𝘀𝘁 𝗗𝗿𝗼𝗽𝗽𝗲𝗱 | 𝐅𝐋𝐀𝐓 3𝟬% 𝗢𝗙𝗙") == 30
    assert extract_price_pkr("Winter suit Rs. 2,999 with COD") == 2999
    assert extract_price_pkr("Special offer Rs. 2.5k only") == 2500
    assert extract_price_pkr("DHA 5 Marla plot Rs. 7.5M installment") == 7_500_000
    assert extract_price_pkr("45 Lac booking plot Lahore") is None  # requires Rs./PKR prefix
    assert extract_price_pkr("Rs. 45 Lac booking plot Lahore") == 4_500_000
    assert extract_price_pkr("قیمت صرف روپے 1500 پورے پاکستان میں") == 1500


def test_deterministic_sha256_hash_and_quality_rejections():
    h1 = compute_content_hash("Rs. 1,499 Cash On Delivery!")
    h2 = compute_content_hash("  rs. 1,499   cash on delivery ")
    assert h1 == h2
    assert len(h1) == 32

    seen_ids, seen_hashes = set(), set()

    # Reject UI leak
    ui_leak_ad = RawMetaAd(
        ad_archive_id="1234567890123",
        page_id="999",
        page_name="Some Store PK",
        body_text="2 ads use this creative and text\nSee summary details\nRs. 1999 Lahore COD",
    )
    assert evaluate_ad_quality(ui_leak_ad, seen_ids, seen_hashes).reason == "ui_chrome_leak"

    # Reject broken page_name
    bad_page_ad = RawMetaAd(
        ad_archive_id="1234567890124",
        page_id="999",
        page_name="Video player",
        body_text="Winter lawn sale Rs. 2499 Cash on Delivery across Pakistan",
    )
    assert evaluate_ad_quality(bad_page_ad, seen_ids, seen_hashes).reason == "invalid_page_name"

    # Reject state media
    state_ad = RawMetaAd(
        ad_archive_id="1234567890125",
        page_id="999",
        page_name="Global News",
        body_text="Watch our broadcast live in Karachi and Lahore tonight.",
        state_media_run_label="China state-controlled media",
    )
    assert evaluate_ad_quality(state_ad, seen_ids, seen_hashes).reason == "state_media"

    # Reject duplicate content hash even with different ad_archive_id
    ad_a = RawMetaAd(
        ad_archive_id="1234567890126",
        page_id="777",
        page_name="Lahore Fabrics",
        body_text="Unstitched khaddar suit Rs. 2,499 with free delivery all Pakistan and COD.",
    )
    ad_b = ad_a.model_copy(update={"ad_archive_id": "1234567890127"})
    assert evaluate_ad_quality(ad_a, seen_ids, seen_hashes).accepted is True
    assert evaluate_ad_quality(ad_b, seen_ids, seen_hashes).reason == "duplicate_content_hash"


def test_honest_days_active_for_active_and_inactive_ads():
    now = datetime(2026, 11, 22, tzinfo=timezone.utc)
    active_ad = RawMetaAd(
        ad_archive_id="1",
        page_id="1",
        page_name="Brand PK",
        is_active=True,
        start_date=now - timedelta(days=45),
        end_date=now - timedelta(days=1),
    )
    assert compute_days_active(active_ad, now=now) == 45

    # Inactive ad from 2024 that only ran 10 days MUST NOT return 700+ days
    inactive_ad = RawMetaAd(
        ad_archive_id="2",
        page_id="1",
        page_name="Brand PK",
        is_active=False,
        start_date=datetime(2024, 5, 1, tzinfo=timezone.utc),
        end_date=datetime(2024, 5, 11, tzinfo=timezone.utc),
    )
    assert compute_days_active(inactive_ad, now=now) == 10

    # Inactive ad missing end_date returns None (never fabricates)
    inactive_missing = inactive_ad.model_copy(update={"end_date": None})
    assert compute_days_active(inactive_missing, now=now) is None


def test_honest_hook_classifier_no_problem_agitation_bias():
    assert classify_hook("Kya aap dull skin se pareshan hain?") == "curiosity_question"
    assert classify_hook("Limited stock left! Hurry up and order today.") == "urgency_fomo"
    assert classify_hook("Flat 40% off on all lawn suits — Rs. 1,999 only!") == "direct_offer"
    assert classify_hook("Say goodbye to hair fall with our herbal oil.") == "problem_agitation"
    assert classify_hook("Trusted by 10,000+ happy customers across Pakistan.") == "social_proof"
    assert classify_hook("New arrival stitched embroidered 3-piece lawn collection.") == "product_showcase"
    assert classify_hook("Discover timeless elegance crafted for the season.") == "lifestyle_brand"
    assert classify_hook("Visit our store in Gulberg Mall tomorrow afternoon.") == "other"


def test_language_industry_and_hijri_season_tagger():
    assert detect_language("Fauri order karein aur muft delivery hasil karein ghar baithe") == "roman_urdu"
    assert detect_language("پاکستان بھر میں مفت ڈلیوری دستیاب ہے") == "urdu"
    assert detect_language("Shop our new embroidered lawn collection today.") == "english"

    assert normalize_industry_label("Health & Beauty") == "beauty_health"
    assert normalize_industry_label("EdTech") == "education"
    assert normalize_industry_label("Food & Grocery") == "food_beverage"

    # Accurate 2026 Hijri shifts (Ramzan 2026 = Feb 10 - Mar 19, Eid-ul-Fitr = Mar 20 - Apr 2)
    assert tag_season(date(2026, 2, 25)) == "ramzan"
    assert tag_season(date(2026, 3, 22)) == "eid_ul_fitr"
    assert tag_season(date(2026, 5, 28)) == "eid_ul_adha"
    assert tag_season(date(2026, 8, 14)) == "independence_day"
    assert tag_season(date(2026, 11, 22)) == "blessed_friday_1111"
    assert tag_season(date(2026, 12, 15)) == "winter_sale"


def test_rotated_seeds_cover_all_queries_without_duplicates():
    from pipeline.config import CANONICAL_INDUSTRIES, INDUSTRY_SEARCH_SEEDS

    total_seeds = sum(len(INDUSTRY_SEARCH_SEEDS[ind]) for ind in CANONICAL_INDUSTRIES)
    assert total_seeds >= 100
    for ind in CANONICAL_INDUSTRIES:
        assert len(INDUSTRY_SEARCH_SEEDS[ind]) >= 12
        assert len(set(INDUSTRY_SEARCH_SEEDS[ind])) == len(INDUSTRY_SEARCH_SEEDS[ind])

    # Fashion has 14 seeds -> 7 slots x 2 queries cover all 14 uniquely in Pass 0
    fashion_batches = [select_rotated_seeds("fashion", 2, seed_slot=s) for s in range(7)]
    assert all(len(b) == 2 and len(set(b)) == 2 for b in fashion_batches)
    assert {q for b in fashion_batches for q in b} == set(INDUSTRY_SEARCH_SEEDS["fashion"])

    # Cycle 1..3 produce modified non-duplicate Pakistani queries across subsequent passes
    cycle0 = set(select_rotated_seeds("fashion", 2, seed_slot=0))
    cycle1 = set(select_rotated_seeds("fashion", 2, seed_slot=7))
    cycle2 = set(select_rotated_seeds("fashion", 2, seed_slot=14))
    cycle3 = set(select_rotated_seeds("fashion", 2, seed_slot=21))
    assert cycle0 != cycle1 and cycle1 != cycle2 and cycle2 != cycle3
    assert "lawn sale Pakistan COD" in cycle1
    assert any(q.endswith("Karachi") for q in cycle2)
    assert any(q.endswith("Lahore") for q in cycle3)

    # Timestamps 8 hours apart (01:00, 09:00, 17:00 UTC) advance monotonically across slots
    t0 = datetime(2026, 12, 5, 1, 0, tzinfo=timezone.utc)
    t1 = datetime(2026, 12, 5, 9, 0, tzinfo=timezone.utc)
    t2 = datetime(2026, 12, 5, 17, 0, tzinfo=timezone.utc)
    three_runs = [select_rotated_seeds("electronics", 2, now=ts) for ts in (t0, t1, t2)]
    assert len({q for batch in three_runs for q in batch}) == 6
