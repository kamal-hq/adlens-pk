"""Headless Playwright client with network-first Meta Ad Library GraphQL interception."""

from __future__ import annotations

import base64
import logging
import os
import random
import tempfile
import urllib.parse
from pathlib import Path
from typing import Dict, List, Optional

from playwright.async_api import async_playwright

from pipeline.config import IndustrySlug, settings
from pipeline.schemas import RawMetaAd
from pipeline.scraper.dom_fallback import extract_dom_fallback_ads
from pipeline.scraper.parser import find_ad_nodes, parse_graphql_ad_node, parse_json_stream

logger = logging.getLogger(__name__)

_MAX_GRAPHQL_RESPONSE_BYTES = 5 * 1024 * 1024  # 5 MB safety cap per response

_LAUNCH_ARGS = [
    "--disable-blink-features=AutomationControlled",
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--disable-infobars",
    "--window-size=1366,768",
]

_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)


def _resolve_storage_state_file() -> Optional[Path]:
    """Decode optional META_STORAGE_STATE_B64 secret into a temp file for CI runs."""
    b64_val = settings.META_STORAGE_STATE_B64
    if not b64_val:
        return None
    try:
        decoded = base64.b64decode(b64_val)
        tmp = tempfile.NamedTemporaryFile(delete=False, suffix=".json", prefix="meta_state_")
        tmp.write(decoded)
        tmp.close()
        try:
            os.chmod(tmp.name, 0o600)
        except OSError:
            pass
        return Path(tmp.name)
    except Exception as exc:
        logger.warning("Failed to decode META_STORAGE_STATE_B64: %s", exc)
        return None


async def scrape_meta_graphql(
    query: str,
    seed_industry: IndustrySlug = "general",
    max_ads: int = 35,
    active_only: bool = True,
    headless: Optional[bool] = None,
    max_scrolls: int = 5,
) -> List[RawMetaAd]:
    """Intercept Meta Ad Library GraphQL JSON responses for Pakistan (country=PK)."""
    use_headless = settings.PIPELINE_HEADLESS if headless is None else headless
    active_status = "active" if active_only else "all"
    url = (
        f"https://www.facebook.com/ads/library/"
        f"?active_status={active_status}&ad_type=all&country=PK"
        f"&q={urllib.parse.quote(query)}"
    )

    ads_by_id: Dict[str, RawMetaAd] = {}
    graphql_responses = 0
    temp_state_path = _resolve_storage_state_file()

    try:
        async with async_playwright() as pw:
            browser = await pw.chromium.launch(headless=use_headless, args=_LAUNCH_ARGS)
            ctx_kwargs = {
                "locale": "en-PK",
                "timezone_id": "Asia/Karachi",
                "viewport": {"width": 1366, "height": 768},
                "user_agent": _USER_AGENT,
            }
            if temp_state_path and temp_state_path.exists():
                ctx_kwargs["storage_state"] = str(temp_state_path)

            context = await browser.new_context(**ctx_kwargs)
            page = await context.new_page()
            await page.add_init_script("delete Object.getPrototypeOf(navigator).webdriver")

            async def _on_response(response) -> None:
                nonlocal graphql_responses
                resp_url = response.url
                if "/api/graphql" not in resp_url and "/ads/library/async/search_ads" not in resp_url:
                    return
                if response.status != 200:
                    return
                try:
                    raw_bytes = await response.body()
                    if len(raw_bytes) > _MAX_GRAPHQL_RESPONSE_BYTES:
                        logger.warning("Skipping oversized GraphQL response (%d bytes)", len(raw_bytes))
                        return
                    text = raw_bytes.decode("utf-8", errors="replace")
                except Exception:
                    return
                graphql_responses += 1
                for obj in parse_json_stream(text):
                    for node in find_ad_nodes(obj):
                        parsed = parse_graphql_ad_node(
                            node,
                            search_query=query,
                            seed_industry=seed_industry,
                            extraction_source="graphql",
                        )
                        if parsed and parsed.ad_archive_id not in ads_by_id:
                            ads_by_id[parsed.ad_archive_id] = parsed

            page.on("response", _on_response)

            logger.info("Navigating (%s): %s", "headless" if use_headless else "headed", url)
            await page.goto(url, wait_until="domcontentloaded", timeout=45000)
            await page.wait_for_timeout(4500)

            # Inspect inline SSR JSON scripts on initial page load
            try:
                ssr_scripts = await page.evaluate(
                    """() => Array.from(document.querySelectorAll('script[type="application/json"]'))
                        .map(s => s.textContent || '')
                        .filter(t => t.includes('ad_archive_id') || t.includes('adArchiveID'))"""
                )
                for s_text in ssr_scripts:
                    for obj in parse_json_stream(s_text):
                        for node in find_ad_nodes(obj):
                            parsed = parse_graphql_ad_node(
                                node,
                                search_query=query,
                                seed_industry=seed_industry,
                                extraction_source="ssr",
                            )
                            if parsed and parsed.ad_archive_id not in ads_by_id:
                                ads_by_id[parsed.ad_archive_id] = parsed
            except Exception as exc:
                logger.debug("SSR script inspection skipped: %s", exc)

            # Scroll to trigger GraphQL pagination; stop early on stall or quota reached
            stagnant_scrolls = 0
            for _ in range(max_scrolls):
                if len(ads_by_id) >= max_ads:
                    break
                before = len(ads_by_id)
                await page.evaluate(
                    "window.scrollTo(0, (document.body || document.documentElement)?.scrollHeight || 0)"
                )
                await page.wait_for_timeout(random.randint(2200, 3400))
                if len(ads_by_id) == before:
                    stagnant_scrolls += 1
                    if stagnant_scrolls >= 2:
                        break
                else:
                    stagnant_scrolls = 0

            # Strict fallback ONLY if GraphQL/SSR produced zero results
            if not ads_by_id:
                logger.warning(
                    "GraphQL returned 0 ads for '%s' (%d GraphQL responses) — trying strict DOM fallback.",
                    query,
                    graphql_responses,
                )
                fallback_ads = await extract_dom_fallback_ads(
                    page, search_query=query, seed_industry=seed_industry
                )
                for ad in fallback_ads:
                    ads_by_id.setdefault(ad.ad_archive_id, ad)

            await browser.close()
    except Exception as exc:
        logger.error("Meta GraphQL scrape failed for query '%s': %s", query, exc)
    finally:
        if temp_state_path and temp_state_path.exists():
            try:
                temp_state_path.unlink()
            except OSError:
                pass

    results = list(ads_by_id.values())[:max_ads]
    logger.info(
        "Query '%s' [%s]: %d GraphQL responses -> %d canonical ads",
        query,
        seed_industry,
        graphql_responses,
        len(results),
    )
    return results
