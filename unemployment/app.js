/* 실업급여 계산기 화면 제어 — calc.js(UnempCalc)만 사용합니다. */
(function () {
  "use strict";
  if (!window.UnempCalc) return;
  var U = window.UnempCalc;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString("ko-KR") + "원"; }
  function numOf(id) { var el = $(id); return el ? U.num(el.value) : 0; }

  function paint(html) { $("results").innerHTML = html; }

  function rows(list) {
    return list.map(function (r) {
      var cls = r[3] ? " " + r[3] : "";
      return '<div class="bk-row' + (r[4] ? " sum" : "") + '">' +
        '<div class="bk-label">' + r[0] + (r[2] ? '<span class="sub">' + esc(r[2]) + "</span>" : "") + "</div>" +
        '<div class="bk-value' + cls + '">' + r[1] + "</div></div>";
    }).join("");
  }

  var PERIODS = { "under12": 11, "y1_3": 24, "y3_5": 48, "y5_10": 84, "over10": 120 };

  function readInput() {
    var period = "y5_10";
    var checked = document.querySelector('input[name="insured"]:checked');
    if (checked) period = checked.value;
    var override = numOf("wage3m");
    var monthly = numOf("monthlyWage");
    return {
      lastWorkDate: $("lastWorkDate").value,
      age: $("ageOver50") && $("ageOver50").checked ? 55 : 39,
      insuredMonths: PERIODS[period] || 84,
      dailyHours: $("dailyHours") ? U.num($("dailyHours").value) || 8 : 8,
      reason: $("reason") ? $("reason").value : "involuntary",
      wage3m: override > 0 ? override : monthly * 3,
      reform: $("reform") ? $("reform").checked : false
    };
  }

  function render(r) {
    if (!r.wage3m) {
      paint('<div class="result-card"><div class="result-head"><h2>실업급여</h2><span class="stamp">2026·2027 기준</span></div>' +
        '<div class="empty-state"><strong>월급여를 입력해 주세요</strong>' +
        "<p>마지막 근무일·월급여·고용보험 가입기간 세 가지만 넣으면 바로 계산합니다.</p></div></div>");
      return;
    }

    if (!r.eligible) {
      var why = !r.daysOk
        ? "피보험 단위기간이 180일에 모자랍니다(입력 " + r.insuredDays.toLocaleString("ko-KR") + "일)."
        : "자발적 퇴사는 원칙적으로 수급자격이 제한됩니다.";
      paint('<div class="result-card"><div class="result-head"><h2>실업급여</h2><span class="stamp">수급 제한</span></div>' +
        '<p class="result-big neg">0원</p>' +
        '<p class="result-sub">' + esc(why) + "</p>" +
        '<p class="result-note">수급 요건은 최종 이직일 전 18개월 중 피보험 단위기간 180일 이상과 비자발적 이직이오. ' +
        "임금체불·최저임금 미달·통근 곤란·질병·육아 같은 정당한 사유가 있으면 자발적 퇴사도 인정될 수 있고, 최종 판정은 고용센터가 하오.</p>" +
        '<div class="result-links"><a class="btn-ghost" href="#basis">수급 요건 자세히</a></div></div>');
      return;
    }

    paint('<div class="result-card">' +
      '<div class="result-head"><h2>받을 수 있는 실업급여</h2><span class="stamp">' + r.year + "년 이직 기준</span></div>" +
      '<p class="result-big">' + won(r.total) + "</p>" +
      '<p class="result-sub">1일 ' + won(r.dayAmount) + " × " + r.payableDays + "일. " +
      (r.floorApplied ? "하한액이 적용되었습니다." : r.capApplied ? "상한액이 적용되었습니다." : "평균임금의 60%가 적용되었습니다.") + "</p>" +
      rows([
        ["1일 구직급여", won(r.dayAmount), "기초일액 " + won(Math.round(r.base)) + " 기준", "sum", false],
        ["소정급여일수", r.payableDays + "일", (r.age >= 50 ? "만 50세 이상" : "만 50세 미만") + " · 가입 " + r.insuredMonths + "개월", "", false],
        ["이직일", r.leaveDate, "마지막 근무일의 다음 날", "", false],
        ["14일 대기 후 지급", r.firstPayDate + "부터", "2024.1.1. 이후 수급자격 신청자 기준", "", false],
        ["수급기간 만료", r.expireDate, "이직일부터 12개월", "", false]
      ]) +
      '<details class="more-detail" open><summary><span>왜 이 금액인지</span><span>기초일액 ' + Math.round(r.rawBase).toLocaleString("ko-KR") + "원</span></summary>" +
      rows([
        ["3개월 임금총액", won(r.wage3m), r.window.start + " ~ " + r.window.end + "(" + r.window.days + "일)", "", false],
        ["기초일액", won(Math.round(r.rawBase)), "3개월 임금 ÷ " + r.window.days + "일", "", false],
        [r.capApplied ? "상한 적용" : "상한", r.capApplied ? won(r.capBase) : "넘지 않음", "기초일액 상한 " + won(r.capBase), r.capApplied ? "neg" : "", false],
        ["60% 금액", won(Math.round(r.day60)), "기초일액 × 60%", "", false],
        ["하한액", won(Math.round(r.floorDay)), "최저임금 " + won(r.minWage) + " × " + r.dailyHours + "시간 × 80%", "", false],
        ["1일 구직급여", won(r.dayAmount), r.floorApplied ? "하한액이 더 커서 하한 적용" : "60% 금액 적용", "sum", false]
      ]) + "</details>" +
      '<p class="result-note">조기재취업수당을 받을 수 있는 경우 미지급일수의 절반인 최대 ' + won(r.earlyAmount) +
      "을 더 받을 수 있소. 재취업한 날의 전날 기준으로 남은 소정급여일수가 1/2 이상이고 12개월 이상 계속 고용되어야 하오.</p>" +
      '<div class="result-links"><a class="btn-ghost" href="../severance/">퇴직금도 함께 보기</a></div></div>');
  }

  function refresh() {
    var r;
    try { r = U.compute(readInput()); }
    catch (e) { paint('<div class="result-card"><p>입력값을 확인해 주세요.</p></div>'); return; }
    render(r);
  }

  function bind() {
    ["lastWorkDate", "monthlyWage", "wage3m", "dailyHours", "reason", "reform", "ageOver50"]
      .forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener("input", refresh);
        if (el && (el.type === "checkbox" || el.tagName === "SELECT")) el.addEventListener("change", refresh);
      });
    var radios = document.querySelectorAll('input[name="insured"]');
    Array.prototype.forEach.call(radios, function (el) { el.addEventListener("change", refresh); });

    var mw = $("monthlyWage");
    if (mw) mw.addEventListener("blur", function () {
      if (mw.value.trim() !== "") mw.value = U.num(mw.value).toLocaleString("ko-KR");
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
      $("lastWorkDate").value = "2026-12-30";
      mw.value = "4,000,000";
      if ($("wage3m")) $("wage3m").value = "";
      if ($("dailyHours")) $("dailyHours").value = "8";
      if ($("reason")) $("reason").value = "involuntary";
      if ($("reform")) $("reform").checked = false;
      if ($("ageOver50")) $("ageOver50").checked = false;
      var r5 = document.querySelector('input[name="insured"][value="y5_10"]');
      if (r5) r5.checked = true;
      refresh();
    });

    refresh();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
