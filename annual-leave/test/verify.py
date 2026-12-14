"""연차수당 계산기 검산 — 브라우저의 calc.js를 파이썬 구현과 맞대어 봅니다.

실행:
  LD_LIBRARY_PATH=/workspace/.cache/atlibs PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright \
    python3 annual-leave/test/verify.py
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
    dict(hireDate="2023-01-01", baseDate="2026-12-31", monthlyOrdinary=3_000_000, unusedDays=5),
    dict(hireDate="2016-12-01", baseDate="2026-12-31", monthlyOrdinary=5_000_000, unusedDays=10),
    dict(hireDate="2026-06-01", baseDate="2026-12-31", monthlyOrdinary=2_400_000, unusedDays=3),
    dict(hireDate="2023-01-01", baseDate="2026-12-31", monthlyOrdinary=1_200_000, weeklyHours=20, unusedDays=4),
    dict(hireDate="2005-04-01", baseDate="2026-12-31", monthlyOrdinary=6_000_000, usedDays=5),
    dict(hireDate="2025-12-01", baseDate="2026-12-31", monthlyOrdinary=3_000_000),
    dict(hireDate="2026-01-15", baseDate="2026-12-31", monthlyOrdinary=2_800_000),
    dict(hireDate="2023-01-01", baseDate="2026-12-31", monthlyOrdinary=3_000_000, weeklyHours=14),
]


def py_case(c: dict) -> dict:
    return R.compute(
        hire=c["hireDate"], base=c["baseDate"], monthly_ordinary=c["monthlyOrdinary"],
        weekly=c.get("weeklyHours", 40), used=c.get("usedDays", 0),
        unused=c.get("unusedDays"),
    )


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}")
                if m.type in ("error",) else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.goto(PAGE_URL)
        page.wait_for_timeout(400)

        ld = page.evaluate("""() => Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
            .map(s => JSON.parse(s.textContent)).flatMap(d => d['@graph'].map(g => g['@type']))""")
        ok("구조화 데이터", set(["WebApplication", "BreadcrumbList", "FAQPage"]) <= set(ld), str(ld))

        ok("추가 입력 기본 접힘", not page.eval_on_selector("#moreInputs", "el => el.open"))
        visible = page.evaluate("""() => Array.from(document.querySelectorAll('#calc input, #calc select'))
            .filter(el => el.checkVisibility ? el.checkVisibility() : el.offsetParent !== null).length""")
        ok("첫 화면 입력 3개 이하", visible <= 3, f"보이는 입력 {visible}개")

        text = page.inner_text("#results")
        ok("결과 카드 즉시 렌더", "받을 연차수당" in text, text[:60])
        ok("발생·미사용 일수 표기", "발생 연차" in text and "미사용 연차" in text)

        ov = page.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth,
            over: Array.from(document.querySelectorAll('body *')).filter(el => {
                const r = el.getBoundingClientRect();
                if (el.closest('.calc-switch') || el.closest('.mobile-toc') || el.closest('.table-wrap')) return false;
                return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
            }).slice(0, 5).map(el => el.className || el.tagName)})""")
        ok("모바일 390px 가로 넘침 없음", ov["sw"] <= ov["iw"] + 1, json.dumps(ov, ensure_ascii=False))
        page.screenshot(path=str(SHOTS / "leave-mobile.png"))

        for i, c in enumerate(CASES):
            js = page.evaluate("""(inp) => { const r = LeaveCalc.compute(inp);
                return {acc: r.accrued, unused: r.unused, daily: r.dailyOrdinary, pay: r.pay,
                        years: r.years, months: r.months, mh: r.monthlyHours, week: r.weekOk}; }""", c)
            e = py_case(c)
            for key, pv in (("acc", e["accrued"]), ("years", e["years"]), ("months", e["months"])):
                ok(f"사례{i + 1} {key} 일치", js[key] == pv, f"js={js[key]} py={pv}")
            ok(f"사례{i + 1} 미사용 일수", abs(js["unused"] - e["unused"]) < 0.001, f"js={js['unused']}")
            ok(f"사례{i + 1} 1일 통상임금", js["daily"] == e["daily"], f"js={js['daily']} py={e['daily']}")
            ok(f"사례{i + 1} 연차수당", js["pay"] == e["pay"], f"js={js['pay']} py={e['pay']}")

        # 법·기준 상수
        c = page.evaluate("""() => ({b: LeaveCalc.C.BASE_DAYS, u: LeaveCalc.C.UNDER_ONE_YEAR_MAX,
            m: LeaveCalc.C.MAX_DAYS, h: LeaveCalc.C.MONTHLY_HOURS, w: LeaveCalc.C.MIN_WEEKLY_HOURS})""")
        ok("기본 15일", c["b"] == 15)
        ok("1년 미만 최대 11일", c["u"] == 11)
        ok("25일 한도", c["m"] == 25)
        ok("월 소정근로 209시간", c["h"] == 209)
        ok("주 15시간 기준", c["w"] == 15)

        # 근속연수별 발생일수 (고용노동부 산정례와 대조)
        table = page.evaluate("""() => [1,2,3,4,5,10,15,20,21,25].map(y => LeaveCalc.accruedDays(y*12, y))""")
        ok("근속 1·2년 15일", table[0] == 15 and table[1] == 15, str(table[:2]))
        ok("근속 3년 16일", table[2] == 16, str(table[2]))
        ok("근속 5년 17일", table[4] == 17, str(table[4]))
        ok("근속 10년 19일", table[5] == 19, str(table[5]))
        ok("근속 15년 22일", table[6] == 22, str(table[6]))
        ok("근속 20년 24일", table[7] == 24, str(table[7]))
        ok("근속 21년 25일", table[8] == 25, str(table[8]))
        ok("근속 25년 25일 한도", table[9] == 25, str(table[9]))

        page.set_viewport_size({"width": 1280, "height": 900})
        page.wait_for_timeout(250)
        page.evaluate("() => document.querySelector('#moreInputs').open = true")
        page.wait_for_timeout(150)
        page.screenshot(path=str(SHOTS / "leave-desktop.png"))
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
