/* 시급·주휴수당·최저임금 계산기 화면 제어 — calc.js(HourlyCalc)만 사용합니다. */
(function () {
  "use strict";
  if (!window.HourlyCalc) return;
  var H = window.HourlyCalc;

  var state = { source: "hourly" };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString("ko-KR") + "원"; }
  function hourlyWon(n) {
    var v = Math.round((Number(n) || 0) * 100) / 100;
    var isInt = Math.abs(v - Math.round(v)) < 1e-9;
    return v.toLocaleString("ko-KR", isInt ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "원";
  }
  function gapWon(n) {
    var v = Number(n) || 0;
    if (v > 0 && Math.round(v) === 0) return "1원 미만";
    return won(v);
  }
  function pct(n) {
    var v = Math.round((Number(n) || 0) * 1000) / 10;
    return (v > 0 ? "+" : "") + v.toLocaleString("ko-KR") + "%";
  }
  function plainNum(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }
  function numOf(id) { var el = $(id); return el ? H.num(el.value) : 0; }

  var SRC_LABEL = { hourly: "시급", daily: "일급", weekly: "주급", monthly: "월급", annual: "연봉" };
  var SRC_HINT = {
    hourly: "시간당 받는 시급을 넣으세요. 예: 10,700",
    daily: "하루치 급여를 넣으면 시급으로 되돌려 계산합니다.",
    weekly: "주휴수당을 포함한 한 주 급여를 넣으세요.",
    monthly: "한 달 급여(세전)를 넣으면 시급으로 되돌려 계산합니다.",
    annual: "연봉(세전)을 넣으면 월급과 시급으로 되돌려 계산합니다."
  };

  function readInput() {
    return {
      year: $("year") ? Number($("year").value) : 2027,
      source: state.source,
      amount: numOf("amount"),
      weeklyHours: $("weeklyHours") ? $("weeklyHours").value : 40,
      attended: $("attended") ? $("attended").checked : true,
      probation: $("probation") ? $("probation").checked : false
    };
  }

  function paint(html) { $("results").innerHTML = html; }

  function rows(list) {
    return '<div class="bk-list">' + list.map(function (r) {
      var cls = r[3] ? " " + r[3] : "";
      return '<div class="bk-row' + (r[4] ? " sum" : "") + '">' +
        '<div class="bk-label">' + r[0] + (r[2] ? '<span class="sub">' + esc(r[2]) + "</span>" : "") + "</div>" +
        '<div class="bk-value' + cls + '">' + r[1] + "</div></div>";
    }).join("") + "</div>";
  }

  function holidaySteps(r) {
    var items = [];
    var wStr = String(r.weeklyHours);
    if (r.capped) {
      items.push("입력한 " + r.weeklyHoursInput + "시간 가운데 40시간을 넘는 " + (Math.round((r.weeklyHoursInput - r.weeklyHours) * 100) / 100) +
        "시간은 연장근로(가산수당 별도)라 소정근로 40시간으로 셌소.");
    }
    items.push("1주 소정근로시간 <b>" + wStr + "시간</b> — " +
      (r.over15 ? "4주 평균 15시간 이상이니 주휴 대상이오." : "15시간 미만이라 주휴수당이 없소(근로기준법 제18조 제3항)."));
    if (r.over15) {
      items.push("소정근로일 개근 — " + (r.attended ? "충족이오." : "이번 주는 개근하지 않았소. 그 주의 주휴수당은 없소."));
    }
    if (r.eligible) {
      items.push("주휴시간 = " + wStr + " ÷ 40 × 8 = <b>" + r.holidayHours + "시간</b>" +
        (r.weeklyHours >= 40 ? " (주 40시간 이상은 8시간)" : ""));
      items.push("주휴수당 = " + r.holidayHours + "시간 × " + hourlyWon(r.hourly) + " = <b>" + won(r.holidayPay) + "</b>");
      items.push("주급 = (" + wStr + "시간 × " + hourlyWon(r.hourly) + ") + 주휴수당 " + won(r.holidayPay) + " = <b>" + won(r.weeklyTotal) + "</b>");
    } else {
      items.push("주휴수당 = <b>0원</b>");
      items.push("주급 = " + wStr + "시간 × " + hourlyWon(r.hourly) + " = <b>" + won(r.weeklyTotal) + "</b>");
    }
    items.push("월 소정근로시간 = (" + wStr + " + 주휴 " + r.holidayHours + ") × 4.345주 = " +
      (r.monthlyHours === 209 ? "208.6 → <b>209시간</b>" : "<b>" + r.monthlyHours + "시간</b>") +
      " · 월급 = " + hourlyWon(r.hourly) + " × " + r.monthlyHours + "시간 = <b>" + won(r.monthly) + "</b>");
    return '<ol class="steps hw-steps">' + items.map(function (t) { return "<li>" + t + "</li>"; }).join("") + "</ol>";
  }

  function minCheck(r) {
    var label = r.year + "년 최저임금 " + H.C.MIN_WAGE[r.year].hourly.toLocaleString("ko-KR") + "원";
    if (r.probation) label = "수습 감액(90%) 기준 " + hourlyWon(r.min.hourly) + " · 정식 " + r.minWage.hourly.toLocaleString("ko-KR") + "원";
    if (r.minOk) {
      var over = r.hourly - r.min.hourly;
      var overPct = r.min.hourly > 0 ? (r.hourly / r.min.hourly - 1) : 0;
      var head = r.probation ? "수습 감액 기준으로는 이상이오" : (over <= H.C.EPS ? "최저임금에 딱 맞소" : "최저임금 이상이오");
      var body = r.probation
        ? "수습 3개월 이내(1년 이상 계약·단순노무직 제외)라 최저임금 90%인 " + hourlyWon(r.min.hourly) + "와 대조했소. 정식 최저임금 " + r.minWage.hourly.toLocaleString("ko-KR") + "원과는 " + hourlyWon(over) + " 차이요."
        : label + "보다 " + hourlyWon(over) + (overPct > 0 ? "(" + pct(overPct * 100) + ")" : "") + " 높소.";
      return '<div class="mw-check ok"><strong>✓ ' + head + "</strong><span>" + body + "</span></div>";
    }
    var headBad = r.probation ? "수습 감액 기준에도 미달" : "최저임금 미달";
    var bodyBad = "시간당 " + hourlyWon(r.hourlyGap) + " 부족 · 월 " + gapWon(r.monthlyGap) + " 부족 (" + label +
      " × 월 " + r.monthlyHours + "시간 = " + won(r.min.monthly) + " 기준)";
    return '<div class="mw-check bad"><strong>✗ ' + headBad + "</strong><span>" + bodyBad + "</span></div>";
  }

  function render(r) {
    if (!r.amount || r.amount <= 0 || r.weeklyHours <= 0) {
      var noAmount = (!r.amount || r.amount <= 0);
      var headMsg = noAmount ? "금액을 입력해 주세요" : "주 소정근로시간을 확인해 주세요";
      var bodyMsg = noAmount
        ? "<p>시급 한 칸만 넣으면 일급·주급·월급·연봉과 주휴수당, 최저임금 충족 여부가 바로 나옵니다.</p>"
        : "<p>1주 소정근로시간을 1시간 이상 넣어 주세요.</p>";
      paint('<div class="result-card"><div class="result-head"><h2>시급으로 본 급여</h2><span class="stamp">' + r.year + '년 기준</span></div>' +
        '<div class="empty-state"><strong>' + headMsg + "</strong>" + bodyMsg + "</div></div>");
      return;
    }

    var other = H.compute({
      year: r.otherYear, source: r.source, amount: r.amount,
      weeklyHours: r.weeklyHoursInput, attended: r.attended, probation: r.probation
    });
    var otherOk = other.minOk;

    var weekSub = r.eligible
      ? "주휴 미포함 " + won(r.weeklyBase) + " + 주휴수당 " + won(r.holidayPay)
      : "주휴수당 0원 (" + (r.attended ? "주 15시간 미만" : "이번 주 미개근") + ")";
    var monthSub = r.monthlyHours === 209
      ? "시급 × 209시간 (주 40시간 + 주휴 8시간)"
      : (r.holidayHours > 0 ? "시급 × " + r.monthlyHours + "시간 ((소정 " + r.weeklyHours + " + 주휴 " + r.holidayHours + ") × 4.345주)"
        : "시급 × " + r.monthlyHours + "시간 (주휴 없음 · " + r.weeklyHours + " × 4.345주)");
    var dailySub = "시급 × " + (Math.round(r.dailyHours * 100) / 100) + "시간 (주 " + r.weeklyHours + "시간 ÷ 5)";

    var html = '<div class="result-card">' +
      '<div class="result-head"><h2>시급으로 본 한 달</h2><span class="stamp">' + r.year + "년 최저임금 · 세전</span></div>" +
      '<p class="result-big">' + won(r.monthly) + "</p>" +
      '<p class="result-sub">월급 (주휴수당 ' + (r.eligible ? "포함" : "없음") + ") · 시급 " + hourlyWon(r.hourly) + " × " + r.monthlyHours + "시간</p>" +
      rows([
        ["시급", hourlyWon(r.hourly), SRC_LABEL[r.source] + " 기준 금액", "", r.source === "hourly"],
        ["일급", won(r.dailyPay), dailySub, "", false],
        ["주급 (주휴 포함)", won(r.weeklyTotal), weekSub, "", false],
        ["월급 (주휴 포함)", won(r.monthly), monthSub, "", r.source === "monthly"],
        ["연봉", won(r.annual), "월급 × 12 · 퇴직금 별도", "", r.source === "annual"]
      ]) +
      minCheck(r) +
      (r.capped ? '<div class="mw-check warn"><strong>주 40시간 초과</strong><span>소정근로시간은 주 40시간까지요. 입력한 ' +
        r.weeklyHoursInput + "시간 중 40시간을 넘는 " + (Math.round((r.weeklyHoursInput - r.weeklyHours) * 100) / 100) +
        "시간은 연장근로(통상 시급의 1.5배 가산)라 이 셈에는 넣지 않았소.</span></div>" : "") +
      '<details class="more-detail" open><summary><span>주휴수당 계산 단계</span><span>근로기준법 제55조·시행령 제30조</span></summary>' +
      holidaySteps(r) + "</details>" +
      '<details class="more-detail"><summary><span>' + r.otherYear + "년 최저임금과 비교</span><span>고용노동부 고시</span></summary>" +
      '<p class="result-note">' + r.year + "년 최저임금은 시간급 " + r.minWage.hourly.toLocaleString("ko-KR") + "원, 월 환산 " +
      r.minWage.monthly.toLocaleString("ko-KR") + "원(209시간 기준)이오. " + r.otherYear + "년 " + other.minWage.hourly.toLocaleString("ko-KR") + "원·" +
      other.minWage.monthly.toLocaleString("ko-KR") + "원보다 시간급 " + H.INCREASE.hourlyDiff.toLocaleString("ko-KR") + "원(" +
      pct(H.INCREASE.pct * 100) + "), 월 " + H.INCREASE.monthlyDiff.toLocaleString("ko-KR") + "원 올랐소.</p>" +
      '<p class="result-note">같은 조건을 ' + r.otherYear + "년 최저임금과 대조하면 " +
      (otherOk ? "이상이오." : (other.hourly <= 0 ? "대조할 금액이 없소." : "미달이오(시간당 " + hourlyWon(other.hourlyGap) + " 부족).")) +
      (otherOk && !r.minOk && !r.probation ? " 지난해 기준으로는 통과했어도 올해 기준으로는 모자라니 인상분을 챙기시오." : "") +
      "</p></details>" +
      '<p class="result-note">2026년 12월 19일 기준, 세전 금액이오. 4대보험·소득세 공제 후 실수령액은 월급 실수령 계산기에서 이어서 볼 수 있소.</p>' +
      '<div class="result-links"><a class="btn-ghost" href="../salary/">월급 실수령액 이어서 보기</a>' +
      '<a class="btn-ghost" href="../annual-leave/">연차수당 함께 보기</a></div>' +
      "</div>";
    paint(html);
  }

  function refresh() {
    var r;
    try { r = H.compute(readInput()); }
    catch (e) { paint('<div class="result-card"><p>입력값을 확인해 주세요.</p></div>'); return; }
    render(r);
  }

  function derivedValue(r, src) {
    if (src === "hourly") return Math.round(r.hourly * 100) / 100;
    if (src === "daily") return Math.round(r.dailyPay);
    if (src === "weekly") return Math.round(r.weeklyTotal);
    if (src === "monthly") return Math.round(r.monthly);
    return Math.round(r.annual);
  }

  function setSource(src, carryValue) {
    if (H.SOURCES.indexOf(src) < 0) return;
    var prev = null;
    if (carryValue) {
      try { prev = H.compute(readInput()); } catch (e) { prev = null; }
    }
    state.source = src;
    var tabs = document.querySelectorAll(".mode-tab[data-source]");
    Array.prototype.forEach.call(tabs, function (b) {
      var on = b.getAttribute("data-source") === src;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (prev) {
      var v = derivedValue(prev, src);
      $("amount").value = plainNum(v);
    }
    var hint = $("amountHint");
    if (hint) hint.textContent = SRC_HINT[src];
    refresh();
  }

  function bind() {
    var tabs = document.querySelectorAll(".mode-tab[data-source]");
    Array.prototype.forEach.call(tabs, function (b) {
      b.addEventListener("click", function () { setSource(b.getAttribute("data-source"), true); });
    });

    ["year", "amount", "weeklyHours"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("input", refresh);
    });
    ["attended", "probation"].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener("change", refresh);
    });

    var amt = $("amount");
    if (amt) amt.addEventListener("blur", function () {
      if (amt.value.trim() !== "") {
        var v = H.num(amt.value);
        amt.value = plainNum(Math.round(v * 100) / 100);
      }
    });

    var go = $("calcBtn");
    if (go) go.addEventListener("click", function (e) {
      e.preventDefault();
      refresh();
      var side = $("results");
      if (side && window.matchMedia("(max-width: 980px)").matches) side.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    var reset = $("resetBtn");
    if (reset) reset.addEventListener("click", function () {
      $("year").value = "2027";
      $("weeklyHours").value = "40";
      $("attended").checked = true;
      $("probation").checked = false;
      state.source = "hourly";
      Array.prototype.forEach.call(document.querySelectorAll(".mode-tab[data-source]"), function (b) {
        var on = b.getAttribute("data-source") === "hourly";
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-selected", on ? "true" : "false");
      });
      $("amount").value = "10,700";
      var hint = $("amountHint");
      if (hint) hint.textContent = SRC_HINT.hourly;
      refresh();
    });

    refresh();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
