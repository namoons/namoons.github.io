/* 퇴직 정산 모음(허브) — IRP 연금수령 vs 일시금 비교만 담당합니다. */
(function () {
  "use strict";
  if (!window.RetireCalc) return;
  var R = window.RetireCalc;

  function $(id) { return document.getElementById(id); }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString("ko-KR") + "원"; }
  function numOf(id) { var el = $(id); return el ? R.num ? R.num(el.value) : Number(String(el.value).replace(/[^0-9]/g, "")) : 0; }

  function rows(list) {
    return list.map(function (r) {
      return '<div class="bk-row' + (r[3] ? " sum" : "") + '">' +
        '<div class="bk-label">' + r[0] + (r[2] ? '<span class="sub">' + r[2] + "</span>" : "") + "</div>" +
        '<div class="bk-value">' + r[1] + "</div></div>";
    }).join("");
  }

  function render() {
    var pay = numOf("irpPay");
    var years = numOf("irpYears") || 1;
    var payout = Number($("irpPayout").value) || 10;
    var out = $("results");

    if (!pay) {
      out.innerHTML = '<div class="result-card">' +
        '<div class="result-head"><h2>IRP 연금 vs 일시금</h2><span class="stamp">2026년 세법</span></div>' +
        '<div class="empty-state"><strong>퇴직금을 입력해 주세요</strong>' +
        "<p>퇴직금과 근속연수를 넣으면 일시금과 IRP 연금수령의 세금 차이를 비교합니다.</p></div></div>";
      return;
    }

    var i = R.irpCompare({ severancePay: pay, serviceYears: years, payoutYears: payout });
    out.innerHTML = '<div class="result-card">' +
      '<div class="result-head"><h2>IRP 연금으로 받으면</h2><span class="stamp">' + payout + "년 수령</span></div>" +
      '<p class="result-big">' + won(Math.max(0, i.saving)) + "</p>" +
      '<p class="result-sub">일시금 대비 세금이 이만큼 줄어듭니다. 퇴직금 ' + won(pay) + " · 근속 " + years + "년 기준이오.</p>" +
      rows([
        ["일시금 세금", won(i.lump.tax + i.lump.localTax), "퇴직소득세 + 지방소득세", "", false],
        ["IRP 연금 세금", won(i.pension.total), "실제 수령연차에 따라 " + Math.round(i.applyRate * 100) + "% 적용", "", false],
        ["절감액", won(Math.max(0, i.saving)), "일시금 − 연금", "sum"],
        ["연 수령액", won(i.pension.annualPay), payout + "년 균등 수령 가정", "", false]
      ]) +
      '<p class="result-note">IRP 연금수령은 만 55세 이후 연금수령 개시 신청과 가입 5년 경과, 연금수령한도 이내 인출 요건을 갖춰야 하오. 퇴직금은 받은 날부터 60일 이내에 IRP에 입금해야 과세이연되오. 운용수익은 연금소득으로 따로 과세되고 연 1,500만원 합산 판정에도 들어가오.</p>' +
      '<div class="result-links"><a class="btn-ghost" href="../severance/">퇴직금 세후 실수령 계산</a></div>' +
      "</div>";
  }

  function bind() {
    ["irpPay", "irpYears", "irpPayout"].forEach(function (id) {
      var el = $(id);
      if (el) { el.addEventListener("input", render); el.addEventListener("change", render); }
    });
    var pay = $("irpPay");
    if (pay) pay.addEventListener("blur", function () {
      var v = Number(String(pay.value).replace(/[^0-9]/g, ""));
      if (pay.value.trim() !== "") pay.value = v.toLocaleString("ko-KR");
    });
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind);
  else bind();
})();
