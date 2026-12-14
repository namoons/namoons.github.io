/*!
 * 퇴직금 계산 엔진 (근로자퇴직급여 보장법 · 소득세법)
 * 기준: 2026년 12월 14일 확인 — 법령·국세청 안내
 * 의존성 없음. 브라우저(window.SevCalc)와 검산 스크립트에서 함께 씁니다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SevCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAY = 86400000;

  var C = {
    MIN_WAGE: { 2026: 10320, 2027: 10700 },
    MONTHLY_HOURS: 209,          /* 주 40시간 + 주휴 8시간 기준 (48 × 365 ÷ 7 ÷ 12 ≒ 209) */
    WEEKLY_HOLIDAY_RATIO: 1 / 5, /* 주휴수당: 주 소정근로시간의 1/5 */
    MIN_YEAR_DAYS: 365,          /* 퇴직금 발생: 계속근로 1년 */
    MIN_WEEKLY_HOURS: 15,        /* 퇴직금 발생: 4주 평균 1주 소정근로 15시간 */
    PAY_RATIO: 30 / 365,         /* 1일 평균임금 × 30일 × 재직일수 ÷ 365 */
    BONUS_MONTHS: 3 / 12,        /* 정기상여·기지급 연차수당은 연간액의 3/12 */
    /* 근속연수공제 — 소득세법 제48조 제1항 제1호 (2023.1.1. 이후 퇴직) */
    TENURE_DEDUCTION: [
      { upto: Number.POSITIVE_INFINITY, type: "band", limit: 5,  base: 0,        unit: 1000000 },
      { upto: Number.POSITIVE_INFINITY, type: "band", limit: 10, base: 5000000,  unit: 2000000 },
      { upto: Number.POSITIVE_INFINITY, type: "band", limit: 20, base: 15000000, unit: 2500000 },
      { upto: Number.POSITIVE_INFINITY, type: "band", limit: Infinity, base: 40000000, unit: 3000000 }
    ],
    /* 환산급여공제 — 소득세법 제48조 제1항 제2호 */
    CONV_DEDUCTION: [
      { upto: 8000000,   rate: 0,    base: 0 },
      { upto: 70000000,  rate: 0.60, base: 8000000 },
      { upto: 100000000, rate: 0.55, base: 45200000 },
      { upto: 300000000, rate: 0.45, base: 61700000 },
      { upto: Infinity,  rate: 0.35, base: 151700000 }
    ],
    /* 기본세율 — 소득세법 제55조 제1항 (누진공제) */
    RATE: [
      { upto: 14000000,  rate: 0.06, cum: 0 },
      { upto: 50000000,  rate: 0.15, cum: 1260000 },
      { upto: 88000000,  rate: 0.24, cum: 5760000 },
      { upto: 150000000, rate: 0.35, cum: 15440000 },
      { upto: 300000000, rate: 0.38, cum: 19940000 },
      { upto: 500000000, rate: 0.40, cum: 25940000 },
      { upto: 1000000000, rate: 0.42, cum: 35940000 },
      { upto: Infinity,  rate: 0.45, cum: 65940000 }
    ],
    LOCAL_RATE: 0.10 /* 지방소득세 = 소득세 × 10% (지방세법 제103조의13) */
  };

  /* ---------------- 날짜 ---------------- */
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

  /* 퇴직일(근로관계 종료일) = 마지막 근무일 + 1일 */
  function terminateDate(lastWorkDate) { return addDays(toDate(lastWorkDate), 1); }

  /* 평균임금 산정 기간: 퇴직일 전 3개월 (퇴직일 3개월 전 ~ 마지막 근무일) */
  function wageWindow(lastWorkDate) {
    var term = terminateDate(lastWorkDate);
    var start = addMonths(term, -3);
    return { start: start, end: toDate(lastWorkDate), days: dayDiff(start, term) };
  }

  /* ---------------- 근속 ---------------- */
  function tenure(hireDate, lastWorkDate) {
    var hire = toDate(hireDate), term = terminateDate(lastWorkDate);
    var days = dayDiff(hire, term);
    var months = (term.getUTCFullYear() - hire.getUTCFullYear()) * 12 + (term.getUTCMonth() - hire.getUTCMonth());
    if (term.getUTCDate() > hire.getUTCDate()) months += 1; /* 1월 미만의 일수는 1월로 */
    if (months < 0) months = 0;
    var years = Math.max(1, Math.ceil(months / 12));         /* 1년 미만의 월수는 1년으로 */
    return { days: days, months: months, years: years, term: ymd(term) };
  }

  /* 월 소정근로시간(주휴 포함) — 주 40시간은 209시간 고정 */
  function monthlyHours(weeklyHours) {
    var w = num(weeklyHours) || 40;
    if (w >= 40) return C.MONTHLY_HOURS;
    return Math.round(w * (1 + C.WEEKLY_HOLIDAY_RATIO) * 365 / 7 / 12 * 10) / 10;
  }
  /* 1일 통상임금 = 월 통상임금 ÷ 월 소정근로시간 × 1일 소정근로시간 */
  function ordinaryDaily(monthlyOrdinary, weeklyHours) {
    var w = num(weeklyHours) || 40;
    var mh = monthlyHours(w);
    var dh = w >= 40 ? 8 : w / 5;
    return Math.floor(num(monthlyOrdinary) / mh * dh);
  }

  /* ---------------- 퇴직소득세 ---------------- */
  function tenureDeduction(years) {
    var y = years;
    if (y <= 5) return 1000000 * y;
    if (y <= 10) return 5000000 + 2000000 * (y - 5);
    if (y <= 20) return 15000000 + 2500000 * (y - 10);
    return 40000000 + 3000000 * (y - 20);
  }
  function conversionDeduction(conv) {
    if (conv <= 8000000) return conv;
    for (var i = 0; i < C.CONV_DEDUCTION.length; i++) {
      if (conv <= C.CONV_DEDUCTION[i].upto) {
        var b = C.CONV_DEDUCTION[i];
        return b.base + (conv - (i === 0 ? 0 : C.CONV_DEDUCTION[i - 1].upto)) * b.rate;
      }
    }
    return conv;
  }
  function rateApply(base) {
    for (var i = 0; i < C.RATE.length; i++) {
      if (base <= C.RATE[i].upto) return Math.max(0, base * C.RATE[i].rate - C.RATE[i].cum);
    }
    return 0;
  }

  /**
   * 퇴직소득세 = ((퇴직소득금액 − 근속연수공제) ÷ 근속연수 × 12 − 환산급여공제) × 기본세율 ÷ 12 × 근속연수
   */
  function retirementTax(gross, years) {
    var y = Math.max(1, years);
    var ded = Math.min(gross, tenureDeduction(y));
    var convBase = Math.max(0, gross - ded);
    var conv = convBase * 12 / y;
    var convDed = Math.min(conv, conversionDeduction(conv));
    var taxable = Math.max(0, conv - convDed);
    var convTax = rateApply(taxable);
    var tax = Math.floor(convTax / 12 * y);
    var localTax = Math.floor(tax * C.LOCAL_RATE);
    return {
      tenureDeduction: ded,
      conversionBase: convBase,
      conversion: conv,
      conversionDeduction: convDed,
      taxable: taxable,
      conversionTax: convTax,
      tax: tax,
      localTax: localTax,
      total: tax + localTax
    };
  }

  /* ---------------- 퇴직금 전체 ---------------- */
  function compute(input) {
    var hireDate = input.hireDate, lastWorkDate = input.lastWorkDate;
    var weeklyHours = num(input.weeklyHours) || 40;
    var wage3m = num(input.wage3m);
    var annualBonus = input.includeBonus === false ? 0 : num(input.annualBonus);
    var priorLeavePay = input.includeLeavePay === false ? 0 : num(input.priorLeavePay);
    var monthlyOrdinary = num(input.monthlyOrdinary);

    var t = tenure(hireDate, lastWorkDate);
    var win = wageWindow(lastWorkDate);
    var bonusPart = annualBonus * C.BONUS_MONTHS;
    var leavePart = priorLeavePay * C.BONUS_MONTHS;
    var wageTotal = wage3m + bonusPart + leavePart;
    var avgDaily = win.days > 0 ? wageTotal / win.days : 0;
    var ordDaily = monthlyOrdinary > 0 ? ordinaryDaily(monthlyOrdinary, weeklyHours) : 0;
    var applyDaily = Math.max(avgDaily, ordDaily);
    var ordinaryWins = ordDaily > avgDaily;

    var yearOk = t.days >= C.MIN_YEAR_DAYS;
    var hourOk = weeklyHours >= C.MIN_WEEKLY_HOURS;
    var wageOk = wage3m > 0;
    var eligible = yearOk && hourOk;

    var gross = eligible ? Math.floor(applyDaily * 30 * t.days / 365) : 0;
    var taxInfo = gross > 0 ? retirementTax(gross, t.years) : retirementTax(0, t.years);
    var net = gross - taxInfo.total;

    return {
      eligible: eligible,
      yearOk: yearOk,
      hourOk: hourOk,
      wageOk: wageOk,
      days: t.days,
      months: t.months,
      years: t.years,
      termDate: t.term,
      window: { start: ymd(win.start), end: ymd(win.end), days: win.days },
      weeklyHours: weeklyHours,
      monthlyHours: monthlyHours(weeklyHours),
      wage3m: wage3m,
      bonusPart: Math.floor(bonusPart),
      leavePart: Math.floor(leavePart),
      wageTotal: Math.floor(wageTotal),
      avgDaily: avgDaily,
      ordinaryDaily: ordDaily,
      applyDaily: applyDaily,
      ordinaryWins: ordinaryWins,
      gross: gross,
      tax: taxInfo,
      net: net
    };
  }

  return {
    C: C,
    compute: compute,
    retirementTax: retirementTax,
    tenure: tenure,
    tenureDeduction: tenureDeduction,
    conversionDeduction: conversionDeduction,
    ordinaryDaily: ordinaryDaily,
    monthlyHours: monthlyHours,
    wageWindow: wageWindow,
    terminateDate: terminateDate,
    toDate: toDate,
    ymd: ymd,
    addDays: addDays,
    addMonths: addMonths,
    dayDiff: dayDiff,
    num: num
  };
});
