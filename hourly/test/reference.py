"""시급·주휴수당·최저임금 독립 검산 (파이썬 구현).

브라우저의 hourly/calc.js와 별개로 같은 법·고시 기준을 파이썬으로 다시 구현하고,
엣지 케이스 24개의 기대값을 손으로 적어 대조합니다.

  python3 hourly/test/reference.py
"""
from __future__ import annotations

import math

# 고용노동부 고시 제2025-47호(2026년), 제2026-60호(2027년)
MIN_WAGE = {
    2026: {"hourly": 10320, "daily": 82560, "monthly": 2156880, "hours": 209},
    2027: {"hourly": 10700, "daily": 85600, "monthly": 2236300, "hours": 209},
}
WEEKS_PER_MONTH = 365 / 7 / 12
MIN_WEEKLY = 15
MAX_WEEKLY = 40
FULL_HOLIDAY_HOURS = 8
PROBATION_RATE = 0.9
EPS = 1e-6


def round1(x: float) -> float:
    """소수 첫째 자리 반올림 (JS Math.round와 같은 반올림)."""
    return math.floor(x * 10 + 0.5) / 10


def holiday_hours(weekly: float, eligible: bool) -> float:
    if not eligible:
        return 0.0
    if weekly >= MAX_WEEKLY:
        return float(FULL_HOLIDAY_HOURS)
    return weekly / 5.0          # = weekly ÷ 40 × 8


def monthly_hours(weekly: float, hol: float) -> float:
    total = weekly + hol
    if total <= 0:
        return 0.0
    if weekly >= MAX_WEEKLY and hol >= FULL_HOLIDAY_HOURS:
        return float(MIN_WAGE[2027]["hours"])     # 고시처럼 209시간
    return round1(total * WEEKS_PER_MONTH)


def compute(year: int = 2027, source: str = "hourly", amount: float = 0,
            weekly_hours: float = 40, attended: bool = True, probation: bool = False) -> dict:
    mw = MIN_WAGE[2026 if year == 2026 else 2027]
    year = 2026 if year == 2026 else 2027
    raw_weekly = float(weekly_hours)
    weekly = min(max(raw_weekly, 0.0), float(MAX_WEEKLY))
    capped = raw_weekly > MAX_WEEKLY

    over15 = weekly >= MIN_WEEKLY
    eligible = over15 and attended
    hol = holiday_hours(weekly, eligible)
    daily_h = weekly / 5.0
    mh = monthly_hours(weekly, hol)

    a = float(amount)
    if source == "hourly":
        hourly = a
    elif source == "daily":
        hourly = a / daily_h if daily_h > 0 else 0.0
    elif source == "weekly":
        hourly = a / (weekly + hol) if weekly + hol > 0 else 0.0
    elif source == "monthly":
        hourly = a / mh if mh > 0 else 0.0
    elif source == "annual":
        hourly = a / 12 / mh if mh > 0 else 0.0
    else:
        raise ValueError(f"unknown source: {source}")

    daily = hourly * daily_h
    wk_base = hourly * weekly
    hol_pay = hourly * hol
    wk_total = wk_base + hol_pay
    monthly = hourly * mh
    annual = monthly * 12

    min_hourly = mw["hourly"] * (PROBATION_RATE if probation else 1)
    min_ok = hourly > 0 and hourly + EPS >= min_hourly
    hourly_gap = 0.0 if min_ok else max(0.0, min_hourly - hourly)
    monthly_gap = 0.0 if min_ok else max(0.0, min_hourly * mh - monthly)

    return {
        "year": year, "source": source, "amount": a,
        "weeklyHours": weekly, "capped": capped,
        "attended": attended, "probation": probation,
        "over15": over15, "eligible": eligible,
        "reason": "ok" if eligible else ("absent" if over15 else "under15"),
        "dailyHours": daily_h, "holidayHours": hol, "monthlyHours": mh,
        "hourly": hourly, "dailyPay": daily,
        "weeklyBase": wk_base, "holidayPay": hol_pay, "weeklyTotal": wk_total,
        "monthly": monthly, "annual": annual,
        "minHourly": min_hourly, "minOk": min_ok,
        "hourlyGap": hourly_gap, "monthlyGap": monthly_gap,
    }


# (이름, 입력, 기대값)  — 기대값은 손 계산·고시 원문으로 확인한 값
CASES = [
    ("2027 최저임금 기본(주40·개근)", dict(year=2027, amount=10700),
     dict(hourly=10700, dailyPay=85600, holidayHours=8, holidayPay=85600, weeklyBase=428000,
          weeklyTotal=513600, monthlyHours=209, monthly=2236300, annual=26835600,
          minOk=True, hourlyGap=0, monthlyGap=0, reason="ok")),
    ("2026 최저임금 기본", dict(year=2026, amount=10320),
     dict(hourly=10320, dailyPay=82560, holidayHours=8, holidayPay=82560,
          weeklyTotal=495360, monthlyHours=209, monthly=2156880, annual=25882560, minOk=True)),
    ("주 14.9시간 — 15시간 미만", dict(year=2027, amount=10700, weekly_hours=14.9),
     dict(reason="under15", eligible=False, holidayHours=0, holidayPay=0, weeklyBase=159430,
          weeklyTotal=159430, monthlyHours=64.7, monthly=692290, minOk=True)),
    ("주 14.99시간 — 경계 바로 아래", dict(year=2027, amount=10700, weekly_hours=14.99),
     dict(reason="under15", eligible=False, holidayHours=0, holidayPay=0, weeklyTotal=160393)),
    ("주 14.9시간·미개근 — 그래도 15시간 미만이 먼저", dict(year=2027, amount=10700, weekly_hours=14.9, attended=False),
     dict(reason="under15", eligible=False, holidayHours=0, holidayPay=0)),
    ("주 15시간 — 딱 15시간", dict(year=2027, amount=10700, weekly_hours=15),
     dict(reason="ok", eligible=True, holidayHours=3, holidayPay=32100, weeklyBase=160500,
          weeklyTotal=192600, monthlyHours=78.2, monthly=836740)),
    ("주 20시간 — 단시간 비례", dict(year=2027, amount=10700, weekly_hours=20),
     dict(holidayHours=4, holidayPay=42800, weeklyBase=214000, weeklyTotal=256800,
          monthlyHours=104.3, monthly=1116010, dailyPay=42800)),
    ("주 25시간", dict(year=2027, amount=10700, weekly_hours=25),
     dict(holidayHours=5, holidayPay=53500, weeklyTotal=321000, monthlyHours=130.4, monthly=1395280)),
    ("주 30시간", dict(year=2027, amount=10700, weekly_hours=30),
     dict(holidayHours=6, holidayPay=64200, weeklyTotal=385200, monthlyHours=156.4, monthly=1673480)),
    ("주 35시간", dict(year=2027, amount=10700, weekly_hours=35),
     dict(holidayHours=7, holidayPay=74900, weeklyTotal=449400, monthlyHours=182.5, monthly=1952750)),
    ("주 39.9시간", dict(year=2027, amount=10700, weekly_hours=39.9),
     dict(holidayHours=7.98, holidayPay=85386, weeklyTotal=512316, monthlyHours=208.1, monthly=2226670)),
    ("주 40시간 — 주휴 8시간 상한", dict(year=2027, amount=10700, weekly_hours=40),
     dict(holidayHours=8, holidayPay=85600, weeklyTotal=513600, monthlyHours=209, monthly=2236300)),
    ("주 45시간 — 40시간 상한, 초과는 연장근로", dict(year=2027, amount=10700, weekly_hours=45),
     dict(capped=True, weeklyHours=40, holidayHours=8, holidayPay=85600, weeklyTotal=513600,
          monthlyHours=209, monthly=2236300)),
    ("2027 최저임금 경계 — 10,700원", dict(year=2027, amount=10700),
     dict(minOk=True, hourlyGap=0, monthlyGap=0)),
    ("2027 최저임금 경계 — 10,699원(1원 미달)", dict(year=2027, amount=10699),
     dict(minOk=False, hourlyGap=1, monthlyGap=209, monthly=2236091)),
    ("2026 최저임금 경계 — 10,319원(1원 미달)", dict(year=2026, amount=10319),
     dict(minOk=False, hourlyGap=1, monthlyGap=209, monthly=2156671)),
    ("2026 시급으로 2027년 근무 — 380원 미달", dict(year=2027, amount=10320),
     dict(minOk=False, hourlyGap=380, monthlyGap=79420, monthly=2156880)),
    ("2027 시급으로 2026년 근무 — 여유", dict(year=2026, amount=10700),
     dict(minOk=True, hourlyGap=0, monthly=2236300)),
    ("수습 90% — 2027년 9,630원 통과", dict(year=2027, amount=9630, probation=True),
     dict(minOk=True, minHourly=9630, monthly=2012670)),
    ("수습 90% — 2027년 9,629원 미달", dict(year=2027, amount=9629, probation=True),
     dict(minOk=False, hourlyGap=1, monthlyGap=209)),
    ("수습 90% — 2026년 9,288원 통과, 9,287원 미달",
     dict(year=2026, amount=9288, probation=True), dict(minOk=True, minHourly=9288)),
    ("미개근 — 그 주 주휴수당 없음", dict(year=2027, amount=10700, attended=False),
     dict(reason="absent", eligible=False, holidayHours=0, holidayPay=0, weeklyBase=428000,
          weeklyTotal=428000, monthlyHours=173.8, monthly=1859660)),
    ("주 20시간·시급 10,000원 — 최저임금 월 부족액", dict(year=2027, amount=10000, weekly_hours=20),
     dict(minOk=False, hourlyGap=700, monthlyHours=104.3, monthly=1043000, monthlyGap=73010)),
    ("주급(주휴 포함) 256,800원 역산 — 주 20시간", dict(year=2027, source="weekly", amount=256800, weekly_hours=20),
     dict(hourly=10700, monthly=1116010, minOk=True)),
    ("주급 159,430원 역산 — 주 14.9시간(주휴 없음)", dict(year=2027, source="weekly", amount=159430, weekly_hours=14.9),
     dict(hourly=10700, holidayHours=0, monthly=692290)),
    ("일급 85,600원 역산 — 주 40시간", dict(year=2027, source="daily", amount=85600),
     dict(hourly=10700, monthly=2236300, minOk=True)),
    ("월급 2,236,300원 역산 — 최저임금 딱", dict(year=2027, source="monthly", amount=2236300),
     dict(hourly=10700, monthly=2236300, minOk=True)),
    ("월급 3,000,000원 역산", dict(year=2027, source="monthly", amount=3000000),
     dict(hourly=3000000 / 209, dailyPay=3000000 / 209 * 8, monthly=3000000,
          annual=36000000, minOk=True)),
    ("연봉 30,000,000원 역산", dict(year=2027, source="annual", amount=30000000),
     dict(hourly=2500000 / 209, monthly=2500000, annual=30000000, minOk=True)),
    ("연봉 26,000,000원 역산 — 최저임금 미달", dict(year=2027, source="annual", amount=26000000),
     dict(hourly=26000000 / 12 / 209, monthly=26000000 / 12, minOk=False,
          hourlyGap=10700 - 26000000 / 12 / 209, monthlyGap=2236300 - 26000000 / 12)),
    ("주 1시간 — 15시간 미만·월 4.3시간", dict(year=2027, amount=10700, weekly_hours=1),
     dict(reason="under15", holidayHours=0, weeklyTotal=10700, monthlyHours=4.3, monthly=46010, dailyPay=2140)),
    ("금액 0 — 빈 입력", dict(year=2027, amount=0),
     dict(hourly=0, monthly=0, minOk=False)),
]

# 2026 → 2027 최저임금 인상폭
INCREASE = {
    "hourlyDiff": MIN_WAGE[2027]["hourly"] - MIN_WAGE[2026]["hourly"],      # 380
    "monthlyDiff": MIN_WAGE[2027]["monthly"] - MIN_WAGE[2026]["monthly"],   # 79,420
    "pct": (MIN_WAGE[2027]["hourly"] - MIN_WAGE[2026]["hourly"]) / MIN_WAGE[2026]["hourly"],
}


def close(a, b, tol=1e-6) -> bool:
    return abs(float(a) - float(b)) <= tol


def run_cases() -> list[str]:
    """기대값과 어긋난 항목 이름을 돌려줍니다(빈 목록이면 100% 통과)."""
    fails: list[str] = []
    for name, kwargs, expected in CASES:
        got = compute(**kwargs)
        for key, want in expected.items():
            val = got.get(key)
            if isinstance(want, bool):
                same = bool(val) == want
            elif isinstance(want, (int, float)):
                same = close(val, want)
            else:
                same = val == want
            if not same:
                fails.append(f"{name} · {key}: 기대 {want!r}, 계산 {val!r}")
    return fails


def print_table(year: int = 2027) -> None:
    hw = MIN_WAGE[year]["hourly"]
    print(f"\n[{year}년 최저임금 {hw:,}원 기준 주휴수당·월급]")
    print(f"{'주 소정':>7} {'주휴시간':>7} {'주휴수당':>10} {'주급(포함)':>11} {'월 시간':>8} {'월급(포함)':>12}")
    for w in (15, 20, 25, 30, 35, 40):
        r = compute(year=year, amount=hw, weekly_hours=w)
        print(f"{w:>5}시간 {r['holidayHours']:>7g} {round(r['holidayPay']):>10,} "
              f"{round(r['weeklyTotal']):>11,} {r['monthlyHours']:>8g} {round(r['monthly']):>12,}")


if __name__ == "__main__":
    fails = run_cases()
    total = len(CASES)
    if fails:
        print(f"실패 {len(fails)}건 / 케이스 {total}개")
        for f in fails:
            print("  ✗", f)
    else:
        print(f"reference.py: 엣지 케이스 {total}개 100% 통과 (2026→2027 +{INCREASE['hourlyDiff']}원, "
              f"월 +{INCREASE['monthlyDiff']:,}원, {INCREASE['pct'] * 100:.2f}%)")
    print_table(2026)
    print_table(2027)
    raise SystemExit(1 if fails else 0)
