"""퇴직금·퇴직소득세·실업급여·연차수당 엔진의 독립 참조 구현과 대조 검사.

같은 입력을 파이썬으로 따로 계산해 retire/calc.js(quickjs) 결과와 비교합니다.
실행: python3 retire/test/reference_check.py
"""
import json
import math
import pathlib
import random
from datetime import date, timedelta

import quickjs

ROOT = pathlib.Path(__file__).resolve().parents[2]
CTX = quickjs.Context()
CTX.eval((ROOT / "retire" / "calc.js").read_text(encoding="utf-8"))


def js(expr):
    return json.loads(CTX.eval(f"JSON.stringify({expr})"))


# ---------------------------------------------------------------------------
# 참조 구현
# ---------------------------------------------------------------------------
TAX = [
    (14_000_000, 0.06, 0),
    (50_000_000, 0.15, 1_260_000),
    (88_000_000, 0.24, 5_760_000),
    (150_000_000, 0.35, 15_440_000),
    (300_000_000, 0.38, 19_940_000),
    (500_000_000, 0.40, 25_940_000),
    (1_000_000_000, 0.42, 35_940_000),
    (math.inf, 0.45, 65_940_000),
]


def tax_on_base(base):
    base = max(0, int(base))
    for limit, rate, prog in TAX:
        if base <= limit:
            return max(0, int(base * rate - prog))
    return 0


def service_deduction(y):
    if y <= 0:
        return 0
    if y <= 5:
        return 1_000_000 * y
    if y <= 10:
        return 5_000_000 + 2_000_000 * (y - 5)
    if y <= 20:
        return 15_000_000 + 2_500_000 * (y - 10)
    return 40_000_000 + 3_000_000 * (y - 20)


def converted_deduction(c):
    if c <= 8_000_000:
        return c
    if c <= 70_000_000:
        return 8_000_000 + (c - 8_000_000) * 0.6
    if c <= 100_000_000:
        return 45_200_000 + (c - 70_000_000) * 0.55
    if c <= 300_000_000:
        return 61_700_000 + (c - 100_000_000) * 0.45
    return 151_700_000 + (c - 300_000_000) * 0.35


def retirement_tax(pay, years):
    pay = max(0, int(pay))
    years = max(0, int(years))
    out = dict(pay=pay, years=years, serviceDeduction=0, afterDeduction=0,
               converted=0, convertedDeduction=0, taxBase=0,
               convertedTax=0, tax=0, localTax=0, total=0, net=pay)
    if not pay or not years:
        return out
    out["serviceDeduction"] = int(service_deduction(years))
    out["afterDeduction"] = max(0, pay - out["serviceDeduction"])
    if out["afterDeduction"] <= 0:
        return out
    out["converted"] = int(out["afterDeduction"] / years * 12)
    out["convertedDeduction"] = int(converted_deduction(out["converted"]))
    out["taxBase"] = max(0, out["converted"] - out["convertedDeduction"])
    out["convertedTax"] = tax_on_base(out["taxBase"])
    out["tax"] = int(out["convertedTax"] * years / 12)
    out["localTax"] = int(out["tax"] * 0.10)
    out["total"] = out["tax"] + out["localTax"]
    out["net"] = pay - out["total"]
    return out


def add_months(d, n):
    idx = d.year * 12 + (d.month - 1) + n
    y, m = divmod(idx, 12)
    m += 1
    # 대상 달의 마지막 날
    if m == 12:
        last = 31
    else:
        last = (date(y, m + 1, 1) - timedelta(days=1)).day
    return date(y, m, min(d.day, last))


def service_days(hire, last):
    return max(0, (last + timedelta(days=1) - hire).days)


def service_months(hire, last):
    r = last + timedelta(days=1)
    months = (r.year - hire.year) * 12 + (r.month - hire.month)
    if months < 0:
        return 0
    if r.day < hire.day:
        months -= 1
    if r.day != hire.day:
        months += 1
    return max(0, months)


def add_years(d, n):
    y = d.year + n
    # 2월 29일은 대상 연도 2월 말일
    if d.month == 12:
        last_day = 31
    else:
        last_day = (date(y, d.month + 1, 1) - timedelta(days=1)).day
    return date(y, d.month, min(d.day, last_day))


def at_least_one_year(hire, last):
    return (last + timedelta(days=1)) >= add_years(hire, 1)


def service_years(hire, last):
    m = service_months(hire, last)
    return 0 if m <= 0 else math.ceil(m / 12)


def monthly_std_hours(weekly):
    if weekly <= 0:
        return 0
    if weekly >= 40:
        return 209
    # JS Math.round와 같게 half-up
    return max(1, math.floor((weekly + weekly / 40 * 8) * 365 / 7 / 12 + 0.5))


def daily_hours(weekly):
    if weekly <= 0:
        return 0
    if weekly >= 40:
        return 8
    return min(8, weekly / 5)


def daily_ordinary(monthly, weekly):
    std = monthly_std_hours(weekly)
    if not std or not monthly:
        return 0
    return monthly / std * daily_hours(weekly)


def severance(hire, last, weekly, wage3m, bonus, prior_leave, monthly):
    days = service_days(hire, last)
    months = service_months(hire, last)
    years = service_years(hire, last)
    retirement = last + timedelta(days=1)
    start = max(add_months(retirement, -3), hire)
    period_days = max(0, (last - start).days + 1)
    total = wage3m + bonus * 3 / 12 + prior_leave * 3 / 12
    avg = total / period_days if period_days else 0
    ordinary = daily_ordinary(monthly, weekly)
    applied = max(avg, ordinary) if avg > 0 else 0
    eligible = at_least_one_year(hire, last) and weekly >= 15 and applied > 0
    pay = int(applied * 30 * days / 365) if eligible else 0
    return dict(serviceDays=days, serviceMonths=months, serviceYears=years,
                periodDays=period_days, averageDaily=avg,
                ordinaryDaily=ordinary, appliedDaily=applied,
                ordinaryApplied=ordinary > avg and ordinary > 0,
                eligible=eligible, pay=pay,
                tax=retirement_tax(pay, years))


def lower_daily(year, hours):
    return int((10320 if year == 2026 else 10700) * min(8, hours) * 0.8)


def cap_base(year, reform):
    if year == 2027 and reform:
        return int(10700 * 8 * 1374 / 1000)
    return 113_500


def benefit_days(months, age, disabled):
    senior = age >= 50 or disabled
    if months < 12:
        return 120
    if months < 36:
        return 180 if senior else 150
    if months < 60:
        return 210 if senior else 180
    if months < 120:
        return 240 if senior else 210
    return 270 if senior else 240


def unemployment(last, age, months, hours, reason, wage3m, reform=False, disabled=False):
    retirement = last + timedelta(days=1)
    year = 2026 if retirement.year <= 2026 else 2027
    start = add_months(retirement, -3)
    period_days = max(0, (last - start).days + 1)
    avg = wage3m / period_days if period_days else 0
    cb = cap_base(year, reform)
    cap = int(cb * 0.6)
    sixty = int(min(avg, cb) * 0.6)
    low = lower_daily(year, hours)
    daily = max(sixty, low)
    if avg <= 0:
        daily = 0
    eligible = months * 30 >= 180 and reason != "voluntary" and wage3m > 0
    days = benefit_days(months, age, disabled)
    return dict(year=year, periodDays=period_days, averageDaily=avg,
                capBase=cb, capDaily=cap, sixty=sixty, lower=low,
                daily=daily, capReversed=low > cap,
                eligible=eligible, benefitDays=days,
                total=daily * days if eligible else 0)


def annual_leave(monthly, weekly, unused):
    daily = math.floor(daily_ordinary(monthly, weekly))
    return dict(dailyOrdinary=daily, pay=int(daily * unused))


def pension_rate(years):
    rates = [0.7 if i <= 10 else (0.6 if i <= 20 else 0.5) for i in range(1, years + 1)]
    return sum(rates) / years


def irp(pay, years, payout):
    lump = retirement_tax(pay, years)
    rate = pension_rate(payout)
    tax = int(lump["tax"] * rate + 1e-6)
    local = int(tax * 0.1 + 1e-6)
    return dict(tax=tax, localTax=local, total=tax + local,
                saving=lump["tax"] + lump["localTax"] - tax - local)


def close(a, b, tol=1e-6):
    if isinstance(a, dict) and isinstance(b, dict):
        return all(k in a and close(a[k], b[k], tol) for k in b)
    if isinstance(a, float) or isinstance(b, float):
        try:
            return abs(a - b) <= max(tol, abs(b) * 1e-9)
        except TypeError:
            return False
    return a == b


def check(label, got, want, failures):
    keys = set(want)
    for k in keys:
        if k not in got:
            failures.append(f"{label}.{k}: 엔진에 없음")
        elif not close(got[k], want[k]):
            failures.append(f"{label}.{k}: 엔진 {got[k]!r} != 참조 {want[k]!r}")


def main():
    failures = []
    # ----- 고정 경계 케이스 -----
    fixed = [
        (date(2026, 1, 2), date(2026, 12, 31), 40, 9_000_000, 0, 0, 3_000_000),
        (date(2026, 1, 1), date(2026, 12, 31), 40, 9_000_000, 0, 0, 3_000_000),
        (date(2024, 1, 1), date(2024, 12, 30), 40, 9_000_000, 0, 0, 3_000_000),
        (date(2024, 1, 1), date(2024, 12, 31), 40, 9_000_000, 0, 0, 3_000_000),
        (date(2017, 1, 2), date(2026, 12, 31), 40, 12_000_000, 4_000_000, 1_200_000, 4_000_000),
        (date(2020, 1, 1), date(2026, 12, 31), 14, 9_000_000, 0, 0, 3_000_000),
        (date(2020, 1, 1), date(2026, 12, 31), 15, 9_000_000, 0, 0, 3_000_000),
        (date(2020, 1, 1), date(2026, 12, 31), 20, 6_000_000, 0, 0, 2_000_000),
        (date(2007, 1, 1), date(2026, 12, 31), 40, 18_000_000, 12_000_000, 0, 6_000_000),
    ]
    for i, (h, l, w, w3, b, lp, mo) in enumerate(fixed):
        want = severance(h, l, w, w3, b, lp, mo)
        got = js(
            "RetireCalc.severance({{hireDate:'{h}',lastWorkDate:'{l}',weeklyHours:{w},"
            "wage3m:{w3},annualBonus:{b},priorLeavePay:{lp},monthlyOrdinary:{mo}}})".format(
                h=h.isoformat(), l=l.isoformat(), w=w, w3=w3, b=b, lp=lp, mo=mo))
        check(f"severance[{i}]", got, want, failures)
        check(f"severance[{i}].tax", got["tax"], want["tax"], failures)

    # ----- 퇴직소득세 표본 -----
    for i, (pay, years) in enumerate([(0, 10), (1_000_000, 1), (50_000_000, 10),
                                      (100_000_000, 20), (150_000_000, 20),
                                      (360_000_000, 32), (1_000_000_000, 40)]):
        want = retirement_tax(pay, years)
        got = js(f"RetireCalc.retirementTax({pay},{years})")
        check(f"tax[{i}]", got, want, failures)

    # ----- 실업급여 표본 -----
    uf = [
        (date(2026, 12, 30), 45, 120, 8, "involuntary", 12_000_000, False, False),
        (date(2026, 12, 30), 52, 36, 8, "involuntary", 7_360_000, False, False),
        (date(2026, 12, 30), 49, 12, 8, "involuntary", 12_000_000, False, False),
        (date(2026, 12, 30), 50, 12, 8, "involuntary", 12_000_000, False, False),
        (date(2026, 12, 30), 45, 11, 8, "involuntary", 9_000_000, False, False),
        (date(2026, 12, 30), 45, 6, 8, "involuntary", 9_000_000, False, False),
        (date(2026, 12, 30), 45, 5, 8, "involuntary", 9_000_000, False, False),
        (date(2026, 12, 30), 45, 120, 8, "voluntary", 12_000_000, False, False),
        (date(2026, 12, 30), 45, 120, 8, "justified", 12_000_000, False, False),
        (date(2026, 12, 30), 45, 120, 4, "involuntary", 3_000_000, False, False),
        (date(2027, 2, 26), 45, 120, 8, "involuntary", 12_000_000, False, False),
        (date(2027, 2, 26), 45, 120, 8, "involuntary", 12_000_000, True, False),
        (date(2027, 2, 26), 45, 120, 4, "involuntary", 3_000_000, True, False),
        (date(2026, 12, 30), 45, 120, 8, "involuntary", 12_000_000, False, True),
    ]
    for i, (l, age, m, h, r, w3, ref, dis) in enumerate(uf):
        want = unemployment(l, age, m, h, r, w3, ref, dis)
        got = js(
            "RetireCalc.unemployment({{lastWorkDate:'{l}',age:{age},insuredMonths:{m},"
            "dailyHours:{h},reason:'{r}',wage3m:{w3},reform2027:{ref},disabled:{dis}}})".format(
                l=l.isoformat(), age=age, m=m, h=h, r=r, w3=w3,
                ref="true" if ref else "false", dis="true" if dis else "false"))
        check(f"unemployment[{i}]", got, want, failures)

    # ----- 연차수당 / IRP -----
    for i, (mo, w, d) in enumerate([(4_000_000, 40, 7), (3_000_000, 40, 5),
                                    (2_000_000, 20, 10), (2_500_000, 15, 3)]):
        want = annual_leave(mo, w, d)
        got = js(f"RetireCalc.annualLeave({{monthlyOrdinary:{mo},weeklyHours:{w},unusedDays:{d}}})")
        check(f"leave[{i}]", got, want, failures)

    for i, (pay, y, p) in enumerate([(50_000_000, 10, 10), (50_000_000, 10, 20),
                                     (50_000_000, 10, 30), (150_000_000, 20, 20),
                                     (360_000_000, 32, 30)]):
        want = irp(pay, y, p)
        got_all = js(f"RetireCalc.irpCompare({{severancePay:{pay},serviceYears:{y},payoutYears:{p}}})")
        want_pension = {k: v for k, v in want.items() if k != "saving"}
        check(f"irp[{i}]", got_all["pension"], want_pension, failures)
        if got_all["saving"] != want["saving"]:
            failures.append(f"irp[{i}].saving: 엔진 {got_all['saving']} != 참조 {want['saving']}")

    # ----- 무작위 대조 -----
    rnd = random.Random(20261211)
    for i in range(400):
        hire = date(2000, 1, 1) + timedelta(days=rnd.randint(0, 9000))
        last = hire + timedelta(days=rnd.randint(0, 8000))
        weekly = rnd.choice([10, 14.9, 15, 16, 20, 25, 30, 35, 40])
        w3 = rnd.randrange(0, 30_000_000, 10_000)
        bonus = rnd.randrange(0, 20_000_000, 100_000)
        prior = rnd.randrange(0, 10_000_000, 100_000)
        monthly = rnd.randrange(0, 12_000_000, 10_000)
        want = severance(hire, last, weekly, w3, bonus, prior, monthly)
        got = js(
            "RetireCalc.severance({{hireDate:'{h}',lastWorkDate:'{l}',weeklyHours:{w},"
            "wage3m:{w3},annualBonus:{b},priorLeavePay:{lp},monthlyOrdinary:{mo}}})".format(
                h=hire.isoformat(), l=last.isoformat(), w=weekly, w3=w3, b=bonus, lp=prior, mo=monthly))
        check(f"random-severance[{i}]", got, want, failures)
        if failures:
            break

    for i in range(300):
        last = date(2024, 1, 1) + timedelta(days=rnd.randint(0, 1400))
        age = rnd.randint(20, 64)
        months = rnd.randint(0, 240)
        hours = rnd.randint(1, 8)
        reason = rnd.choice(["involuntary", "justified", "voluntary"])
        w3 = rnd.randrange(0, 20_000_000, 10_000)
        ref = rnd.random() < 0.5
        dis = rnd.random() < 0.1
        want = unemployment(last, age, months, hours, reason, w3, ref, dis)
        got = js(
            "RetireCalc.unemployment({{lastWorkDate:'{l}',age:{age},insuredMonths:{m},"
            "dailyHours:{h},reason:'{r}',wage3m:{w3},reform2027:{ref},disabled:{dis}}})".format(
                l=last.isoformat(), age=age, m=months, h=hours, r=reason, w3=w3,
                ref="true" if ref else "false", dis="true" if dis else "false"))
        check(f"random-unemployment[{i}]", got, want, failures)
        if failures:
            break

    for i in range(200):
        pay = rnd.randrange(0, 600_000_000, 100_000)
        y = rnd.randint(1, 40)
        p = rnd.choice([10, 20, 30])
        want = irp(pay, y, p)
        got_all = js(f"RetireCalc.irpCompare({{severancePay:{pay},serviceYears:{y},payoutYears:{p}}})")
        want_pension = {k: v for k, v in want.items() if k != "saving"}
        check(f"random-irp[{i}]", got_all["pension"], want_pension, failures)
        if got_all["saving"] != want["saving"]:
            failures.append(f"random-irp[{i}].saving: 엔진 {got_all['saving']} != 참조 {want['saving']}")
        if failures:
            break

    print(f"참조 대조: 실패 {len(failures)}건")
    for f in failures[:40]:
        print("  " + f)
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
