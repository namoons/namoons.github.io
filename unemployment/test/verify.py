"""실업급여 계산기 검산 — 브라우저의 calc.js를 파이썬 구현과 맞대어 봅니다.

실행:
  LD_LIBRARY_PATH=/workspace/.cache/atlibs PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright \
    python3 unemployment/test/verify.py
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
    dict(lastWorkDate="2026-12-30", age=45, insuredMonths=120, wage3m=12_000_000),
    dict(lastWorkDate="2026-12-30", age=52, insuredMonths=60, wage3m=9_000_000),
    dict(lastWorkDate="2026-12-30", age=30, insuredMonths=30, wage3m=2_400_000, dailyHours=4),
    dict(lastWorkDate="2026-12-30", age=29, insuredMonths=11, wage3m=7_000_000),
    dict(lastWorkDate="2027-01-31", age=45, insuredMonths=120, wage3m=12_000_000),
    dict(lastWorkDate="2027-01-31", age=45, insuredMonths=120, wage3m=12_000_000, reform=True),
    dict(lastWorkDate="2026-12-30", age=50, insuredMonths=48, wage3m=10_500_000),
    dict(lastWorkDate="2026-12-30", age=35, insuredMonths=5, wage3m=9_000_000),
    dict(lastWorkDate="2026-12-30", age=35, insuredMonths=24, wage3m=9_000_000, reason="voluntary"),
]


def py_case(c: dict) -> dict:
    return R.compute(
        last_work=c["lastWorkDate"], age=c["age"], insured_months=c["insuredMonths"],
        wage3m=c["wage3m"], daily_hours=c.get("dailyHours", 8),
        reason=c.get("reason", "involuntary"), reform=c.get("reform", False),
    )


def overflow(page) -> dict:
    return page.evaluate("""() => ({
        sw: document.documentElement.scrollWidth, iw: window.innerWidth,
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

        ld = page.evaluate("""() => Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
            .map(s => JSON.parse(s.textContent)).flatMap(d => d['@graph'].map(g => g['@type']))""")
        ok("구조화 데이터", set(["WebApplication", "BreadcrumbList", "FAQPage"]) <= set(ld), str(ld))

        ok("추가 입력 기본 접힘", not page.eval_on_selector("#moreInputs", "el => el.open"))
        visible = page.evaluate("""() => Array.from(document.querySelectorAll('#calc input:not([type=radio]):not([type=checkbox]), #calc select'))
            .filter(el => el.checkVisibility ? el.checkVisibility() : el.offsetParent !== null).length""")
        ok("첫 화면 입력 3개 이하", visible <= 3, f"보이는 입력 {visible}개")

        text = page.inner_text("#results")
        ok("결과 카드 즉시 렌더", "받을 수 있는 실업급여" in text, text[:60])

        ov = overflow(page)
        ok("모바일 390px 가로 넘침 없음", ov["sw"] <= ov["iw"] + 1, json.dumps(ov, ensure_ascii=False))
        page.screenshot(path=str(SHOTS / "unemployment-mobile.png"))

        for i, c in enumerate(CASES):
            js = page.evaluate("""(inp) => { const r = UnempCalc.compute(inp);
                return {day: r.dayAmount, total: r.total, payable: r.payableDays,
                        eligible: r.eligible, cap: r.capBase, floorApplied: r.floorApplied,
                        early: r.earlyAmount, year: r.year}; }""", c)
            e = py_case(c)
            ok(f"사례{i + 1} 1일 구직급여", js["day"] == e["day"], f"js={js['day']} py={e['day']}")
            ok(f"사례{i + 1} 소정급여일수", js["payable"] == e["payable"], f"js={js['payable']} py={e['payable']}")
            ok(f"사례{i + 1} 총액", js["total"] == e["total"], f"js={js['total']} py={e['total']}")
            ok(f"사례{i + 1} 수급자격", js["eligible"] == e["eligible"])
            ok(f"사례{i + 1} 상한 기초일액", js["cap"] == e["cap_base"], f"js={js['cap']} py={e['cap_base']}")
            ok(f"사례{i + 1} 조기재취업", js["early"] == e["early"], f"js={js['early']} py={e['early']}")

        # 법령·고시 상수
        c = page.evaluate("""() => ({cap: UnempCalc.C.CAP_BASE, w26: UnempCalc.C.MIN_WAGE[2026],
            w27: UnempCalc.C.MIN_WAGE[2027], rate: UnempCalc.C.BENEFIT_RATE,
            floor: UnempCalc.C.FLOOR_RATE, wait: UnempCalc.C.WAIT_DAYS,
            days: UnempCalc.C.MIN_INSURED_DAYS})""")
        ok("기초일액 상한 113,500", c["cap"] == 113_500, str(c["cap"]))
        ok("2026 최저임금 10,320", c["w26"] == 10_320)
        ok("2027 최저임금 10,700", c["w27"] == 10_700)
        ok("급여율 60%", c["rate"] == 0.6)
        ok("하한율 80%", c["floor"] == 0.8)
        ok("대기기간 14일", c["wait"] == 14, str(c["wait"]))
        ok("피보험 180일", c["days"] == 180)

        # 하한·상한 값 자체
        floors = page.evaluate("""() => ({f26: UnempCalc.C.MIN_WAGE[2026] * 8 * 0.8,
            f27: UnempCalc.C.MIN_WAGE[2027] * 8 * 0.8})""")
        ok("2026 하한 66,048", abs(floors["f26"] - 66_048) < 0.01, str(floors["f26"]))
        ok("2027 하한 68,480", abs(floors["f27"] - 68_480) < 0.01, str(floors["f27"]))

        # 칩을 바꾸면 결과가 바뀌는지
        before = page.inner_text("#results")
        page.click("label.chip:has(input[value='under12'])")
        page.wait_for_timeout(200)
        after = page.inner_text("#results")
        ok("가입기간 칩 변경 시 결과 갱신", before != after)

        page.set_viewport_size({"width": 1280, "height": 900})
        page.wait_for_timeout(250)
        page.evaluate("() => document.querySelector('#moreInputs').open = true")
        page.wait_for_timeout(150)
        page.screenshot(path=str(SHOTS / "unemployment-desktop.png"))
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
