/*!
 * 실업급여(구직급여) 계산 엔진 — 고용보험법 제45조·제46조·제50조, 같은 법 시행령 제68조
 * 기준: 2026년 12월 14일 확인 — 고용노동부·고용보험 안내
 * 의존성 없음. 브라우저(window.UnempCalc)와 검산 스크립트에서 함께 씁니다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.UnempCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAY = 86400000;

  var C = {
    MIN_WAGE: { 2026: 10320, 2027: 10700 },
    /* 급여기초임금일액 상한 — 고용보험법 시행령 제68조 제1항 (2026.1.1. 개정, 113,500원) */
    CAP_BASE: 113500,
    /* 2027년 상한 연동 개정안: 기초일액 = 최저시급 × 8시간 × 1.374 (2026.9.22. 입법예고) */
    REFORM_FACTOR: 1.374,
    REFORM_START_YEAR: 2027,
    /* 구직급여일액 = 기초일액 × 60% */
    BENEFIT_RATE: 0.6,
    /* 하한: 최저임금 × 1일 소정근로시간 × 80% */
    FLOOR_RATE: 0.8,
    /* 대기기간 — 2024.1.1. 이후 수급자격 인정 신청자부터 14일 */
    WAIT_DAYS: 14,
    /* 수급 요건: 최종 이직일 전 18개월 중 피보험 단위기간 180일 이상 */
    MIN_INSURED_DAYS: 180,
    /* 소정급여일수 — 고용보험법 별표 1 */
    PAYABLE_DAYS: [
      { months: 12,  under50: 120, over50: 120 },
      { months: 36,  under50: 150, over50: 180 },
      { months: 60,  under50: 180, over50: 210 },
      { months: 120, under50: 210, over50: 240 },
      { months: Infinity, under50: 240, over50: 270 }
    ],
    /* 조기재취업수당: 잔여일수 1/2 이상 남기고 12개월 이상 계속 고용 */
    EARLY_MIN_REMAIN: 0.5,
    EARLY_MIN_MONTHS: 12
  };

  function toDate(s) {
    if (s instanceof Date) return s;
    var p = String(s || "").split("-");
    return new Date(Date.UTC(+p[0], (+p[1] || 1) - 1, +p[2] || 1));
  }
  function ymd(dt) {
    var y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    return y + "-" + (m < 10 ? "0" + m : m) + "-" + (d < 10 ? "0" + d : d);
  }
  function addDays(dt, n) { return new Date(dt.getTime() + n * DAY); }
  function addMonths(dt, n) {
    var y = dt.getUTCFullYear(), m = dt.getUTCMonth() + n, day = dt.getUTCDate();
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(day, last)));
  }
  function dayDiff(a, b) { return Math.round((b.getTime() - a.getTime()) / DAY); }
  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.-]/g, ""));
    return isFinite(n) ? n : 0;
  }

  /* 이직일 = 마지막 근무일 + 1일 */
  function leaveDate(lastWorkDate) { return addDays(toDate(lastWorkDate), 1); }

  /* 기초일액 산정 기간: 이직일 전 3개월 */
  function wageWindow(lastWorkDate) {
    var term = leaveDate(lastWorkDate);
    var start = addMonths(term, -3);
    return { start: start, end: toDate(lastWorkDate), days: dayDiff(start, term) };
  }

  function payableDays(insuredMonths, age, disabled) {
    var over50 = num(age) >= 50 || !!disabled;
    var m = num(insuredMonths);
    for (var i = 0; i < C.PAYABLE_DAYS.length; i++) {
      if (m < C.PAYABLE_DAYS[i].months) return over50 ? C.PAYABLE_DAYS[i].over50 : C.PAYABLE_DAYS[i].under50;
    }
    return over50 ? 270 : 240;
  }

  function compute(input) {
    var lastWorkDate = input.lastWorkDate;
    var term = leaveDate(lastWorkDate);
    var year = term.getUTCFullYear();
    var minWage = C.MIN_WAGE[year] || C.MIN_WAGE[2027];
    var age = num(input.age);
    var insuredMonths = num(input.insuredMonths);
    var dailyHours = num(input.dailyHours) || 8;
    var reason = input.reason || "involuntary";
    var wage3m = num(input.wage3m);
    var reform = !!input.reform && year >= C.REFORM_START_YEAR;

    var win = wageWindow(lastWorkDate);
    var rawBase = win.days > 0 ? wage3m / win.days : 0;
    var capBase = reform ? Math.floor(minWage * 8 * C.REFORM_FACTOR) : C.CAP_BASE;
    var capApplied = rawBase > capBase;
    var base = Math.min(rawBase, capBase);
    var day60 = base * C.BENEFIT_RATE;
    var floorDay = minWage * dailyHours * C.FLOOR_RATE;
    var floorApplied = day60 < floorDay;
    var dayAmount = Math.floor(Math.max(day60, floorDay));

    var insuredDays = insuredMonths * 30;
    var daysOk = insuredDays >= C.MIN_INSURED_DAYS;
    var reasonOk = reason !== "voluntary";
    var eligible = daysOk && reasonOk;
    var payable = payableDays(insuredMonths, age, input.disabled);
    var total = eligible ? dayAmount * payable : 0;

    return {
      eligible: eligible,
      daysOk: daysOk,
      reasonOk: reasonOk,
      insuredDays: insuredDays,
      year: year,
      minWage: minWage,
      leaveDate: ymd(term),
      window: { start: ymd(win.start), end: ymd(win.end), days: win.days },
      wage3m: wage3m,
      rawBase: rawBase,
      capBase: capBase,
      capApplied: capApplied,
      base: base,
      day60: day60,
      floorDay: floorDay,
      floorApplied: floorApplied,
      dayAmount: dayAmount,
      dailyHours: dailyHours,
      age: age,
      insuredMonths: insuredMonths,
      payableDays: payable,
      total: total,
      waitDays: C.WAIT_DAYS,
      firstPayDate: ymd(addDays(term, C.WAIT_DAYS)),
      expireDate: ymd(addMonths(term, 12)),
      earlyAmount: eligible ? Math.floor(dayAmount * payable * C.EARLY_MIN_REMAIN) : 0,
      reform: reform
    };
  }

  return {
    C: C,
    compute: compute,
    payableDays: payableDays,
    wageWindow: wageWindow,
    leaveDate: leaveDate,
    toDate: toDate,
    ymd: ymd,
    addDays: addDays,
    addMonths: addMonths,
    dayDiff: dayDiff,
    num: num
  };
});
