/*!
 * 퇴직금·퇴직소득세·실업급여·IRP·연차수당 계산기 UI
 * 계산은 calc.js(RetireCalc)에서만 하고, 이 파일은 입력을 읽어 결과를 그립니다.
 */
(function () {
  "use strict";

  var nf = new Intl.NumberFormat("ko-KR");
  var $ = function (id) { return document.getElementById(id); };

  var mode = "severance";
  var isDemo = true;
  var applying = false;
  var timer = null;
  var lastHTML = null;

  /* ---------------- 숫자·문자 도우미 ---------------- */
  function digits(v) { return String(v == null ? "" : v).replace(/[^\d]/g, ""); }
  function numOf(id) {
    var el = $(id);
    if (!el) return 0;
    var d = digits(el.value);
    return d ? Number(d) : 0;
  }
  function decOf(id) {
    var el = $(id);
    if (!el) return 0;
    var n = Number(String(el.value).replace(/[^\d.]/g, ""));
    return isFinite(n) && n > 0 ? n : 0;
  }
  function fmtInput(el) {
    var d = digits(el.value);
    el.value = d ? nf.format(Number(d)) : "";
  }
  function won(v) {
    var n = Math.round(Number(v) || 0);
    return nf.format(n) + "원";
  }
  function signedWon(v) {
    var n = Math.round(Number(v) || 0);
    if (n === 0) return "0원";
    return (n > 0 ? "+" : "−") + nf.format(Math.abs(n)) + "원";
  }
  function pct(v, d) {
    return (Number(v) * 100).toFixed(d == null ? 1 : d) + "%";
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function clsOf(n) { return n > 0 ? "pos" : (n < 0 ? "neg" : ""); }
  function dateText(s) {
    if (!s) return "—";
    var p = s.split("-");
    return p[0] + ". " + Number(p[1]) + ". " + Number(p[2]) + ".";
  }

  /* ---------------- 결과 카드 조각 ---------------- */
  function toolsBlock() {
    if (isDemo) {
      return '<div class="result-tools">' +
        '<span class="demo-badge">본보기 조건으로 셈 중</span>' +
        '<span class="demo-text">아래 숫자는 본보기요. 한 칸이라도 고치면 이 배지가 사라지오.</span>' +
        '<button type="button" class="btn-tool is-primary" data-act="clear">내 장부 펴기</button>' +
        "</div>";
    }
    return '<div class="result-tools">' +
      '<button type="button" class="btn-tool" data-act="clear">장부 지우기</button>' +
      '<button type="button" class="btn-tool" data-act="demo">본보기 불러오기</button>' +
      "</div>";
  }


  /* ---------------- 복사·토스트 (결과 공유) ---------------- */
  var lastSummary = "";
  function toast(msg) {
    var t = document.getElementById("mToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "mToast";
      t.className = "m-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(t._hide);
    t._hide = setTimeout(function () { t.classList.remove("is-on"); }, 2400);
  }
  function copyText(text) {
    function done(ok) {
      toast(ok ? "방서를 복사했소. 톡방에 붙여 보시오."
        : "붓이 막혔소. 화면의 요약을 길게 눌러 복사하시오.");
    }
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        done(ok);
      } catch (e) { done(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else fallback();
  }
  function copyButton() {
    return '<button type="button" class="btn-copy" data-act="share">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="17.5" cy="5.5" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6.5" cy="12" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.5" cy="18.5" r="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="m8.9 10.7 6.2-3.6M8.9 13.3l6.2 3.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
      '저잣거리에 소문내기</button>' +
      '<button type="button" class="btn-copy is-soft" data-act="image">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.6" cy="10" r="1.6" fill="currentColor"/><path d="m5.2 17 4.4-4.4 2.9 2.9 2.4-2.4 3.9 3.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '화첩(이미지) 저장</button>' +
      '<button type="button" class="btn-copy is-ghost" data-act="copy">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="12" rx="2.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 6.2V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h1.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' +
      '방서 복사</button>' +
      '<span class="copy-note">저잣거리에 소문내거나 화첩 한 장으로 남기시오</span>';
  }
  function verdictBars(rows) {
    var max = Math.max.apply(null, rows.map(function (r) { return Math.abs(r.value); }).concat([1]));
    return '<div class="verdict-bars">' + rows.map(function (r) {
      var w = Math.round((Math.abs(r.value) / max) * 100);
      if (r.value !== 0 && w < 5) w = 5;
      return '<div class="vbar-row' + (r.best ? " is-best" : "") + '">' +
        '<span class="vbar-name">' + esc(r.name) + "</span>" +
        '<span class="vbar-track"><i class="vbar-fill' + (r.value < 0 ? " neg" : "") + '" style="width:' + (r.value === 0 ? 2 : w) + '%"></i></span>' +
        '<span class="vbar-val">' + r.text + "</span></div>";
    }).join("") + "</div>";
  }
  function stackBar(net, tax) {
    var total = net + tax;
    if (total <= 0) return "";
    var netPct = Math.max(0, Math.min(100, (net / total) * 100));
    return '<div class="stack"><i class="s-net" style="width:' + netPct.toFixed(1) + '%"></i><i class="s-tax" style="width:' + (100 - netPct).toFixed(1) + '%"></i></div>' +
      '<div class="stack-legend"><span><i class="s-net"></i>실수령 <b>' + won(net) + "</b></span>" +
      '<span><i class="s-tax"></i>세금 <b>' + won(tax) + "</b></span></div>";
  }

  function bkRows(rows) {
    return '<div class="breakdown">' + rows.map(function (r) {
      var isSum = r[3] === "sum";
      var valCls = r[4] ? " " + r[4] : "";
      return '<div class="bk-row' + (isSum ? " sum" : "") + '">' +
        '<div class="bk-label">' + r[0] +
        (r[2] ? '<span class="sub">' + esc(r[2]) + "</span>" : "") +
        '</div><div class="bk-value' + valCls + '">' + r[1] + "</div></div>";
    }).join("") + "</div>";
  }

  function detailBlock(label, summary, rows) {
    return '<details class="person-detail">' +
      "<summary><span>" + esc(label) + "</span><span>" + summary + "</span></summary>" +
      bkRows(rows) + "</details>";
  }

  function compareTable(head, rows, cls) {
    return '<div class="cmp-table' + (cls ? " " + cls : "") + '">' +
      '<div class="cmp-head">' + head.map(function (h) { return '<div class="cmp-cell">' + h + "</div>"; }).join("") + "</div>" +
      rows.join("") + "</div>";
  }

  function cmpRow(label, cells, opts) {
    opts = opts || {};
    return '<div class="cmp-row' + (opts.sum ? " is-sum" : "") + '">' +
      '<div class="cmp-label">' + label +
      (opts.sub ? '<span class="sub">' + opts.sub + "</span>" : "") + "</div>" +
      cells.map(function (c) {
        return '<div class="cmp-cell' + (c.cls ? " " + c.cls : "") + '">' + c.text + "</div>";
      }).join("") + "</div>";
  }

  function emptyCard(title, stamp, msg, sub) {
    return '<div class="result-card"><div class="result-head"><h2>' + title +
      '</h2><span class="stamp">' + stamp + "</span></div>" + toolsBlock() +
      '<div class="empty-state"><strong>' + msg + "</strong><p>" + sub + "</p></div></div>";
  }

  /* ---------------- 1. 퇴직금 ---------------- */
  function readSeverance() {
    return {
      hireDate: $("hireDate").value,
      lastWorkDate: $("lastWorkDate").value,
      weeklyHours: decOf("weeklyHours"),
      wage3m: numOf("wage3m"),
      annualBonus: numOf("annualBonus"),
      priorLeavePay: numOf("priorLeavePay"),
      monthlyOrdinary: numOf("monthlyOrdinary")
    };
  }

  /* ---------------- 조선 계급 캐릭터 리액션 (mood.js) ---------------- */
  function moodHtml(m) {
    return (window.MyeongseMood && m) ? window.MyeongseMood.markup(m.k, m.q) : "";
  }
  /* 퇴직금 실수령액 → 5단계 표정 */
  function severanceMood(s) {
    if (!s.eligible) {
      if (!s.wageOk) return { k: "meh", q: "임금을 넣어야 퇴직 엽전이 나오오. 지금은 0원!" };
      return { k: "broke", q: "퇴직금 지급 대상이 아니오… 내 엽전은 어디로 갔단 말이오?" };
    }
    var n = s.net;
    if (n >= 20000000) return { k: "cheers", q: "실수령 " + won(n) + "! 이 정도면 영의정 등극, 한턱 크게 내야겠구려!" };
    if (n >= 5000000) return { k: "happy", q: "실수령 " + won(n) + ". 곳간이 넉넉하니 부채질이 절로 나오!" };
    if (n >= 1000000) return { k: "meh", q: "에게~~ 겨우 " + won(n) + "… 근속에 비해 엽전 한 닢이오!" };
    return { k: "sweat", q: "실수령 " + won(n) + "… 이게 퇴직 엽전인가 싶소ㅠ" };
  }
  /* 실업급여 총액 → 5단계 표정 */
  function unemploymentMood(u) {
    if (!u.wageOk) return { k: "meh", q: "임금을 넣어야 급여액이 나오오. 일단 보류!" };
    if (!u.reasonOk) return { k: "broke", q: "자발적 퇴사는 원칙적으로 수급 제한… 사정이 있으면 인정될 수 있소" };
    if (!u.daysOk) return { k: "broke", q: "피보험 180일 미달… 다음엔 채워서 나가야 하오ㅠ" };
    var t = u.total;
    if (t >= 10000000) return { k: "cheers", q: "총 " + won(t) + "! 당분간 국고가 나를 먹여 살리니 영의정 등극이오!" };
    if (t >= 4000000) return { k: "happy", q: "총 " + won(t) + ". 곳간이 넉넉하니 숨 돌릴 만하구려!" };
    if (t >= 1500000) return { k: "meh", q: "총 " + won(t) + "… 월세 내면 엽전 한 닢도 안 남소!" };
    return { k: "sweat", q: "총 " + won(t) + "… 거지꼴 직전, 새 일자리부터 찾아야 하오!" };
  }
  /* IRP 절세액 → 5단계 표정 */
  function irpMood(i) {
    if (i.saving <= 0) return { k: "meh", q: "퇴직소득세가 0원… IRP로 옮겨도 절세는 없소." };
    if (i.saving >= 1000000) return { k: "cheers", q: "세금 " + won(i.saving) + "이 사라졌으니 영의정 등극이오! IRP 대박!" };
    if (i.saving >= 300000) return { k: "happy", q: won(i.saving) + " 절세. 양반의 품격은 갖춘 선택이오!" };
    return { k: "meh", q: "절세 " + won(i.saving) + "… 엽전 한 닢 값이오!" };
  }
  /* 연차수당 → 5단계 표정 */
  function leaveMood(l) {
    if (!l.unusedDays || l.pay <= 0) return { k: "broke", q: "미사용 연차 0일… 엽전은 0원, 대신 푹 쉬었겠구려?" };
    if (l.pay >= 3000000) return { k: "cheers", q: won(l.pay) + "! 연차 안 쓴 게 이렇게 엽전이 되니 영의정 등극이오!" };
    if (l.pay >= 1000000) return { k: "happy", q: won(l.pay) + ". 곳간이 넉넉해졌으니 부채질이 절로 나오!" };
    return { k: "meh", q: "에게~~ 겨우 " + won(l.pay) + ". 그냥 쉴 걸 그랬나?" };
  }

  function renderSeverance(s) {
    var title = "퇴직금·퇴직소득세";
    if (!s.hireDate || !s.lastWorkDate || s.errors.length) {
      var orderErr = s.errors.indexOf("order") >= 0;
      return emptyCard(title, "2026~2027년 세법",
        orderErr ? "마지막 근무일이 입사일보다 빠릅니다" : "입사일과 마지막 근무일을 넣어 주세요",
        orderErr ? "입사일과 마지막 근무일을 다시 확인해 주세요." : "재직일수와 3개월 임금으로 퇴직금과 퇴직소득세를 계산합니다.");
    }

    var headline, sub, banner = "";
    if (!s.yearOk) {
      headline = "지급 대상 아님";
      sub = "계속근로기간 " + nf.format(s.serviceDays) + "일 (1년 미만)";
      banner = '<div class="diff-banner warn">계속근로기간이 1년 미만이면 법정 퇴직금이 발생하지 않습니다. ' +
        "1년 미만 근로자에게 퇴직금을 주기로 근로계약·취업규칙에 정했다면 그 기준을 따릅니다.</div>";
    } else if (!s.hourOk) {
      headline = "지급 대상 아님";
      sub = "4주 평균 1주 소정근로 " + (Math.round(s.weeklyHours * 10) / 10) + "시간 (15시간 미만)";
      banner = '<div class="diff-banner warn">4주를 평균해 1주 소정근로시간이 15시간 미만이면 퇴직금 지급 대상이 아닙니다. ' +
        "주 15시간 이상인 주가 섞여 있으면 마지막 근무일부터 4주 단위로 역산해 판정합니다.</div>";
    } else if (!s.wageOk) {
      headline = "임금을 입력해 주세요";
      sub = "3개월 임금총액과 월 통상임금이 모두 0원입니다.";
    } else {
      headline = won(s.pay);
      sub = "근속 " + s.serviceYears + "년 (재직 " + nf.format(s.serviceDays) + "일) · 3개월 " + s.periodDays + "일 기준";
      if (s.ordinaryApplied) {
        banner = '<div class="diff-banner zero">평균임금 ' + won(s.averageDaily) + "보다 <b>통상임금 " + won(s.ordinaryDaily) +
          "</b>이 높아, 법에 따라 통상임금으로 계산했습니다. 상여·수당이 적은 달이 끼었을 때 생깁니다.</div>";
      }
    }

    var mood = severanceMood(s);
    var rows = [
      ["재직일수", nf.format(s.serviceDays) + "일", dateText(s.hireDate) + " → " + dateText(s.lastWorkDate) + " (다음 날 퇴직)"],
      ["근속연수", s.serviceYears + "년", "1년 미만 월수는 1년으로 올림"],
      ["3개월 임금총액", won(s.wage3m), dateText(s.periodStart) + " ~ " + dateText(s.periodEnd) + " · " + s.periodDays + "일"],
      ["정기상여 3/12", "+" + won(s.bonusShare), "연간 상여 " + won(s.annualBonus)],
      ["연차수당 3/12", "+" + won(s.leaveShare), "이미 지급된 연차수당 " + won(s.priorLeavePay)],
      ["1일 평균임금", won(s.averageDaily), "임금총액 ÷ " + s.periodDays + "일"],
      ["1일 통상임금", won(s.ordinaryDaily), "월 통상임금 ÷ " + RetireCalc.monthlyStdHours(s.weeklyHours) + "시간 × " + RetireCalc.dailyHoursOf(s.weeklyHours) + "시간"],
      ["적용 임금", won(s.appliedDaily), s.ordinaryApplied ? "통상임금이 더 높아 통상임금 적용" : "평균임금 적용"]
    ];
    if (s.eligible) {
      rows.push(["퇴직금", won(s.pay), "적용 임금 × 30일 × " + nf.format(s.serviceDays) + "÷365", "sum"]);
      rows.push(["퇴직소득세", "−" + won(s.tax.tax), "근속 " + s.tax.years + "년 기준", "neg"]);
      rows.push(["지방소득세", "−" + won(s.tax.localTax), "퇴직소득세의 10%", "neg"]);
      rows.push(["실수령 퇴직금", won(s.net), "", "sum"]);
    } else {
      rows.push(["퇴직금", "0원", "지급 요건 미충족", "sum"]);
    }

    var taxDetail = "";
    if (s.eligible) {
      taxDetail = detailBlock("퇴직소득세 계산 과정", "총 " + won(s.tax.total), [
        ["퇴직소득금액", won(s.tax.pay), "퇴직금 전액"],
        ["근속연수공제", "−" + won(s.tax.serviceDeduction), s.tax.years + "년"],
        ["환산급여", won(s.tax.converted), "(퇴직소득 − 근속연수공제) ÷ " + s.tax.years + " × 12"],
        ["환산급여공제", "−" + won(s.tax.convertedDeduction), "환산급여 구간별 공제"],
        ["퇴직소득 과세표준", won(s.tax.taxBase), ""],
        ["환산산출세액", won(s.tax.convertedTax), "과세표준 × 기본세율 − 누진공제"],
        ["퇴직소득세", won(s.tax.tax), "환산산출세액 ÷ 12 × " + s.tax.years + "년", "sum"],
        ["지방소득세", won(s.tax.localTax), "퇴직소득세의 10%"]
      ]);
    }

    lastSummary = [
      "[명세] 퇴직금·퇴직소득세",
      "· 퇴직금(세전): " + won(s.pay),
      s.eligible ? "· 세금 " + won(s.tax.total) + " → 실수령 " + won(s.net) + " (실효세율 " + pct(s.tax.effectiveRate, 2) + ")" : "· " + sub,
      "· 근속 " + s.tax.years + "년 기준 · 지급일 " + dateText(s.lastWorkDate),
      "· 김명세: " + mood.q,
      "직접 계산: https://myeongse.kr/retire/"
    ].join("\n");

    return '<div class="result-card">' +
      '<div class="result-head"><h2>' + title + '</h2><span class="stamp">2026~2027년 세법</span></div>' +
      toolsBlock() +
      '<div class="verdict">' +
      '<div class="verdict-head"><span class="verdict-pill">퇴직 엽전 판정</span><span class="verdict-stamp">세금까지 반영</span></div>' +
      '<p class="verdict-label">' + (s.eligible ? "세후 실수령액" : "지급 여부") + "</p>" +
      '<p class="verdict-amount ' + (s.eligible ? "pos" : "neg") + '">' + (s.eligible ? won(s.net) : "지급 대상 아님") + "</p>" +
      moodHtml(mood) +
      '<p class="verdict-line">' + (s.eligible
        ? "퇴직금 <b>" + won(s.pay) + "</b>에서 퇴직소득세·지방소득세 <b>" + won(s.tax.total) + "</b>을 빼면 실수령 <b class=\"is-good\">" + won(s.net) + "</b>입니다."
        : sub) + "</p>" +
      (s.eligible ? stackBar(s.net, s.tax.total) : "") +
      '<div class="verdict-actions">' + copyButton() + "</div></div>" +
      '<p class="result-sub">' + sub + "</p>" +
      banner +
      '<div class="section-label">계산 내역 <span>퇴직금</span></div>' +
      bkRows(rows) +
      taxDetail +
      '<p class="small-note">퇴직금은 지급사유가 생긴 날부터 14일 이내에 지급해야 합니다. 퇴직소득세는 2026·2027년 모두 같은 소득세법 기준이며, IRP로 받으면 당장 원천징수하지 않고 연금으로 받을 때까지 과세가 미뤄집니다. ' +
      "퇴직 전 3개월에 지급된 연차수당은 임금총액에 넣고, 퇴직하면서 정산받는 잔여 연차수당은 평균임금에 넣지 않습니다.</p>" +
      "</div>";
  }

  /* ---------------- 2. 실업급여 ---------------- */
  function readUnemployment() {
    return {
      lastWorkDate: $("unempLastWork").value,
      age: numOf("unempAge"),
      insuredMonths: numOf("unempInsuredMonths"),
      dailyHours: decOf("unempDailyHours") || 8,
      reason: $("unempReason").value,
      disabled: $("unempDisabled").checked,
      wage3m: numOf("unempWage3m"),
      reform2027: $("unempReform").checked
    };
  }

  function renderUnemployment(u) {
    var title = "실업급여(구직급여)";
    if (!u.lastWorkDate) {
      return emptyCard(title, "2026~2027년", "마지막 근무일을 넣어 주세요",
        "이직일 기준 연도와 나이·피보험기간으로 1일 금액과 받는 일수를 계산합니다.");
    }

    var headline, sub, banner = "";
    if (!u.wageOk) {
      headline = "임금을 입력해 주세요";
      sub = "퇴직 전 3개월 임금총액이 0원입니다.";
    } else if (!u.reasonOk) {
      headline = "수급 자격 없음";
      sub = "자발적 퇴사 · 1일 " + won(u.daily) + " (참고)";
      banner = '<div class="diff-banner warn"><b>자발적 퇴사</b>는 원칙적으로 구직급여 수급자격이 제한됩니다. ' +
        "임금체불, 최저임금 미달, 통근 곤란(왕복 3시간 이상), 질병·육아 등 고용보험법 시행규칙 별표 2의 정당한 사유가 있으면 인정될 수 있으며, 최종 판정은 고용센터가 합니다.</div>";
    } else if (!u.daysOk) {
      headline = "180일 요건 미충족";
      sub = "피보험 단위기간 " + nf.format(u.insuredDays) + "일 (180일 미만)";
      banner = '<div class="diff-banner warn">최종 이직일 이전 18개월 중 <b>피보험 단위기간(보수를 받은 날) 180일 이상</b>이어야 합니다. ' +
        "개월로 입력한 값은 1개월=30일로 환산했습니다. 정확한 일수는 이직확인서로 확인하세요.</div>";
    } else {
      headline = "1일 " + won(u.daily);
      sub = "소정급여일수 " + u.benefitDays + "일 · 총 <b>" + won(u.total) + "</b>";
      if (u.capReversed) {
        banner = '<div class="diff-banner">2027년에는 최저임금 인상으로 하한액 <b>' + won(u.lower) +
          "</b>이 현행 시행령 상한액 " + won(u.capDaily) + "보다 높아집니다. 현행법대로면 상한을 넘는 하한액이 적용되고, " +
          "상한을 하한의 103%로 연동하는 개정안이 공포되면 1일 약 <b>70,568원</b>까지 받을 수 있습니다.</div>";
      } else if (u.capped) {
        banner = '<div class="diff-banner zero">퇴직 전 평균임금이 높아 <b>상한액 ' + won(u.capDaily) + "</b>이 적용됐습니다. 평균임금의 60%는 " + won(u.sixty) + "입니다.</div>";
      } else if (u.lowerApplied) {
        banner = '<div class="diff-banner zero">평균임금의 60%(' + won(u.sixty) + ")가 하한액보다 낮아 <b>하한액 " + won(u.lower) + "</b>이 적용됐습니다.</div>";
      }
    }

    var rows = [
      ["이직일(자격상실일)", dateText(u.retirementDate), "마지막 근무일 다음 날 · " + u.year + "년 기준"],
      ["퇴직 전 3개월", dateText(u.periodStart) + " ~ " + dateText(u.periodEnd), u.periodDays + "일"],
      ["1일 평균임금", won(u.averageDaily), "3개월 임금총액 ÷ " + u.periodDays + "일"],
      ["기초일액 상한", won(u.capBase), "시행령 제68조"],
      ["평균임금의 60%", won(u.sixty), "상한 적용 후"],
      ["1일 하한액", won(u.lower), "최저임금 " + nf.format(RetireCalc.C.MIN_WAGE[u.year]) + "원 × " + u.dailyHours + "시간 × 80%"],
      ["적용 1일 구직급여", won(u.daily), u.lowerApplied ? "하한액 적용" : (u.capped ? "상한액 적용" : "60% 적용"), "sum"],
      ["소정급여일수", u.benefitDays + "일", (u.age >= 50 || u.disabled ? "만 50세 이상·장애인" : "만 50세 미만") + " · 가입 " + u.insuredMonths + "개월"],
      ["총 예상 수령액", won(u.total), "1일 × " + u.benefitDays + "일", "sum"]
    ];

    var mood = unemploymentMood(u);
    lastSummary = [
      "[명세] 실업급여(구직급여)",
      "· 이직일 " + dateText(u.retirementDate) + " · " + u.year + "년 기준",
      u.eligible ? "· 1일 " + won(u.daily) + " × " + u.benefitDays + "일 = 총 " + won(u.total)
                 : "· " + headline,
      u.eligible ? "· 월 환산 약 " + won(u.monthlyEquivalent) + " · 7일 대기 후 지급" : "· 고용센터 최종 판정 필요",
      "· 김명세: " + mood.q,
      "직접 계산: https://myeongse.kr/retire/"
    ].join("\n");

    return '<div class="result-card">' +
      '<div class="result-head"><h2>' + title + '</h2><span class="stamp">' + u.year + "년 이직 기준</span></div>" +
      toolsBlock() +
      '<div class="verdict">' +
      '<div class="verdict-head"><span class="verdict-pill">실업급여 판정</span><span class="verdict-stamp">' + u.year + "년 기준</span></div>" +
      '<p class="verdict-label">' + (u.eligible ? "총 예상 수령액" : "수급 자격") + "</p>" +
      '<p class="verdict-amount ' + (u.eligible ? "" : "neg") + '">' + (u.eligible ? won(u.total) : headline) + "</p>" +
      moodHtml(mood) +
      '<p class="verdict-line">' + (u.eligible
        ? "1일 <b>" + won(u.daily) + "</b> × 소정급여일수 <b>" + u.benefitDays + "</b>일 · 월 환산 약 <b>" + won(u.monthlyEquivalent) + "</b>"
        : sub) + "</p>" +
      (u.eligible ? '<p class="verdict-meta"><span>평균임금의 60% <b>' + won(u.sixty) + "</b></span><span>하한 <b>" + won(u.lower) + "</b></span><span>상한 <b>" + won(u.capDaily) + "</b></span></p>" : "") +
      '<div class="verdict-actions">' + copyButton() + "</div></div>" +
      '<p class="result-sub">' + sub + "</p>" +
      (u.eligible ? '<p class="result-note">7일 대기기간 뒤부터 실업인정일마다 지급됩니다.</p>' : "") +
      banner +
      '<div class="section-label">계산 내역 <span>구직급여</span></div>' +
      bkRows(rows) +
      '<p class="small-note">나이는 이직일 현재 만 나이, 가입기간은 피보험기간(고용보험 가입기간)입니다. 소정급여일수는 120~270일이고, ' +
      "중간에 취업하면 남은 일수는 지급되지 않습니다. 2027년 상한액은 상한 연동 시행령 개정안이 공포되기 전이라 현행 113,500원 기준으로 계산하며, 개정되면 달라집니다.</p>" +
      "</div>";
  }

  /* ---------------- 3. IRP ---------------- */
  function readIrp() {
    return {
      severancePay: numOf("irpPay"),
      serviceYears: numOf("irpYears"),
      payoutYears: Number($("irpPayout").value) || 10
    };
  }

  function renderIrp(i) {
    var title = "IRP 연금 vs 일시금";
    if (!i.severancePay || !i.serviceYears) {
      return emptyCard(title, "2026년 세법", "퇴직금과 근속연수를 넣어 주세요",
        "일시금으로 받을 때와 IRP에 넣고 연금으로 나눠 받을 때의 퇴직소득세를 비교합니다.");
    }

    var headline = signedWon(i.saving);
    var sub = "일시금 " + won(i.lump.total) + " → 연금 " + won(i.pension.total) + " (" + i.payoutYears + "년 수령)";
    var banner = i.pension.total === 0
      ? '<div class="diff-banner zero">퇴직소득세가 0원이라 IRP 연금수령의 세금 절감 효과도 없습니다.</div>'
      : '<div class="diff-banner">퇴직금을 받은 날부터 60일 이내에 IRP로 입금하면 이체 시점에 <b>원천징수 0원</b>이고, 연금으로 받는 동안 퇴직소득세를 ' +
        (i.payoutYears <= 10 ? "30%" : (i.payoutYears <= 20 ? "35%" : "40%")) + " 덜 냅니다. " +
        "세금 " + won(i.lump.total) + "이 <b>" + won(i.pension.total) + "</b>로 줄어 " + signedWon(-i.saving) + " 차이입니다.</div>";

    var rows = [
      ["퇴직금", won(i.severancePay), "근속 " + i.serviceYears + "년"],
      ["퇴직소득세", won(i.lump.tax), "일시금"],
      ["지방소득세", won(i.lump.localTax), "일시금"],
      ["일시금 총 세금", won(i.lump.total), "즉시 원천징수", "sum"],
      ["연금 적용률", pct(i.applyRate, 1), "연금외수령 세율의 70·60·50%"],
      ["연금 퇴직소득세", won(i.pension.tax), i.payoutYears + "년 균등 수령"],
      ["연금 지방소득세", won(i.pension.localTax), ""],
      ["연금 총 세금", won(i.pension.total), "", "sum"],
      ["절감액", signedWon(i.saving), "일시금 대비", "sum"]
    ];

    var mood = irpMood(i);
    lastSummary = [
      "[명세] IRP 연금 vs 일시금",
      "· 퇴직금 " + won(i.severancePay) + " (근속 " + i.serviceYears + "년)",
      "· 일시금 세금 " + won(i.lump.total) + " → IRP 연금 세금 " + won(i.pension.total),
      "· 절감액 " + signedWon(i.saving) + " (" + i.payoutYears + "년 수령 기준)",
      "· 연 수령액 " + won(i.pension.annualPay) + " · 연 세금 약 " + won(i.pension.annualTotal),
      "· 김명세: " + mood.q,
      "직접 계산: https://myeongse.kr/retire/"
    ].join("\n");

    return '<div class="result-card">' +
      '<div class="result-head"><h2>' + title + '</h2><span class="stamp">2026년 세법</span></div>' +
      toolsBlock() +
      '<div class="verdict">' +
      '<div class="verdict-head"><span class="verdict-pill">IRP 절세 판정</span><span class="verdict-stamp">' + i.payoutYears + "년 수령</span></div>" +
      '<p class="verdict-label">일시금 대비 절감액</p>' +
      '<p class="verdict-amount pos">' + (i.saving > 0 ? signedWon(i.saving) : won(0)) + "</p>" +
      moodHtml(mood) +
      '<p class="verdict-line">' + (i.saving > 0
        ? "일시금으로 받으면 세금 <b>" + won(i.lump.total) + "</b>, IRP 연금으로 받으면 <b class=\"is-good\">" + won(i.pension.total) + "</b>입니다."
        : "퇴직소득세가 0원이라 IRP 연금수령의 절세 효과도 없습니다.") + "</p>" +
      verdictBars([
        { name: "일시금", value: i.lump.total, text: won(i.lump.total) },
        { name: "IRP 연금", value: i.pension.total, text: won(i.pension.total), best: i.saving > 0 }
      ]) +
      '<div class="verdict-actions">' + copyButton() + "</div></div>" +
      '<p class="result-sub">' + sub + "</p>" +
      banner +
      '<div class="section-label">수령 방식 비교 <span>총액</span></div>' +
      bkRows(rows) +
      '<div class="offer-cards">' +
      '<div class="offer-card"><span class="oc-name">일시금</span><span class="oc-net">' + won(i.lump.net) + '</span><span class="oc-meta">세후 ' + won(i.lump.net) + " · 즉시 수령</span></div>" +
      '<div class="offer-card is-best"><span class="oc-name">IRP 연금 <span class="oc-badge">절세</span></span><span class="oc-net">' + won(i.pension.net) + '</span><span class="oc-meta">' + i.payoutYears + "년간 연 " + won(i.pension.annualPay) + "</span></div>" +
      "</div>" +
      '<p class="small-note">IRP 연금수령은 만 55세 이후 연금수령 개시 신청, 가입 5년 경과, 연금수령한도 이내 인출 요건을 갖춰야 합니다. 퇴직금은 받은 날부터 60일 이내에 IRP에 입금해야 과세이연됩니다. ' +
      "2026년 지급분부터 실제 수령연차 20년 초과 구간은 50%가 적용됩니다. IRP 운용수익은 퇴직소득이 아니라 연금소득으로 따로 과세되고, 연 1,500만원 합산 판정에도 들어갑니다.</p>" +
      "</div>";
  }

  /* ---------------- 4. 연차수당 ---------------- */
  function readLeave() {
    return {
      monthlyOrdinary: numOf("leaveMonthly"),
      weeklyHours: decOf("leaveWeekly") || 40,
      unusedDays: numOf("leaveDays")
    };
  }

  function renderLeave(l) {
    var title = "연차수당(미사용)";
    if (!l.monthlyOrdinary) {
      return emptyCard(title, "2026년 기준", "월 통상임금을 넣어 주세요",
        "미사용 연차 일수에 1일 통상임금을 곱해 퇴직 정산 연차수당을 계산합니다.");
    }
    var headline = won(l.pay);
    var sub = "1일 통상임금 " + won(l.dailyOrdinary) + " × " + l.unusedDays + "일";
    var rows = [
      ["월 통상임금", won(l.monthlyOrdinary), "기본급 + 매월 고정 수당"],
      ["월 소정근로시간", nf.format(l.monthlyStdHours) + "시간", "주 " + l.weeklyHours + "시간 · 주휴 포함"],
      ["시간급 통상임금", won(l.hourlyOrdinary), "월 통상임금 ÷ " + l.monthlyStdHours + "시간"],
      ["1일 통상임금", won(l.dailyOrdinary), "시간급 × " + l.dailyHours + "시간"],
      ["미사용 연차", l.unusedDays + "일", ""],
      ["연차수당", won(l.pay), "1일 통상임금 × 미사용 일수", "sum"]
    ];
    var mood = leaveMood(l);
    lastSummary = [
      "[명세] 미사용 연차수당",
      "· 연차수당: " + won(l.pay),
      "· 1일 통상임금 " + won(l.dailyOrdinary) + " × " + l.unusedDays + "일",
      "· 월 통상임금 " + won(l.monthlyOrdinary) + " · 주 " + l.weeklyHours + "시간",
      "· 김명세: " + mood.q,
      "직접 계산: https://myeongse.kr/retire/"
    ].join("\n");

    return '<div class="result-card">' +
      '<div class="result-head"><h2>' + title + '</h2><span class="stamp">2026년 기준</span></div>' +
      toolsBlock() +
      '<div class="verdict">' +
      '<div class="verdict-head"><span class="verdict-pill">연차 엽전 판정</span><span class="verdict-stamp">2026년 기준</span></div>' +
      '<p class="verdict-label">받을 연차수당</p>' +
      '<p class="verdict-amount">' + headline + "</p>" +
      moodHtml(mood) +
      '<p class="verdict-line">월 통상임금 <b>' + won(l.monthlyOrdinary) + "</b> 기준 · 퇴직금과 별도로 받는 돈</p>" +
      '<div class="verdict-actions">' + copyButton() + "</div></div>" +
      '<p class="result-sub">' + sub + "</p>" +
      '<p class="result-note">퇴직금과 별도로 받는 돈입니다. 퇴직 후 14일 이내 지급이 원칙이고, 못 받으면 3년 안에 청구할 수 있습니다.</p>' +
      '<div class="section-label">계산 내역 <span>연차수당</span></div>' +
      bkRows(rows) +
      '<p class="small-note">연차수당은 통상임금으로 계산합니다. 퇴직 전 해에 이미 지급된 연차수당은 그 금액의 3/12이 퇴직금 평균임금에 들어가지만, ' +
      "퇴직하면서 정산받는 이 연차수당은 평균임금에 들어가지 않습니다. 회사 취업규칙이 평균임금으로 정하면 그 기준을 따릅니다.</p>" +
      "</div>";
  }

  /* ---------------- 렌더 ---------------- */
  function paint(html) {
    if (html === lastHTML) return;
    lastHTML = html;
    $("results").innerHTML = html;
  }

  function updateMini(label, value) {
    if (!$("miniBar")) return;
    $("miniLabel").textContent = label;
    $("miniValue").textContent = value;
  }

  function render() {
    try {
      if (mode === "severance") {
        var s = RetireCalc.severance(readSeverance());
        paint(renderSeverance(s));
        updateMini(s.eligible ? "퇴직금" : "퇴직금", s.eligible ? won(s.pay) : (s.yearOk === false || s.hourOk === false ? "지급 대상 아님" : "—"));
      } else if (mode === "unemployment") {
        var u = RetireCalc.unemployment(readUnemployment());
        paint(renderUnemployment(u));
        updateMini(u.eligible ? "1일 구직급여" : "수급 자격", u.eligible ? won(u.daily) : (u.lastWorkDate ? "확인 필요" : "—"));
      } else if (mode === "irp") {
        var i = RetireCalc.irpCompare(readIrp());
        paint(renderIrp(i));
        updateMini("IRP 절감액", i.severancePay && i.serviceYears ? signedWon(i.saving) : "—");
      } else {
        var l = RetireCalc.annualLeave(readLeave());
        paint(renderLeave(l));
        updateMini("연차수당", l.monthlyOrdinary ? won(l.pay) : "—");
      }
    } catch (e) {
      console.error(e);
      paint('<div class="result-card"><p>입력값을 확인해 주세요.</p></div>');
      updateMini("계산 오류", "-");
    }
  }
  function scheduleRender() {
    clearTimeout(timer);
    timer = setTimeout(render, 80);
  }

  /* ---------------- 모드 ---------------- */
  var TABS = {
    severance: "tabSeverance",
    unemployment: "tabUnemployment",
    irp: "tabIrp",
    leave: "tabLeave"
  };
  var FORMS = {
    severance: "formSeverance",
    unemployment: "formUnemployment",
    irp: "formIrp",
    leave: "formLeave"
  };
  function setMode(next) {
    var wasDemo = isDemo;
    mode = next;
    Object.keys(TABS).forEach(function (key) {
      var tab = $(TABS[key]);
      var on = key === next;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-selected", String(on));
      $(FORMS[key]).hidden = !on;
    });
    if (wasDemo) applyDemo(next);
    else render();
  }

  /* ---------------- 초기값·초기화 ---------------- */
  var DEMO = {
    severance: {
      hireDate: "2017-01-02", lastWorkDate: "2026-12-31", weeklyHours: "40",
      wage3m: "12,000,000", annualBonus: "4,000,000", priorLeavePay: "1,200,000", monthlyOrdinary: "4,000,000"
    },
    unemployment: {
      unempLastWork: "2026-12-30", unempAge: "45", unempInsuredMonths: "120", unempDailyHours: "8",
      unempReason: "involuntary", unempWage3m: "12,000,000", unempReform: false, unempDisabled: false
    },
    irp: { irpPay: "50,000,000", irpYears: "10", irpPayout: "10" },
    leave: { leaveMonthly: "4,000,000", leaveWeekly: "40", leaveDays: "7" }
  };
  var ALL_FIELDS = [
    "hireDate", "lastWorkDate", "weeklyHours", "wage3m", "annualBonus", "priorLeavePay", "monthlyOrdinary",
    "unempLastWork", "unempAge", "unempInsuredMonths", "unempDailyHours", "unempWage3m",
    "irpPay", "irpYears", "leaveMonthly", "leaveWeekly", "leaveDays"
  ];
  function clearFields() {
    ALL_FIELDS.forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.value = id.indexOf("Date") >= 0 || id === "unempLastWork" ? "" : (id === "weeklyHours" || id === "leaveWeekly" || id === "unempDailyHours" ? "40" : "0");
    });
    if ($("unempDailyHours")) $("unempDailyHours").value = "8";
    ["unempDisabled", "unempReform"].forEach(function (id) { if ($(id)) $(id).checked = false; });
    if ($("unempReason")) $("unempReason").value = "involuntary";
    if ($("irpPayout")) $("irpPayout").value = "10";
  }

  function applyDemo(next) {
    var m = next || mode;
    applying = true;
    clearFields();
    var src = DEMO[m];
    Object.keys(src).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      if (el.type === "checkbox") el.checked = !!src[id];
      else el.value = src[id];
    });
    applying = false;
    isDemo = true;
    render();
  }

  function clearAll() {
    applying = true;
    clearFields();
    applying = false;
    isDemo = false;
    render();
    var first = mode === "severance" ? $("hireDate") : (mode === "unemployment" ? $("unempLastWork") : (mode === "irp" ? $("irpPay") : $("leaveMonthly")));
    if (first) {
      try { first.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { first.scrollIntoView(); }
      first.focus({ preventScroll: true });
    }
  }

  /* ---------------- 이벤트 ---------------- */
  document.addEventListener("DOMContentLoaded", function () {
    if ($("miniBar")) $("miniBar").hidden = false;

    Object.keys(TABS).forEach(function (key) {
      $(TABS[key]).addEventListener("click", function () { setMode(key); });
    });

    Object.keys(FORMS).forEach(function (key) {
      var form = $(FORMS[key]);
      form.addEventListener("input", function (e) {
        if (!applying) isDemo = false;
        scheduleRender();
      });
      form.addEventListener("change", function () {
        if (!applying) isDemo = false;
        scheduleRender();
      });
      form.addEventListener("focusout", function (e) {
        if (e.target.matches('input[type="text"]')) fmtInput(e.target);
      });
    });

    ["resetBtn", "resetBtn2", "resetBtn3", "resetBtn4"].forEach(function (id) {
      if ($(id)) $(id).addEventListener("click", clearAll);
    });
    ["demoBtn", "demoBtn2", "demoBtn3", "demoBtn4"].forEach(function (id) {
      if ($(id)) $(id).addEventListener("click", function () { applyDemo(); });
    });
    if ($("miniJump")) {
      $("miniJump").addEventListener("click", function () {
        $("results").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    $("results").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-act]");
      if (!btn) return;
      var act = btn.getAttribute("data-act");
      if (act === "copy") { copyText(window.MYShare ? MYShare.versioned(lastSummary) : lastSummary); return; }
      if (act === "share") { if (window.MYShare) MYShare.share(lastSummary); else copyText(lastSummary); return; }
      if (act === "image") { if (window.MYShare) MYShare.saveImage(lastSummary, btn); else copyText(lastSummary); return; }
      if (act === "clear") clearAll();
      else applyDemo();
    });

    applyDemo("severance");
  });
})();
