/* 퇴직금 계산기 화면 제어 — calc.js(SevCalc)만 사용합니다. */
(function () {
  "use strict";
  if (!window.SevCalc) return;
  var S = window.SevCalc;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function won(n) {
    var v = Math.round(Number(n) || 0);
    return v.toLocaleString("ko-KR") + "원";
  }
  function wonShort(n) {
    var v = Math.round(Number(n) || 0);
    if (Math.abs(v) >= 100000000) return (v / 100000000).toFixed(v % 100000000 === 0 ? 0 : 2) + "억원";
    return v.toLocaleString("ko-KR") + "원";
  }
  function numOf(id) {
    var el = $(id);
    return el ? S.num(el.value) : 0;
  }
  function comma(el) {
    el.addEventListener("blur", function () {
      var v = S.num(el.value);
      if (el.value.trim() !== "") el.value = v.toLocaleString("ko-KR");
    });
  }

  var resultEl = null;
  function paint(html) {
    resultEl = resultEl || $("results");
    resultEl.innerHTML = html;
  }

  function readInput() {
    var monthly = numOf("monthlyWage");
    var override = numOf("wage3m");
    return {
      hireDate: $("hireDate").value,
      lastWorkDate: $("lastWorkDate").value,
      wage3m: override > 0 ? override : monthly * 3,
      weeklyHours: $("weeklyHours") ? S.num($("weeklyHours").value) || 40 : 40,
      annualBonus: numOf("annualBonus"),
      priorLeavePay: numOf("priorLeavePay"),
      monthlyOrdinary: numOf("monthlyOrdinary")
    };
  }

  function rows(list) {
    return '<div class="bk-list">' + list.map(function (r) {
      var cls = r[3] ? " " + r[3] : "";
      return '<div class="bk-row' + (r[4] ? " sum" : "") + '">' +
        '<div class="bk-label">' + r[0] + (r[2] ? '<span class="sub">' + esc(r[2]) + "</span>" : "") + "</div>" +
        '<div class="bk-value' + cls + '">' + r[1] + "</div></div>";
    }).join("") + "</div>";
  }

  function render(r) {
    if (!r.wageOk) {
      paint('<div class="result-card"><div class="result-head"><h2>퇴직금</h2><span class="stamp">2026년 법령</span></div>' +
        '<div class="empty-state"><strong>월급여를 입력해 주세요</strong>' +
        "<p>입사일·마지막 근무일·세전 월급여 세 가지만 넣으면 바로 계산합니다.</p></div></div>");
      return;
    }

    if (!r.eligible) {
      var why = !r.yearOk
        ? "계속근로기간이 1년(" + r.days.toLocaleString("ko-KR") + "일)에 모자랍니다."
        : "4주 평균 1주 소정근로시간이 " + r.weeklyHours + "시간으로 15시간 미만입니다.";
      paint('<div class="result-card"><div class="result-head"><h2>퇴직금</h2><span class="stamp">지급 대상 아님</span></div>' +
        '<p class="result-big neg">0원</p>' +
        '<p class="result-sub">' + esc(why) + "</p>" +
        '<p class="result-note">법정 퇴직금은 계속근로 1년 이상이고 4주 평균 1주 소정근로 15시간 이상일 때 발생합니다. ' +
        "근로계약이나 취업규칙에서 그보다 넓게 정했다면 회사 기준을 따릅니다. " +
        "1년 미만이라도 실업급여(구직급여)는 피보험 단위기간 180일을 채우면 받을 수 있습니다.</p>" +
        '<div class="result-links"><a class="btn-ghost" href="../unemployment/">실업급여 계산하기</a></div></div>');
      return;
    }

    var taxRows = [
      ["퇴직금 (세전)", won(r.gross), "1일 " + won(Math.round(r.applyDaily)) + " × 30 × " + r.days + "/365", "", false],
      ["퇴직소득세", "-" + won(r.tax.tax), "근속 " + r.years + "년 · 환산급여 기준", "neg", false],
      ["지방소득세", "-" + won(r.tax.localTax), "퇴직소득세의 10%", "neg", false]
    ];

    paint('<div class="result-card">' +
      '<div class="result-head"><h2>세후 실수령 퇴직금</h2><span class="stamp">2026년 법령</span></div>' +
      '<p class="result-big">' + won(r.net) + "</p>" +
      '<p class="result-sub">세전 ' + won(r.gross) + "에서 세금 " + won(r.tax.total) + "을 뺀 금액입니다.</p>" +
      rows(taxRows) +
      '<details class="more-detail" open><summary><span>왜 이 금액인지</span><span>' + r.days.toLocaleString("ko-KR") + "일 · " + r.years + "년</span></summary>" +
      rows([
        ["재직일수", r.days.toLocaleString("ko-KR") + "일", "입사일 ~ 퇴직일(" + r.termDate + ")", "", false],
        ["1일 평균임금", won(Math.round(r.avgDaily)), "3개월 임금 " + won(r.wageTotal) + " ÷ " + r.window.days + "일", "", false],
        ["1일 통상임금", r.ordinaryDaily ? won(r.ordinaryDaily) : "—", r.ordinaryDaily ? "월 통상임금 ÷ " + r.monthlyHours + "시간 × 1일 소정근로" : "입력하지 않음", "", false],
        ["적용 임금", won(Math.round(r.applyDaily)), r.ordinaryWins ? "통상임금이 더 커서 통상임금 적용" : "평균임금 적용", "sum", false],
        ["근속연수공제", "-" + won(r.tax.tenureDeduction), r.years + "년 구간", "", false],
        ["환산급여", won(Math.round(r.tax.conversion)), "(퇴직금 − 근속연수공제) × 12 ÷ " + r.years, "", false],
        ["환산급여공제", "-" + won(r.tax.conversionDeduction), "구간별 공제", "", false],
        ["과세표준", won(Math.round(r.tax.taxable)), "환산급여 − 환산급여공제", "", false],
        ["퇴직소득세", won(r.tax.tax), "환산산출세액 ÷ 12 × " + r.years, "sum", false]
      ]) + "</details>" +
      '<p class="result-note">3개월 임금 기간은 ' + r.window.start + " ~ " + r.window.end + "(" + r.window.days + "일)입니다. " +
      "퇴직소득세는 근속연수로 나눠 12배 한 환산급여에 세율을 매기고 다시 근속연수만큼 되돌리는 연분연승 방식이라, 같은 금액의 월급보다 부담이 훨씬 적습니다.</p>" +
      '<div class="result-links"><a class="btn-ghost" href="../salary/">이직하면 세후 월급은?</a></div>' +
      "</div>");
  }

  function refresh() {
    var r;
    try {
      r = S.compute(readInput());
    } catch (e) {
      paint('<div class="result-card"><p>입력값을 확인해 주세요.</p></div>');
      return;
    }
    render(r);
    var stamp = $("resultHint");
    if (stamp) stamp.hidden = false;
  }

  function bind() {
    ["hireDate", "lastWorkDate", "weeklyHours", "wage3m", "annualBonus", "priorLeavePay", "monthlyOrdinary"]
      .forEach(function (id) {
        var el = $(id);
        if (el) el.addEventListener("input", refresh);
      });
    var mw = $("monthlyWage");
    if (mw) { mw.addEventListener("input", refresh); mw.addEventListener("blur", function () { comma(mw); }); }

    var go = $("calcBtn");
    if (go) go.addEventListener("click", function (e) {
      e.preventDefault();
      refresh();
      var side = $("results");
      if (side && window.matchMedia("(max-width: 980px)").matches) {
        side.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });

    var reset = $("resetBtn");
    if (reset) reset.addEventListener("click", function () {
      $("hireDate").value = "2017-01-02";
      $("lastWorkDate").value = "2026-12-31";
      mw.value = "4,000,000";
      ["wage3m", "annualBonus", "priorLeavePay", "monthlyOrdinary"].forEach(function (id) {
        if ($(id)) $(id).value = "";
      });
      if ($("weeklyHours")) $("weeklyHours").value = "40";
      refresh();
    });

    refresh();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
