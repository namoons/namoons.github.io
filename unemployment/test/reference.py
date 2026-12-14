"""실업급여(구직급여) 독립 검산 (파이썬 구현).

calc.js와 다른 코드로 같은 법령을 구현해 두 결과를 맞대어 봅니다.
  python3 unemployment/test/reference.py
"""
from __future__ import annotations

import calendar
import datetime as dt
import math

MIN_WAGE = {2026: 10320, 2027: 10700}
CAP_BASE = 113_500
REFORM_FACTOR = 1.374
BENEFIT_RATE = 0.6
FLOOR_RATE = 0.8
WAIT_DAYS = 14
MIN_INSURED_DAYS = 180
PAYABLE = [
    (12, 120, 120),
    (36, 150, 180),
    (60, 180, 210),
    (120, 210, 240),
    (float("inf"), 240, 270),
]


def _d(s: str) -> dt.date:
    y, m, d = (int(x) for x in s.split("-"))
    return dt.date(y, m, d)


def _add_months(d: dt.date, n: int) -> dt.date:
    y = d.year + (d.month - 1 + n) // 12
    m = (d.month - 1 + n) % 12 + 1
    return dt.date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def wage_window(last_work: str):
    term = _d(last_work) + dt.timedelta(days=1)
    start = _add_months(term, -3)
    return start, (term - start).days


def payable_days(months: float, age: float, disabled: bool = False) -> int:
    over = age >= 50 or disabled
    for upto, under, over_days in PAYABLE:
        if months < upto:
            return over_days if over else under
    return 270 if over else 240


def compute(
    last_work: str,
    age: float,
    insured_months: float,
    wage3m: float,
    daily_hours: float = 8,
    reason: str = "involuntary",
    reform: bool = False,
    disabled: bool = False,
) -> dict:
    term = _d(last_work) + dt.timedelta(days=1)
    year = term.year
    mw = MIN_WAGE.get(year, MIN_WAGE[2027])
    start, wdays = wage_window(last_work)
    raw = wage3m / wdays if wdays else 0.0
    cap_base = math.floor(mw * 8 * REFORM_FACTOR) if (reform and year >= 2027) else CAP_BASE
    base = min(raw, cap_base)
    day60 = base * BENEFIT_RATE
    floor = mw * daily_hours * FLOOR_RATE
    day = math.floor(max(day60, floor))
    eligible = insured_months * 30 >= MIN_INSURED_DAYS and reason != "voluntary"
    days = payable_days(insured_months, age, disabled)
    return {
        "year": year,
        "min_wage": mw,
        "window_days": wdays,
        "window_start": start.isoformat(),
        "raw_base": raw,
        "cap_base": cap_base,
        "cap_applied": raw > cap_base,
        "base": base,
        "day60": day60,
        "floor": floor,
        "floor_applied": day60 < floor,
        "day": day,
        "eligible": eligible,
        "payable": days,
        "total": day * days if eligible else 0,
        "early": math.floor(day * days * 0.5) if eligible else 0,
    }


CASES = [
    ("2026 · 만45 · 10년 · 월400", dict(last_work="2026-12-31", age=45, insured_months=120, wage3m=12_000_000)),
    ("2026 · 만52 · 5년 · 월300", dict(last_work="2026-12-31", age=52, insured_months=60, wage3m=9_000_000)),
    ("2026 · 단시간 4시간", dict(last_work="2026-12-31", age=30, insured_months=30, wage3m=2_400_000, daily_hours=4)),
    ("2027 · 현행 상한", dict(last_work="2027-01-31", age=45, insured_months=120, wage3m=12_000_000)),
    ("2027 · 개정안 상한", dict(last_work="2027-01-31", age=45, insured_months=120, wage3m=12_000_000, reform=True)),
    ("180일 미달(5개월)", dict(last_work="2026-12-31", age=35, insured_months=5, wage3m=9_000_000)),
    ("자발적 퇴사", dict(last_work="2026-12-31", age=35, insured_months=24, wage3m=9_000_000, reason="voluntary")),
    ("만50세 경계(49/50)", dict(last_work="2026-12-31", age=50, insured_months=48, wage3m=10_000_000)),
    ("1년 미만(11개월)", dict(last_work="2026-12-31", age=29, insured_months=11, wage3m=7_000_000)),
]


if __name__ == "__main__":
    print(f"{'사례':24} {'상한':>10} {'기초일액':>10} {'일액':>8} {'하한적용':>6} {'일수':>4} {'총액':>12}")
    for name, kw in CASES:
        r = compute(**kw)
        print(f"{name:24} {r['cap_base']:>10,} {r['base']:>10,.0f} {r['day']:>8,} "
              f"{'예' if r['floor_applied'] else '-':>6} {r['payable']:>4} {r['total']:>12,}")
