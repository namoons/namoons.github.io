"""퇴직금 계산기 검산 — 브라우저에서 calc.js를 돌려 파이썬 구현과 맞대어 봅니다.

실행:
  LD_LIBRARY_PATH=/workspace/.cache/atlibs PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright \
    python3 severance/test/verify.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reference as R  # noqa: E402

TEST = Path(__file__).resolve().parent
PAGE_URL = (TEST.parent / "index.html").as_uri()
SHOTS = TEST.parent.parent.parent / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)

errors: list[str] = []
checks: list[tuple[str, bool, str]] = []


def ok(name: str, cond: bool, detail: str = "") -> None:
    checks.append((name, bool(cond), detail))
    if not cond:
        errors.append(f"{name}: {detail}")


CASES = [
    dict(hireDate="2017-01-02", lastWorkDate="2026-12-31", wage3m=12_000_000,
         annualBonus=4_000_000, priorLeavePay=1_200_000, monthlyOrdinary=4_000_000),
    dict(hireDate="2026-01-01", lastWorkDate="2026-12-30", wage3m=9_000_000),
    dict(hireDate="2026-01-01", lastWorkDate="2026-12-31", wage3m=9_000_000),
    dict(hireDate="2022-01-01", lastWorkDate="2026-12-31", wage3m=9_000_000),
    dict(hireDate="2024-01-01", lastWorkDate="2026-12-31", wage3m=9_000_000),
    dict(hireDate="2022-01-01", lastWorkDate="2026-12-31", wage3m=12_000_000, annualBonus=6_000_000),
    dict(hireDate="2017-01-01", lastWorkDate="2026-12-31", wage3m=15_000_000,
         annualBonus=8_000_000, monthlyOrdinary=5_000_000),
    dict(hireDate="2020-01-01", lastWorkDate="2026-12-31", wage3m=2_000_000, weeklyHours=14),
    dict(hireDate="2024-01-01", lastWorkDate="2026-12-31", wage3m=3_000_000,
         weeklyHours=20, monthlyOrdinary=1_200_000),
    dict(hireDate="2007-01-01", lastWorkDate="2026-12-31", wage3m=25_000_000),
]


def py_case(c: dict) -> dict:
    return R.compute(
        hire=c["hireDate"], last_work=c["lastWorkDate"], wage3m=c["wage3m"],
        weekly=c.get("weeklyHours", 40), annual_bonus=c.get("annualBonus", 0),
        prior_leave_pay=c.get("priorLeavePay", 0), monthly_ordinary=c.get("monthlyOrdinary", 0),
    )


def overflow(page) -> dict:
    return page.evaluate("""() => ({
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
        over: Array.from(document.querySelectorAll('body *')).filter(el => {
            const r = el.getBoundingClientRect();
            if (el.closest('.calc-switch') || el.closest('.mobile-toc') || el.closest('.table-wrap')) return false;
            return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
        }).slice(0, 6).map(el => el.className || el.tagName)
    })""")


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}")
                if m.type in ("error",) else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.goto(PAGE_URL)
        page.wait_for_timeout(400)

        # 1. 구조화 데이터
        ld = page.evaluate("""() => Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
            .map(s => JSON.parse(s.textContent)).flatMap(d => d['@graph'].map(g => g['@type']))""")
        ok("구조화 데이터(WebApplication·BreadcrumbList·FAQPage)",
           set(["WebApplication", "BreadcrumbList", "FAQPage"]) <= set(ld), str(ld))

        # 2. 점진적 공개 — 추가 입력은 처음에 접혀 있어야 한다
        ok("추가 입력 기본 접힘", not page.eval_on_selector("#moreInputs", "el => el.open"))
        visible_inputs = page.evaluate("""() => Array.from(document.querySelectorAll('#calc input, #calc select'))
            .filter(el => el.checkVisibility ? el.checkVisibility() : el.offsetParent !== null).length""")
        ok("첫 화면 입력 3개 이하", visible_inputs <= 3, f"보이는 입력 {visible_inputs}개")

        # 3. 첫 결과가 바로 나오는지
        text = page.inner_text("#results")
        ok("결과 카드 즉시 렌더", "세후 실수령 퇴직금" in text, text[:80])
        ok("결과에 세전·세금 표기", "퇴직금 (세전)" in text and "퇴직소득세" in text)

        # 4. 모바일 가로 넘침 없음
        ov = overflow(page)
        ok("모바일 390px 가로 넘침 없음", ov["sw"] <= ov["iw"] + 1, json.dumps(ov, ensure_ascii=False))

        page.screenshot(path=str(SHOTS / "severance-mobile.png"), full_page=False)

        # 5. 계산 엔진 대조 (파이썬 구현과)
        for i, c in enumerate(CASES):
            js = page.evaluate("""(inp) => {
                const r = SevCalc.compute(inp);
                return {gross: r.gross, net: r.net, tax: r.tax.total, days: r.days,
                        years: r.years, applyDaily: r.applyDaily, eligible: r.eligible,
                        tenureDed: r.tax.tenureDeduction, conv: r.tax.conversion,
                        taxable: r.tax.taxable, winDays: r.window.days};
            }""", c)
            e = py_case(c)
            for key, pv in (("gross", e["gross"]), ("net", e["net"]), ("tax", e["tax"]["total"]),
                            ("days", e["days"]), ("years", e["years"]), ("winDays", e["window_days"])):
                ok(f"사례{i + 1} {key} 일치", abs(js[key] - pv) <= 1, f"js={js[key]} py={pv}")
            ok(f"사례{i + 1} 적용임금 일치", abs(js["applyDaily"] - e["apply_daily"]) <= 0.01,
               f"js={js['applyDaily']} py={e['apply_daily']}")
            ok(f"사례{i + 1} 지급 대상 일치", js["eligible"] == e["eligible"])

        # 6. 법령 상수
        consts = page.evaluate("""() => ({max: SevCalc.C.MIN_YEAR_DAYS, wk: SevCalc.C.MIN_WEEKLY_HOURS,
            mh: SevCalc.C.MONTHLY_HOURS, local: SevCalc.C.LOCAL_RATE})""")
        ok("1년 기준 365일", consts["max"] == 365)
        ok("15시간 기준", consts["wk"] == 15)
        ok("월 소정근로 209시간", consts["mh"] == 209)
        ok("지방소득세 10%", consts["local"] == 0.1)

        # 7. 국세청 사례 (1억·20년 → 112만원 / 지방세 포함 123만 2천원)
        nts = page.evaluate("() => SevCalc.retirementTax(100000000, 20)")
        ok("국세청 사례 산출세액 1,120,000", nts["tax"] == 1_120_000, str(nts["tax"]))
        ok("국세청 사례 지방세 112,000", nts["localTax"] == 112_000, str(nts["localTax"]))

        # 8. 데스크톱 레이아웃
        page.set_viewport_size({"width": 1280, "height": 900})
        page.wait_for_timeout(250)
        page.evaluate("() => document.querySelector('#moreInputs').open = true")
        page.wait_for_timeout(150)
        page.screenshot(path=str(SHOTS / "severance-desktop.png"), full_page=False)

        # 9. 추가 입력을 채우면 결과가 바뀌는지
        before = page.inner_text("#results")
        page.fill("#annualBonus", "4,000,000")
        page.wait_for_timeout(200)
        after = page.inner_text("#results")
        ok("상여 입력 시 결과 갱신", before != after)

        browser.close()

    passed = sum(1 for _, c, _ in checks if c)
    print(f"\n{passed}/{len(checks)} 통과")
    for name, cond, detail in checks:
        if not cond:
            print(f"  ✗ {name} — {detail}")
    if errors:
        print("\n오류:")
        for e in errors:
            print("  -", e)
    return 0 if passed == len(checks) and not errors else 1


if __name__ == "__main__":
    raise SystemExit(main())
