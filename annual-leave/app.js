/* 연차수당 계산기 화면 제어 — calc.js(LeaveCalc)만 사용합니다. */
(function () {
  "use strict";
  if (!window.LeaveCalc) return;
  var L = window.LeaveCalc;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString("ko-KR") + "원"; }
  function numOf(id) { var el = $(id); return el ? L.num(el.value) : 0; }

  function paint(html) { $("results").innerHTML = html; }
  function rows(list) {
    return list.map(function (r) {
      var cls = r[3] ? " " + r[3] : "";
      return '<div class="bk-row' + (r[4] ? " sum" : "") + '">' +
        '<div class="bk-label">' + r[0] + (r[2] ? '<span class="sub">' + esc(r[2]) + "</span>" : "") + "</div>" +
        '<div class="bk-value' + cls + '">' + r[1] + "</div></div>";
    }).join("");
  }

  function readInput() {
    return {
      hireDate: $("hireDate").value,
      baseDate: $("baseDate").value,
      monthlyOrdinary: numOf("monthlyOrdinary"),
      weeklyHours: $("weeklyHours") ? L.num($("weeklyHours").value) || 40 : 40,
      usedDays: numOf("usedDays"),
      unusedDays: numOf("unusedDays")
    };
  }

  function render(r) {
    if (!r.monthlyOrdinary) {
      paint('<div class="result-card"><div class="result-head"><h2>연차수당</h2><span class="stamp">근로기준법 제60조</span></div>' +
        '<div class="empty-state"><strong>월 통상임금을 입력해 주세요</strong>' +
        "<p>입사일·기준일·월 통상임금 세 가지만 넣으면 발생 연차와 수당이 바로 나옵니다.</p></div></div>");
      return;
    }

    if (!r.weekOk) {
      paint('<div class="result-card"><div class="result-head"><h2>연차수당</h2><span class="stamp">적용 제외</span></div>' +
        '<p class="result-big neg">0원</p>' +
        '<p class="result-sub">4주 평균 1주 소정근로시간이 ' + r.weeklyHours + '시간으로 15시간 미만입니다.</p>' +
        '<p class="result-note">근로기준법 제60조의 연차 유급휴가는 4주 동안을 평균해 1주 소정근로시간이 15시간 이상인 근로자에게 적용됩니다. 취업규칙에서 더 넓게 정했다면 회사 기준을 따릅니다.</p></div>');
      return;
    }

    paint('<div class="result-card">' +
      '<div class="result-head"><h2>받을 연차수당</h2><span class="stamp">' + r.baseDate + " 기준</span></div>" +
      '<p class="result-big">' + won(r.pay) + "</p>" +
      '<p class="result-sub">미사용 ' + r.unused + "일 × 1일 통상임금 " + won(r.dailyOrdinary) + "입니다.</p>" +
      rows([
        ["발생 연차", r.accrued + "일", (r.years < 1 ? "1년 미만 · 1개월 개근 1일" : "근속 " + r.years + "년" + (r.bonus ? " · 가산 " + r.bonus + "일" : "")), "", false],
        ["사용 연차", r.used + "일", "입력값", "", false],
        ["미사용 연차", r.unused + "일", "발생 − 사용", "sum", false],
        ["연차수당", won(r.pay), "미사용 일수 × 1일 통상임금", "sum", false]
      ]) +
      '<details class="more-detail" open><summary><span>왜 이 금액인지</span><span>통상임금 기준</span></summary>' +
      rows([
        ["월 통상임금", won(r.monthlyOrdinary), "기본급 + 매월 고정수당", "", false],
        ["월 소정근로시간", String(r.monthlyHours) + "시간", r.weeklyHours >= 40 ? "주 40시간 + 주휴 8시간" : "주 " + r.weeklyHours + "시간 + 주휴", "", false],
        ["1일 소정근로시간", String(r.dailyHours) + "시간", "", "", false],
        ["1일 통상임금", won(r.dailyOrdinary), won(r.monthlyOrdinary) + " ÷ " + r.monthlyHours + " × " + r.dailyHours, "sum", false],
        ["근속", r.years + "년 " + (r.months % 12) + "개월", "입사일 " + r.hireDate, "", false]
      ]) + "</details>" +
      '<p class="result-note">연차는 발생일부터 1년 안에 쓰지 않으면 소멸하고, 사용자의 귀책사유로 못 썼다면 소멸하지 않소. 미사용 수당은 퇴직하면 정산받아야 하오.</p>' +
      '<div class="result-links"><a class="btn-ghost" href="../severance/">퇴직금과 함께 정산하기</a></div>' +
      "</div>");
  }

  function refresh() {
    var r;
    try { r = L.compute(readInput()); }
    catch (e) { paint('<div class="result-card"><p>입력값을 확인해 주세요.</p></div>'); return; }
    render(r);
  }

  function bind() {
    ["hireDate", "baseDate", "monthlyOrdinary", "weeklyHours", "usedDays", "unusedDays"]
      .forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener("input", refresh);
      });
    var mo = $("monthlyOrdinary");
    if (mo) mo.addEventListener("blur", function () {
      if (mo.value.trim() !== "") mo.value = L.num(mo.value).toLocaleString("ko-KR");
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
      $("hireDate").value = "2023-01-01";
      $("baseDate").value = "2026-12-31";
      mo.value = "3,000,000";
      ["usedDays", "unusedDays"].forEach(function (id) { if ($(id)) $(id).value = ""; });
      if ($("weeklyHours")) $("weeklyHours").value = "40";
      refresh();
    });

    refresh();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
