"""Accurate 2025–2028 Pakistani commercial & Hijri calendar season tagger.

Replaces v1's broken hardcoded-month logic (lunar Islamic holidays shift ~11 days/year).
"""

from __future__ import annotations

from datetime import date, datetime
from typing import List, Tuple

# Explicit Hijri & major Pakistani retail windows (inclusive YYYY-MM-DD bounds)
_CALENDAR_WINDOWS: List[Tuple[date, date, str]] = [
    # 2025
    (date(2025, 2, 20), date(2025, 3, 29), "ramzan"),
    (date(2025, 3, 30), date(2025, 4, 12), "eid_ul_fitr"),
    (date(2025, 5, 25), date(2025, 6, 15), "eid_ul_adha"),
    # 2026
    (date(2026, 2, 10), date(2026, 3, 19), "ramzan"),
    (date(2026, 3, 20), date(2026, 4, 2), "eid_ul_fitr"),
    (date(2026, 5, 14), date(2026, 6, 4), "eid_ul_adha"),
    # 2027
    (date(2027, 1, 30), date(2027, 3, 8), "ramzan"),
    (date(2027, 3, 9), date(2027, 3, 22), "eid_ul_fitr"),
    (date(2027, 5, 3), date(2027, 5, 24), "eid_ul_adha"),
    # 2028
    (date(2028, 1, 20), date(2028, 2, 26), "ramzan"),
    (date(2028, 2, 27), date(2028, 3, 10), "eid_ul_fitr"),
    (date(2028, 4, 22), date(2028, 5, 13), "eid_ul_adha"),
]


def tag_season(dt: datetime | date | None) -> str:
    """Tag a UTC date/datetime with the active Pakistani retail season."""
    if dt is None:
        return "regular"
    d = dt.date() if isinstance(dt, datetime) else dt

    # 1. Exact lunar Hijri peak windows take precedence
    for start, end, tag in _CALENDAR_WINDOWS:
        if start <= d <= end:
            return tag

    # 2. Fixed Pakistani commercial peaks
    if d.month == 8 and 1 <= d.day <= 20:
        return "independence_day"
    if d.month == 11 and 5 <= d.day <= 30:
        return "blessed_friday_1111"
    if d.month in (12, 1):
        return "winter_sale"
    if d.month in (3, 4, 5):
        return "summer_lawn"

    return "regular"
