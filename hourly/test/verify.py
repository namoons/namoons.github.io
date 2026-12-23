"""시급·주휴수당 계산기 검산 — 브라우저의 calc.js를 파이썬 구현(reference.py)과 맞대어 봅니다.

실행:
  LD_LIBRARY_PATH=/workspace/.cache/atlibs PLAYWRIGHT_BROWSERS_PATH=/workspace/.cache/ms-playwright \
    python3 hourly/test/verify.py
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


# calc.js compute()에 넘기는 입력 (reference.compute 인자 이름과 다르므로 변환)
JS_CASES = [
    dict(year=2027, source="hourly", amount=10700, weeklyHours=40, attended=True, probation=False),
    dict(year=2026, source="hourly", amount=10320, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=14.9, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=14.99, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=14.9, attended=False, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=15, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=20, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=25, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=30, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=35, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=39.9, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=45, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10699, weeklyHours=40, attended=True, probation=False),
    dict(year=2026, source="hourly", amount=10319, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10320, weeklyHours=40, attended=True, probation=False),
    dict(year=2026, source="hourly", amount=10700, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=9630, weeklyHours=40, attended=True, probation=True),
    dict(year=2027, source="hourly", amount=9629, weeklyHours=40, attended=True, probation=True),
    dict(year=2026, source="hourly", amount=9288, weeklyHours=40, attended=True, probation=True),
    dict(year=2026, source="hourly", amount=9287, weeklyHours=40, attended=True, probation=True),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=40, attended=False, probation=False),
    dict(year=2027, source="hourly", amount=10000, weeklyHours=20, attended=True, probation=False),
    dict(year=2027, source="weekly", amount=256800, weeklyHours=20, attended=True, probation=False),
    dict(year=2027, source="weekly", amount=159430, weeklyHours=14.9, attended=True, probation=False),
    dict(year=2027, source="daily", amount=85600, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="monthly", amount=2236300, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="monthly", amount=3000000, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="annual", amount=30000000, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="annual", amount=26000000, weeklyHours=40, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=10700, weeklyHours=1, attended=True, probation=False),
    dict(year=2027, source="hourly", amount=0, weeklyHours=40, attended=True, probation=False),
]

NUM_KEYS = [
    ("hourly", "hourly"), ("dailyPay", "dailyPay"), ("weeklyBase", "weeklyBase"),
    ("holidayPay", "holidayPay"), ("weeklyTotal", "weeklyTotal"), ("monthlyHours", "monthlyHours"),
    ("monthly", "monthly"), ("annual", "annual"), ("holidayHours", "holidayHours"),
    ("hourlyGap", "hourlyGap"), ("monthlyGap", "monthlyGap"), ("weeklyHours", "weeklyHours"),
]
FLAG_KEYS = [("minOk", "minOk"), ("over15", "over15"), ("eligible", "eligible"),
             ("capped", "capped"), ("attended", "attended"), ("probation", "probation")]
STR_KEYS = [("reason", "reason"), ("year", "year"), ("source", "source")]


def py_of(c: dict) -> dict:
    return R.compute(
        year=c["year"], source=c["source"], amount=c["amount"],
        weekly_hours=c["weeklyHours"], attended=c["attended"], probation=c["probation"],
    )


def main() -> int:
    # 1) 파이썬 독립 검산(기대값 31케이스)
    rf = R.run_cases()
    ok(f"reference.py 기대값 {len(R.CASES)}케이스", not rf, "; ".join(rf[:3]))

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.goto(PAGE_URL)
        page.wait_for_timeout(400)

        # 2) 구조화 데이터·기본 상태
        ld = page.evaluate("""() => Array.from(document.querySelectorAll('script[type="application/ld+json"]'))
            .map(s => JSON.parse(s.textContent)).flatMap(d => d['@graph'].map(g => g['@type']))""")
        ok("구조화 데이터", {"WebApplication", "BreadcrumbList", "FAQPage"} <= set(ld), str(ld))

        ok("추가 입력 기본 접힘", not page.eval_on_selector("#moreInputs", "el => el.open"))
        visible = page.evaluate("""() => Array.from(document.querySelectorAll('#calc input, #calc select'))
            .filter(el => el.checkVisibility ? el.checkVisibility() : el.offsetParent !== null).length""")
        ok("첫 화면 입력 3개 이하", visible <= 3, f"보이는 입력 {visible}개")

        text = page.inner_text("#results")
        ok("첫 진입 결과 즉시 렌더", "2,236,300원" in text and "최저임금" in text, text[:80].replace("\n", " "))
        ok("주휴수당 계산 단계 표시", "주휴수당 계산 단계" in text and "85,600원" in text)
        ok("기본값 2027·시급 10,700", page.input_value("#year") == "2027" and page.input_value("#amount") == "10,700")

        # 3) 최저임금 상수
        c = page.evaluate("""() => ({mw: HourlyCalc.C.MIN_WAGE, inc: HourlyCalc.INCREASE,
            minW: HourlyCalc.C.MIN_WEEKLY_HOURS, maxW: HourlyCalc.C.MAX_WEEKLY_HOURS,
            mh: HourlyCalc.C.MONTHLY_HOURS, pr: HourlyCalc.C.PROBATION_RATE})""")
        ok("2027 최저임금 10,700·2,236,300", c["mw"]["2027"]["hourly"] == 10700 and c["mw"]["2027"]["monthly"] == 2236300, str(c["mw"]["2027"]))
        ok("2026 최저임금 10,320·2,156,880", c["mw"]["2026"]["hourly"] == 10320 and c["mw"]["2026"]["monthly"] == 2156880, str(c["mw"]["2026"]))
        ok("209시간·15시간·40시간·수습 90%", c["mh"] == 209 and c["minW"] == 15 and c["maxW"] == 40 and abs(c["pr"] - 0.9) < 1e-9)
        ok("인상폭 380원·월 79,420원", c["inc"]["hourlyDiff"] == 380 and c["inc"]["monthlyDiff"] == 79420 and abs(c["inc"]["pct"] - 380 / 10320) < 1e-9)

        # 4) JS ↔ 파이썬 전 케이스 대조 (31케이스 × 20키)
        for i, jc in enumerate(JS_CASES):
            js = page.evaluate("""(inp) => { const r = HourlyCalc.compute(inp); return r; }""", jc)
            py = py_of(jc)
            bad = []
            for jk, pk in NUM_KEYS:
                if not R.close(js[jk], py[pk], 1e-6):
                    bad.append(f"{jk}: js={js[jk]} py={py[pk]}")
            for jk, pk in FLAG_KEYS:
                if bool(js[jk]) != bool(py[pk]):
                    bad.append(f"{jk}: js={js[jk]} py={py[pk]}")
            for jk, pk in STR_KEYS:
                if str(js[jk]) != str(py[pk]):
                    bad.append(f"{jk}: js={js[jk]} py={py[pk]}")
            ok(f"사례 {i + 1} JS=Python ({jc['source']} {jc['amount']} · {jc['weeklyHours']}h · {jc['year']})"
               + (" [수습]" if jc["probation"] else "") + (" [미개근]" if not jc["attended"] else ""),
               not bad, "; ".join(bad[:4]))

        # 5) 기대값 직접 확인(검산 100% 통과 시 js와 py가 같으면 기대값도 같음)
        for name, kwargs, expected in R.CASES:
            js = page.evaluate("""(inp) => HourlyCalc.compute(inp)""", {
                "year": kwargs.get("year", 2027), "source": kwargs.get("source", "hourly"),
                "amount": kwargs.get("amount", 0), "weeklyHours": kwargs.get("weekly_hours", 40),
                "attended": kwargs.get("attended", True), "probation": kwargs.get("probation", False),
            })
            miss = [f"{k}: {js.get(k)!r}≠{v!r}" for k, v in expected.items()
                    if (bool(js.get(k)) != v if isinstance(v, bool) else
                        (not R.close(js.get(k), v, 1e-6) if isinstance(v, (int, float)) else js.get(k) != v))]
            ok(f"기대값 {name}", not miss, "; ".join(miss[:3]))

        # 6) 모바일 390px 가로 넘침·스크린샷
        ov = page.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth,
            over: Array.from(document.querySelectorAll('body *')).filter(el => {
                const r = el.getBoundingClientRect();
                if (el.closest('.calc-switch') || el.closest('.mobile-toc') || el.closest('.table-wrap')) return false;
                return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
            }).slice(0, 6).map(el => (el.className && el.className.baseVal !== undefined ? 'svg' : el.className) || el.tagName)})""")
        ok("모바일 390px 가로 넘침 없음", ov["sw"] <= ov["iw"] + 1, json.dumps(ov, ensure_ascii=False))
        page.screenshot(path=str(SHOTS / "hourly-mobile.png"), full_page=False)

        # 헤더 탭 7개 + 시급 탭 활성
        tabs = page.evaluate("""() => Array.from(document.querySelectorAll('.calc-switch .calc-tab')).map(a => a.textContent.trim())""")
        ok("헤더 계산기 탭 7개·시급 활성", len(tabs) == 7 and page.eval_on_selector(".calc-tab.is-active", "el => el.getAttribute('href')") == "./", str(tabs))

        # 7) 상호작용 — 기준 칸 전환(양방향)
        page.click('.mode-tab[data-source="monthly"]')
        page.wait_for_timeout(120)
        ok("월급 탭 → 금액 2,236,300", page.input_value("#amount") == "2,236,300", page.input_value("#amount"))
        t = page.inner_text("#results")
        ok("월급 역산 시급 10,700", "10,700원" in t, t[:60].replace("\n", " "))

        page.click('.mode-tab[data-source="annual"]')
        page.wait_for_timeout(120)
        ok("연봉 탭 → 26,835,600", page.input_value("#amount") == "26,835,600", page.input_value("#amount"))
        page.click('.mode-tab[data-source="daily"]')
        page.wait_for_timeout(120)
        ok("일급 탭 → 85,600", page.input_value("#amount") == "85,600", page.input_value("#amount"))
        page.click('.mode-tab[data-source="weekly"]')
        page.wait_for_timeout(120)
        ok("주급 탭 → 513,600", page.input_value("#amount") == "513,600", page.input_value("#amount"))
        page.click('.mode-tab[data-source="hourly"]')
        page.wait_for_timeout(120)
        ok("시급 탭 복귀 → 10,700", page.input_value("#amount") == "10,700", page.input_value("#amount"))

        # 8) 상호작용 — 시급 10,000 → 미달 배너와 차액
        page.fill("#amount", "10,000")
        page.wait_for_timeout(120)
        t = page.inner_text("#results")
        ok("시급 10,000 → 최저임금 미달", "최저임금 미달" in t and "700원" in t and "146,300원" in t, t[:200].replace("\n", " "))

        # 9) 상호작용 — 연도 2026↔2027 경계
        page.fill("#amount", "10,320")
        page.select_option("#year", "2026")
        page.wait_for_timeout(120)
        ok("10,320원·2026년 → 이상", "최저임금" in page.inner_text("#results") and "미달" not in page.inner_text("#results"))
        page.select_option("#year", "2027")
        page.wait_for_timeout(120)
        t = page.inner_text("#results")
        ok("10,320원·2027년 → 380원·79,420원 미달", "최저임금 미달" in t and "380원" in t and "79,420원" in t, t[:200].replace("\n", " "))

        # 10) 상호작용 — 더 정확하게: 주 20시간 → 42,800원·1,116,010원
        page.select_option("#year", "2027")
        page.fill("#amount", "10,700")
        page.evaluate("() => document.querySelector('#moreInputs').open = true")
        page.fill("#weeklyHours", "20")
        page.wait_for_timeout(150)
        t = page.inner_text("#results")
        ok("주 20시간 → 주휴 42,800·월 1,116,010", "42,800원" in t and "1,116,010원" in t and "104.3" in t, t[:250].replace("\n", " "))

        # 11) 주 14.9시간 → 주휴 없음
        page.fill("#weeklyHours", "14.9")
        page.wait_for_timeout(120)
        t = page.inner_text("#results")
        ok("주 14.9시간 → 주휴수당 0원·15시간 미만", "15시간 미만" in t and "주휴수당 0원" in t, t[:250].replace("\n", " "))

        # 12) 주 45시간 → 40시간 상한 안내
        page.fill("#weeklyHours", "45")
        page.wait_for_timeout(120)
        t = page.inner_text("#results")
        ok("주 45시간 → 40시간 초과 경고·2,236,300원", "주 40시간 초과" in t and "2,236,300원" in t, t[:250].replace("\n", " "))

        # 13) 미개근 → 주휴 없음
        page.fill("#weeklyHours", "40")
        page.uncheck("#attended")
        page.wait_for_timeout(120)
        t = page.inner_text("#results")
        ok("미개근 → 주휴수당 없음·428,000원", "미개근" in t and "428,000원" in t and "1,859,660원" in t, t[:250].replace("\n", " "))

        # 14) 수습 90% — 9,630 통과 / 9,629 미달
        page.check("#attended")
        page.check("#probation")
        page.fill("#amount", "9,630")
        page.wait_for_timeout(120)
        t = page.inner_text("#results")
        ok("수습 9,630원 → 수습 기준 이상", "수습 감액 기준으로는 이상이오" in t, t[:200].replace("\n", " "))
        page.fill("#amount", "9,629")
        page.wait_for_timeout(120)
        t = page.inner_text("#results")
        ok("수습 9,629원 → 미달", "수습 감액 기준에도 미달" in t and "1원" in t, t[:200].replace("\n", " "))

        # 14-1) 주 소정근로시간 0 → 안내, 금액 0 → 안내
        page.uncheck("#probation")
        page.fill("#amount", "10,700")
        page.fill("#weeklyHours", "0")
        page.wait_for_timeout(120)
        ok("주 0시간 → 주 소정근로시간 안내", "주 소정근로시간을 확인해 주세요" in page.inner_text("#results"))
        page.fill("#weeklyHours", "40")
        page.fill("#amount", "0")
        page.wait_for_timeout(120)
        ok("금액 0 → 금액 입력 안내", "금액을 입력해 주세요" in page.inner_text("#results"))
        page.fill("#amount", "9,629")
        page.check("#probation")
        page.wait_for_timeout(120)

        # 15) 초기화 버튼
        page.click("#resetBtn")
        page.wait_for_timeout(150)
        st = page.evaluate("""() => ({y: document.querySelector('#year').value, a: document.querySelector('#amount').value,
            w: document.querySelector('#weeklyHours').value, at: document.querySelector('#attended').checked,
            pr: document.querySelector('#probation').checked, src: document.querySelector('.mode-tab.is-active').getAttribute('data-source')})""")
        ok("초기화 → 기본값 복귀", st == {"y": "2027", "a": "10,700", "w": "40", "at": True, "pr": False, "src": "hourly"}, json.dumps(st))

        # 16) 표 안내 숫자와 엔진 교차 확인
        tbl = page.evaluate("""() => Array.from(document.querySelectorAll('#minwage table:nth-of-type(1) tbody tr')).map(tr => tr.innerText)""")
        ok("최저임금 표 2027 2,236,300", any("10,700" in r and "2,236,300" in r for r in tbl), str(tbl)[:160])

        # 17) 데스크톱 1280·1120 레이아웃 — 2026-12-19 고정 2줄 헤더(윗줄 브랜드·길잡이 / 아랫줄 탭) 기준
        #     · 탭 7개는 한 줄에 모두 같은 높이, 헤더·문서 가로 넘침 없음
        page.set_viewport_size({"width": 1280, "height": 900})
        page.wait_for_timeout(250)
        page.evaluate("() => document.querySelector('#moreInputs').open = true")
        page.wait_for_timeout(150)
        hd = page.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth,
            headH: document.querySelector('.head-inner').getBoundingClientRect().height,
            tabsRight: Math.round(document.querySelector('.calc-switch').getBoundingClientRect().right),
            navRight: Math.round(document.querySelector('.head-about').getBoundingClientRect().right)})""")
        ok("데스크톱 1280 헤더 넘침 없음", hd["sw"] <= hd["iw"] + 1 and hd["navRight"] <= hd["iw"] and hd["headH"] <= 100, json.dumps(hd))
        page.screenshot(path=str(SHOTS / "hourly-desktop.png"), full_page=False)

        page.set_viewport_size({"width": 1120, "height": 900})
        page.wait_for_timeout(200)
        hd2 = page.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth,
            headH: Math.round(document.querySelector('.head-inner').getBoundingClientRect().height),
            navRight: Math.round(document.querySelector('.head-about').getBoundingClientRect().right),
            topBottom: Math.round(document.querySelector('.head-top').getBoundingClientRect().bottom),
            csTop: Math.round(document.querySelector('.calc-switch').getBoundingClientRect().top),
            tabs: Array.from(document.querySelectorAll('.calc-switch .calc-tab')).map(a => Math.round(a.getBoundingClientRect().height))})""")
        ok("1120 고정 2줄 헤더·탭 한 줄·넘침 없음",
           hd2["sw"] <= hd2["iw"] + 1 and hd2["headH"] <= 100 and hd2["csTop"] >= hd2["topBottom"] - 1
           and len(hd2["tabs"]) == 7 and len(set(hd2["tabs"])) == 1 and hd2["tabs"][0] <= 48, json.dumps(hd2))
        page.screenshot(path=str(SHOTS / "hourly-desktop-1120.png"), full_page=False)

        # 18) 사이트 전체 배선 확인 — 9개 기존 페이지에 시급 탭·바닥 링크가 있고 헤더가 넘치지 않는다
        repo = TEST.parent.parent
        pages = ["index.html", "salary/index.html", "health/index.html", "severance/index.html",
                 "unemployment/index.html", "annual-leave/index.html", "retire/index.html",
                 "about/index.html", "privacy/index.html"]
        for rel in pages:
            pg = browser.new_page(viewport={"width": 1280, "height": 900})
            pg.goto((repo / rel).resolve().as_uri())
            pg.wait_for_timeout(250)
            info = pg.evaluate("""() => {
                const tabs = Array.from(document.querySelectorAll('.calc-switch .calc-tab'));
                const hr = tabs.find(a => (a.getAttribute('href') || '').endsWith('hourly/'));
                const foot = Array.from(document.querySelectorAll('.foot-links a'))
                    .some(a => (a.getAttribute('href') || '').endsWith('hourly/'));
                const about = document.querySelector('.head-about').getBoundingClientRect();
                return { tabs: tabs.length, hourlyHref: hr ? hr.getAttribute('href') : null, foot: foot,
                         sw: document.documentElement.scrollWidth, iw: window.innerWidth,
                         aboutRight: Math.round(about.right),
                         headH: Math.round(document.querySelector('.head-inner').getBoundingClientRect().height) };
            }""")
            ok(f"배선 {rel}: 시급 탭·바닥 링크", info["hourlyHref"] is not None and info["foot"] and info["tabs"] == 7,
               str({k: info[k] for k in ('tabs', 'hourlyHref', 'foot')}))
            ok(f"배선 {rel}: 1280 헤더 넘침 없음", info["sw"] <= info["iw"] + 1 and info["aboutRight"] <= info["iw"] and info["headH"] <= 100,
               str({k: info[k] for k in ('sw', 'iw', 'aboutRight', 'headH')}))
            pg.set_viewport_size({"width": 390, "height": 844})
            pg.wait_for_timeout(150)
            mob = pg.evaluate("() => ({sw: document.documentElement.scrollWidth, iw: window.innerWidth})")
            ok(f"배선 {rel}: 390 가로 넘침 없음", mob["sw"] <= mob["iw"] + 1, json.dumps(mob))
            pg.close()

        browser.close()

    passed = sum(1 for _, cond, _ in checks if cond)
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
