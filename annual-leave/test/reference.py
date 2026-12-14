"""연차수당 독립 검산 (파이썬 구현).

  python3 annual-leave/test/reference.py
"""
from __future__ import annotations

import datetime as dt
import math

BASE_DAYS = 15
UNDER_ONE_YEAR_MAX = 11
BONUS_FROM_YEARS = 3
BONUS_EVERY_YEARS = 2
MAX_DAYS = 25
MONTHLY_HOURS = 209


def _d(s: str) -> dt.date:
    y, m, d = (int(x) for x in s.split("-"))
    return dt.date(y, m, d)


def service(hire: str, base: str):
    h, b = _d(hire), _d(base)
    months = (b.year - h.year) * 12 + (b.month - h.month)
    if b.day < h.day:
        months -= 1
    months = max(0, months)
    return (b - h).days + 1, months, months // 12


def accrued_days(months: int, years: int) -> int:
    if years < 1:
        return min(months, UNDER_ONE_YEAR_MAX)
    bonus = math.floor((years - 1) / BONUS_EVERY_YEARS) if years >= BONUS_FROM_YEARS else 0
    return min(BASE_DAYS + bonus, MAX_DAYS)


def monthly_hours(weekly: float) -> float:
    if weekly >= 40:
        return MONTHLY_HOURS
    return round(weekly * 1.2 * 365 / 7 / 12, 1)


def daily_ordinary(monthly_ordinary: float, weekly: float) -> int:
    mh = monthly_hours(weekly)
    dh = 8 if weekly >= 40 else weekly / 5
    return math.floor(monthly_ordinary / mh * dh)


def compute(hire: str, base: str, monthly_ordinary: float, weekly: float = 40,
            used: float = 0, unused: float | None = None) -> dict:
    days, months, years = service(hire, base)
    acc = accrued_days(months, years)
    un = unused if (unused is not None and unused > 0) else max(0.0, acc - used)
    daily = daily_ordinary(monthly_ordinary, weekly)
    return {
        "days": days, "months": months, "years": years, "accrued": acc,
        "unused": un, "daily": daily, "pay": math.floor(un * daily),
        "monthly_hours": monthly_hours(weekly),
    }


CASES = [
    ("3년 · 월300 · 5일 미사용", dict(hire="2024-01-01", base="2026-12-31", monthly_ordinary=3_000_000, used=0, unused=5)),
    ("10년 · 월500 · 10일 미사용", dict(hire="2017-01-01", base="2026-12-31", monthly_ordinary=5_000_000, used=0, unused=10)),
    ("7개월 · 월240 · 3일", dict(hire="2026-06-01", base="2026-12-31", monthly_ordinary=2_400_000, used=0, unused=3)),
    ("주20시간 · 월120 · 4일", dict(hire="2024-01-01", base="2026-12-31", monthly_ordinary=1_200_000, weekly=20, used=0, unused=4)),
    ("21년 · 월600 · 발생 25일", dict(hire="2005-04-01", base="2026-12-31", monthly_ordinary=6_000_000, used=5)),
    ("1년차 12개월 · 월300", dict(hire="2025-12-01", base="2026-12-31", monthly_ordinary=3_000_000, used=0)),
]

if __name__ == "__main__":
    print(f"{'사례':28} {'근속':>10} {'발생':>4} {'미사용':>5} {'1일 통상':>9} {'수당':>12}")
    for name, kw in CASES:
        r = compute(**kw)
        print(f"{name:28} {r['years']}년{r['months'] % 12}월 {r['accrued']:>4} {r['unused']:>5} "
              f"{r['daily']:>9,} {r['pay']:>12,}")
