"""퇴직금·퇴직소득세 독립 검산 (파이썬 구현).

calc.js와 다른 코드로 같은 법령을 구현해, 두 구현의 결과가 일치하는지
test/verify.py에서 맞대어 봅니다. 단독 실행하면 대표 사례 표를 출력합니다.

  python3 severance/test/reference.py
"""
from __future__ import annotations

import calendar
import datetime as dt
import math

MIN_WAGE = {2026: 10320, 2027: 10700}
MONTHLY_HOURS = 209
BONUS_MONTHS = 0.25  # 3/12


def _d(s: str) -> dt.date:
    y, m, d = (int(x) for x in s.split("-"))
    return dt.date(y, m, d)


def _add_months(d: dt.date, n: int) -> dt.date:
    y = d.year + (d.month - 1 + n) // 12
    m = (d.month - 1 + n) % 12 + 1
    day = min(d.day, calendar.monthrange(y, m)[1])
    return dt.date(y, m, day)


def wage_window(last_work: str):
    """퇴직일(마지막 근무일+1) 전 3개월: (시작일, 일수)."""
    term = _d(last_work) + dt.timedelta(days=1)
    start = _add_months(term, -3)
    return start, (term - start).days


def tenure(hire: str, last_work: str):
    h, term = _d(hire), _d(last_work) + dt.timedelta(days=1)
    days = (term - h).days
    months = (term.year - h.year) * 12 + (term.month - h.month)
    if term.day > h.day:
        months += 1
    months = max(0, months)
    years = max(1, math.ceil(months / 12))
    return days, months, years


def monthly_hours(weekly: float) -> float:
    if weekly >= 40:
        return MONTHLY_HOURS
    return round(weekly * 1.2 * 365 / 7 / 12, 1)


def ordinary_daily(monthly_ordinary: float, weekly: float) -> int:
    mh = monthly_hours(weekly)
    dh = 8 if weekly >= 40 else weekly / 5
    return math.floor(monthly_ordinary / mh * dh)


def tenure_deduction(years: int) -> int:
    if years <= 5:
        return 1_000_000 * years
    if years <= 10:
        return 5_000_000 + 2_000_000 * (years - 5)
    if years <= 20:
        return 15_000_000 + 2_500_000 * (years - 10)
    return 40_000_000 + 3_000_000 * (years - 20)


def conversion_deduction(conv: float) -> float:
    bands = [
        (8_000_000, 0.0, 0),
        (70_000_000, 0.60, 8_000_000),
        (100_000_000, 0.55, 45_200_000),
        (300_000_000, 0.45, 61_700_000),
        (float("inf"), 0.35, 151_700_000),
    ]
    if conv <= 8_000_000:
        return conv
    prev = 0
    for upto, rate, base in bands:
        if conv <= upto:
            return base + (conv - prev) * rate
        prev = upto
    return conv


def rate_apply(base: float) -> float:
    brackets = [
        (14_000_000, 0.06, 0),
        (50_000_000, 0.15, 1_260_000),
        (88_000_000, 0.24, 5_760_000),
        (150_000_000, 0.35, 15_440_000),
        (300_000_000, 0.38, 19_940_000),
        (500_000_000, 0.40, 25_940_000),
        (1_000_000_000, 0.42, 35_940_000),
        (float("inf"), 0.45, 65_940_000),
    ]
    for upto, rate, cum in brackets:
        if base <= upto:
            return max(0.0, base * rate - cum)
    return 0.0


def retirement_tax(gross: float, years: int) -> dict:
    y = max(1, years)
    ded = min(gross, float(tenure_deduction(y)))
    conv = max(0.0, gross - ded) * 12 / y
    conv_ded = min(conv, conversion_deduction(conv))
    taxable = max(0.0, conv - conv_ded)
    conv_tax = rate_apply(taxable)
    tax = math.floor(conv_tax / 12 * y)
    local = math.floor(tax * 0.10)
    return {
        "tenure_deduction": ded,
        "conversion": conv,
        "conversion_deduction": conv_ded,
        "taxable": taxable,
        "conversion_tax": conv_tax,
        "tax": tax,
        "local_tax": local,
        "total": tax + local,
    }


def compute(
    hire: str,
    last_work: str,
    wage3m: float,
    weekly: float = 40,
    annual_bonus: float = 0,
    prior_leave_pay: float = 0,
    monthly_ordinary: float = 0,
) -> dict:
    days, months, years = tenure(hire, last_work)
    start, wdays = wage_window(last_work)
    total = wage3m + annual_bonus * BONUS_MONTHS + prior_leave_pay * BONUS_MONTHS
    avg = total / wdays
    ord_d = ordinary_daily(monthly_ordinary, weekly) if monthly_ordinary > 0 else 0
    apply_d = max(avg, ord_d)
    eligible = days >= 365 and weekly >= 15
    gross = math.floor(apply_d * 30 * days / 365) if eligible else 0
    tax = retirement_tax(gross, years)
    return {
        "days": days,
        "months": months,
        "years": years,
        "window_days": wdays,
        "window_start": start.isoformat(),
        "wage_total": math.floor(total),
        "avg_daily": avg,
        "ordinary_daily": ord_d,
        "apply_daily": apply_d,
        "ordinary_wins": ord_d > avg,
        "eligible": eligible,
        "gross": gross,
        "tax": tax,
        "net": gross - tax["total"],
    }


CASES = [
    dict(name="10년·1,200만·상여 400만", hire="2017-01-02", last_work="2026-12-31",
         wage3m=12_000_000, annual_bonus=4_000_000, prior_leave_pay=1_200_000,
         monthly_ordinary=4_000_000),
    dict(name="1년 미만(364일)", hire="2026-01-01", last_work="2026-12-30", wage3m=9_000_000),
    dict(name="1년(365일)", hire="2026-01-01", last_work="2026-12-31", wage3m=9_000_000),
    dict(name="5년·월 300만", hire="2022-01-01", last_work="2026-12-31", wage3m=9_000_000),
    dict(name="20년·1억", hire="2007-01-01", last_work="2026-12-31", wage3m=25_000_000),
    dict(name="주 14시간(미적용)", hire="2020-01-01", last_work="2026-12-31", wage3m=2_000_000, weekly=14),
    dict(name="주 20시간 단시간", hire="2021-01-01", last_work="2026-12-31", wage3m=4_000_000,
         weekly=20, monthly_ordinary=1_600_000),
    dict(name="통상임금이 더 큰 경우", hire="2016-01-01", last_work="2026-12-31", wage3m=6_000_000,
         monthly_ordinary=6_000_000),
]


if __name__ == "__main__":
    print(f"{'사례':26} {'재직일':>6} {'근속':>3} {'평균임금':>10} {'퇴직금':>13} {'퇴직소득세':>11} {'실수령':>13}")
    for c in CASES:
        r = compute(**{k: v for k, v in c.items() if k != "name"})
        print(f"{c['name']:26} {r['days']:>6} {r['years']:>3} "
              f"{r['apply_daily']:>10,.0f} {r['gross']:>13,} "
              f"{r['tax']['total']:>11,} {r['net']:>13,}")
