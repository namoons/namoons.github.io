/*!
 * 퇴직금 · 퇴직소득세 · 실업급여 · IRP · 연차수당 계산 엔진
 * 기준: 2026년 확정 법령·고시 / 2027년 확정 최저임금(10,700원)과 현행 시행령
 * 의존성 없음. 브라우저(window.RetireCalc)와 자체 검증 페이지에서 함께 씁니다.
 *
 * 확인일 2026-12-11
 *  - 근로자퇴직급여 보장법 제4조·제8조·제9조, 근로기준법 제2조·제60조
 *  - 소득세법 제48조·제55조, 같은 법 시행령 제187조의3, 지방세법 제103조의13
 *  - 고용보험법 제40조·제45조·제46조·제50조·별표 1, 같은 법 시행령 제68조
 *  - 고용노동부고시 제2026-60호(2027년 최저임금 10,700원)
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.RetireCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * 기준값
   * ------------------------------------------------------------------ */
  var C = {
    MIN_SERVICE_DAYS: 365,          // 계속근로 1년(365일) 이상
    MIN_WEEKLY_HOURS: 15,           // 4주 평균 1주 소정근로 15시간 이상
    DAYS_PER_YEAR: 365,
    LOCAL_RATE: 0.10,               // 지방소득세 = 소득세 × 10%

    MIN_WAGE: {
      2026: 10320,
      2027: 10700
    },

    /* 구직급여 기초일액 상한: 고용보험법 시행령 제68조 (113,500원) */
    UI_CAP_BASE: 113500,
    /* 2027년 상한 연동 개정안(입법예고): 최저시급 × 8시간 × 1,374/1,000 */
    UI_2027_REFORM_PERMILLE: 1374,

    /* 퇴직소득세 근속연수공제 구간 */
    SERVICE_DEDUCTION: {
      BASE: 1000000,
      MID_BASE: 5000000,
      MID_STEP: 2000000,
      LONG_BASE: 15000000,
      LONG_STEP: 2500000,
      OVER_BASE: 40000000,
      OVER_STEP: 3000000
    },

    /* 퇴직소득세 환산급여공제 구간 */
    CONVERTED: {
      TIER1: 8000000,
      TIER2: 70000000,
      TIER3: 100000000,
      TIER4: 300000000,
      T1_BASE: 8000000,
      T2_BASE: 45200000,
      T3_BASE: 61700000,
      T4_BASE: 151700000
    },

    /* IRP 연금수령 시 퇴직소득세 적용 비율 (실제 수령연차) */
    PENSION_RATE: { FIRST: 0.70, SECOND: 0.60, THIRD: 0.50 }
  };

  var TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, progressive: 0 },
    { limit: 50000000, rate: 0.15, progressive: 1260000 },
    { limit: 88000000, rate: 0.24, progressive: 5760000 },
    { limit: 150000000, rate: 0.35, progressive: 15440000 },
    { limit: 300000000, rate: 0.38, progressive: 19940000 },
    { limit: 500000000, rate: 0.40, progressive: 25940000 },
    { limit: 1000000000, rate: 0.42, progressive: 35940000 },
    { limit: Infinity, rate: 0.45, progressive: 65940000 }
  ];

  /* ------------------------------------------------------------------ *
   * 공통 도우미
   * ------------------------------------------------------------------ */
  function num(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) return 0;
    return Math.floor(n);
  }

  function dec(v) {
    var n = Number(v);
    if (!isFinite(n) || n < 0) return 0;
    return n;
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function parseDate(v) {
    if (!v) return null;
    var m;
    if (v instanceof Date && !isNaN(v.getTime())) {
      return { y: v.getUTCFullYear(), m: v.getUTCMonth() + 1, d: v.getUTCDate() };
    }
    if (v && typeof v === "object" && v.y && v.m && v.d) {
      var oy = Number(v.y), om = Number(v.m), od = Number(v.d);
      if (om >= 1 && om <= 12 && od >= 1 && od <= daysInMonth(oy, om)) {
        return { y: oy, m: om, d: od };
      }
      return null;
    }
    var s = String(v).trim();
    m = s.match(/^(\d{4})[-.\/]?(\d{2})[-.\/]?(\d{2})$/);
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (mo < 1 || mo > 12 || d < 1) return null;
    if (d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }

  function daysInMonth(y, m) {
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }

  function toUTC(dt) {
    return Date.UTC(dt.y, dt.m - 1, dt.d);
  }

  function fmtDate(dt) {
    if (!dt) return "";
    return dt.y + "-" + pad2(dt.m) + "-" + pad2(dt.d);
  }

  function addDays(v, n) {
    var dt = parseDate(v);
    if (!dt) return null;
    var t = new Date(toUTC(dt) + n * 86400000);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }

  /* 월 단위 더하기: 대상 달에 없는 날짜(2/31 등)는 그 달의 마지막 날로 맞춥니다. */
  function addMonths(v, n) {
    var dt = parseDate(v);
    if (!dt) return null;
    var idx = (dt.y * 12 + (dt.m - 1)) + n;
    var y = Math.floor(idx / 12);
    var m = (idx % 12 + 12) % 12 + 1;
    var d = Math.min(dt.d, daysInMonth(y, m));
    return { y: y, m: m, d: d };
  }

  /* 연 단위 더하기: 2월 29일은 대상 연도의 2월 말일로 맞춥니다. */
  function addYears(v, n) {
    var dt = parseDate(v);
    if (!dt) return null;
    var y = dt.y + n;
    var d = Math.min(dt.d, daysInMonth(y, dt.m));
    return { y: y, m: dt.m, d: d };
  }

  /* 계속근로 1년 이상인지: 입사일의 다음 해 같은 날(전일까지 근무)을 기준으로 봅니다. */
  function atLeastOneYear(hireDate, retirementDate) {
    var hire = parseDate(hireDate);
    var retire = parseDate(retirementDate);
    if (!hire || !retire) return false;
    var anniversary = addYears(hire, 1);
    return toUTC(retire) >= toUTC(anniversary);
  }

  function diffDays(a, b) {
    var da = parseDate(a), db = parseDate(b);
    if (!da || !db) return 0;
    return Math.round((toUTC(db) - toUTC(da)) / 86400000);
  }

  function laterDate(a, b) {
    var da = parseDate(a), db = parseDate(b);
    if (!da) return db;
    if (!db) return da;
    return toUTC(da) >= toUTC(db) ? da : db;
  }

  /* ------------------------------------------------------------------ *
   * 근속기간
   * 재직일수 = 근로관계 종료일(마지막 근무일 다음 날) - 입사일
   * ------------------------------------------------------------------ */
  function serviceDays(hireDate, lastWorkDate) {
    var hire = parseDate(hireDate), last = parseDate(lastWorkDate);
    if (!hire || !last) return 0;
    var retirement = addDays(last, 1);
    return Math.max(0, diffDays(hire, retirement));
  }

  /* 근속월수: 1개월 미만의 일수는 1개월로 봅니다(소득세법 시행규칙 별지 제40호의2서식). */
  function serviceMonths(hireDate, lastWorkDate) {
    var hire = parseDate(hireDate), last = parseDate(lastWorkDate);
    if (!hire || !last) return 0;
    var retirement = addDays(last, 1);
    var months = (retirement.y - hire.y) * 12 + (retirement.m - hire.m);
    if (months < 0) return 0;
    if (retirement.d < hire.d) months -= 1;
    if (retirement.d !== hire.d) months += 1;
    return Math.max(0, months);
  }

  /* 근속연수: 1년 미만의 월수는 1년으로 봅니다. */
  function serviceYears(hireDate, lastWorkDate) {
    var months = serviceMonths(hireDate, lastWorkDate);
    if (months <= 0) return 0;
    return Math.ceil(months / 12);
  }

  /* ------------------------------------------------------------------ *
   * 통상임금 · 연차수당
   * 월 소정근로시간: 주 40시간이면 209시간(주휴 포함)
   * 단시간: (주 소정 + 주휴) × 365/7/12
   * ------------------------------------------------------------------ */
  function monthlyStdHours(weeklyHours) {
    var w = dec(weeklyHours);
    if (w <= 0) return 0;
    if (w >= 40) return 209;
    return Math.max(1, Math.round((w + w / 40 * 8) * 365 / 7 / 12));
  }

  function dailyHoursOf(weeklyHours) {
    var w = dec(weeklyHours);
    if (w <= 0) return 0;
    if (w >= 40) return 8;
    return Math.min(8, w / 5);
  }

  function hourlyOrdinary(monthlyOrdinary, weeklyHours) {
    var std = monthlyStdHours(weeklyHours);
    var m = dec(monthlyOrdinary);
    if (!std || !m) return 0;
    return m / std;
  }

  function dailyOrdinary(monthlyOrdinary, weeklyHours) {
    var h = hourlyOrdinary(monthlyOrdinary, weeklyHours);
    return h * dailyHoursOf(weeklyHours);
  }

  function annualLeave(raw) {
    raw = raw || {};
    var monthly = num(raw.monthlyOrdinary);
    var weekly = dec(raw.weeklyHours) || 40;
    var days = dec(raw.unusedDays);
    /* 1일 통상임금은 원 미만을 버려 표시하고, 그 값에 일수를 곱합니다. */
    var daily = Math.floor(dailyOrdinary(monthly, weekly));
    var hourly = hourlyOrdinary(monthly, weekly);
    return {
      monthlyOrdinary: monthly,
      weeklyHours: weekly,
      monthlyStdHours: monthlyStdHours(weekly),
      dailyHours: dailyHoursOf(weekly),
      dailyOrdinary: daily,
      hourlyOrdinary: hourly,
      unusedDays: days,
      pay: Math.floor(daily * days)
    };
  }

  /* ------------------------------------------------------------------ *
   * 퇴직소득세
   * ------------------------------------------------------------------ */
  function serviceDeduction(years) {
    var y = Math.max(0, dec(years));
    if (y <= 0) return 0;
    if (y <= 5) return C.SERVICE_DEDUCTION.BASE * y;
    if (y <= 10) return C.SERVICE_DEDUCTION.MID_BASE + C.SERVICE_DEDUCTION.MID_STEP * (y - 5);
    if (y <= 20) return C.SERVICE_DEDUCTION.LONG_BASE + C.SERVICE_DEDUCTION.LONG_STEP * (y - 10);
    return C.SERVICE_DEDUCTION.OVER_BASE + C.SERVICE_DEDUCTION.OVER_STEP * (y - 20);
  }

  function convertedDeduction(converted) {
    var c = Math.max(0, dec(converted));
    var K = C.CONVERTED;
    if (c <= K.TIER1) return c;
    if (c <= K.TIER2) return K.T1_BASE + (c - K.TIER1) * 0.60;
    if (c <= K.TIER3) return K.T2_BASE + (c - K.TIER2) * 0.55;
    if (c <= K.TIER4) return K.T3_BASE + (c - K.TIER3) * 0.45;
    return K.T4_BASE + (c - K.TIER4) * 0.35;
  }

  function taxOnBase(base) {
    base = Math.max(0, num(base));
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      var b = TAX_BRACKETS[i];
      if (base <= b.limit) return Math.max(0, Math.floor(base * b.rate - b.progressive));
    }
    return 0;
  }

  function retirementTax(pay, years, label) {
    var amount = Math.max(0, num(pay));
    var y = Math.max(0, Math.floor(dec(years)));
    var out = {
      pay: amount,
      years: y,
      serviceDeduction: 0,
      afterDeduction: 0,
      converted: 0,
      convertedDeduction: 0,
      taxBase: 0,
      convertedTax: 0,
      tax: 0,
      localTax: 0,
      total: 0,
      net: amount,
      effectiveRate: 0
    };
    if (!amount || !y) return out;
    out.serviceDeduction = Math.floor(serviceDeduction(y));
    out.afterDeduction = Math.max(0, amount - out.serviceDeduction);
    if (out.afterDeduction <= 0) return out;

    out.converted = Math.floor(out.afterDeduction / y * 12);
    out.convertedDeduction = Math.floor(convertedDeduction(out.converted));
    out.taxBase = Math.max(0, out.converted - out.convertedDeduction);
    out.convertedTax = taxOnBase(out.taxBase);
    out.tax = Math.floor(out.convertedTax * y / 12);
    out.localTax = Math.floor(out.tax * C.LOCAL_RATE);
    out.total = out.tax + out.localTax;
    out.net = amount - out.total;
    out.effectiveRate = amount > 0 ? out.total / amount : 0;
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 퇴직금
   * ------------------------------------------------------------------ */
  function severance(raw) {
    raw = raw || {};
    var hire = parseDate(raw.hireDate);
    var last = parseDate(raw.lastWorkDate);
    var weekly = raw.weeklyHours === "" || raw.weeklyHours === undefined ? 40 : dec(raw.weeklyHours);
    var wage3m = num(raw.wage3m);
    var bonus = num(raw.annualBonus);
    var priorLeave = num(raw.priorLeavePay);
    var monthlyOrdinary = num(raw.monthlyOrdinary);

    var errors = [];
    if (!hire) errors.push("hireDate");
    if (!last) errors.push("lastWorkDate");
    if (hire && last && toUTC(last) < toUTC(hire)) errors.push("order");

    var retirement = last ? addDays(last, 1) : null;
    var days = (hire && last) ? Math.max(0, diffDays(hire, retirement)) : 0;
    var months = (hire && last) ? serviceMonths(hire, last) : 0;
    var years = (hire && last) ? serviceYears(hire, last) : 0;

    var periodStart = null, periodEnd = last, periodDays = 0;
    if (retirement && last) {
      periodStart = laterDate(addMonths(retirement, -3), hire || retirement);
      periodDays = Math.max(0, diffDays(periodStart, last) + 1);
    }

    var bonusShare = bonus * 3 / 12;
    var leaveShare = priorLeave * 3 / 12;
    var wageTotal = wage3m + bonusShare + leaveShare;
    var averageDaily = periodDays > 0 ? wageTotal / periodDays : 0;
    var ordinaryDaily = dailyOrdinary(monthlyOrdinary, weekly);
    var appliedDaily = averageDaily > 0 ? Math.max(averageDaily, ordinaryDaily) : 0;
    var ordinaryApplied = ordinaryDaily > averageDaily && ordinaryDaily > 0;

    var yearOk = atLeastOneYear(hire, retirement);
    var hourOk = weekly >= C.MIN_WEEKLY_HOURS;
    var wageOk = appliedDaily > 0;
    var eligible = yearOk && hourOk && wageOk;
    var pay = eligible ? Math.floor(appliedDaily * 30 * days / 365) : 0;
    var tax = retirementTax(pay, years);

    return {
      hireDate: hire ? fmtDate(hire) : "",
      lastWorkDate: last ? fmtDate(last) : "",
      retirementDate: retirement ? fmtDate(retirement) : "",
      serviceDays: days,
      serviceMonths: months,
      serviceYears: years,
      weeklyHours: weekly,
      wage3m: wage3m,
      annualBonus: bonus,
      priorLeavePay: priorLeave,
      bonusShare: bonusShare,
      leaveShare: leaveShare,
      wageTotal: wageTotal,
      periodStart: periodStart ? fmtDate(periodStart) : "",
      periodEnd: periodEnd ? fmtDate(periodEnd) : "",
      periodDays: periodDays,
      averageDaily: averageDaily,
      ordinaryDaily: ordinaryDaily,
      appliedDaily: appliedDaily,
      ordinaryApplied: ordinaryApplied,
      yearOk: yearOk,
      hourOk: hourOk,
      wageOk: wageOk,
      eligible: eligible,
      pay: pay,
      tax: tax,
      net: tax.net,
      errors: errors
    };
  }

  /* ------------------------------------------------------------------ *
   * 실업급여(구직급여)
   * ------------------------------------------------------------------ */
  function benefitYear(lastWorkDate) {
    var last = parseDate(lastWorkDate);
    if (!last) return 2026;
    var retirement = addDays(last, 1);
    return retirement.y <= 2026 ? 2026 : 2027;
  }

  function uiCapBase(year, reform) {
    if (Number(year) === 2027 && reform) {
      var hourly = C.MIN_WAGE[2027];
      return Math.floor(hourly * 8 * C.UI_2027_REFORM_PERMILLE / 1000);
    }
    return C.UI_CAP_BASE;
  }

  function uiLowerDaily(year, dailyHours) {
    var y = Number(year) === 2027 ? 2027 : 2026;
    var h = Math.max(0, Math.min(8, dec(dailyHours)));
    return Math.floor(C.MIN_WAGE[y] * h * 0.80);
  }

  function benefitDays(insuredMonths, age, disabled) {
    var m = Math.max(0, dec(insuredMonths));
    var senior = dec(age) >= 50 || !!disabled;
    if (m < 12) return 120;
    if (m < 36) return senior ? 180 : 150;
    if (m < 60) return senior ? 210 : 180;
    if (m < 120) return senior ? 240 : 210;
    return senior ? 270 : 240;
  }

  function unemployment(raw) {
    raw = raw || {};
    var last = parseDate(raw.lastWorkDate);
    var year = benefitYear(raw.lastWorkDate);
    var retire = last ? addDays(last, 1) : null;
    var age = num(raw.age);
    var insuredMonths = num(raw.insuredMonths);
    var dailyHours = raw.dailyHours === "" || raw.dailyHours === undefined ? 8 : dec(raw.dailyHours);
    if (!dailyHours) dailyHours = 8;
    if (dailyHours > 8) dailyHours = 8;
    var reason = ["involuntary", "justified", "voluntary"].indexOf(raw.reason) >= 0 ? raw.reason : "involuntary";
    var disabled = !!raw.disabled;
    var reform = !!raw.reform2027;

    var wage3m = num(raw.wage3m);
    var periodStart = retire ? addMonths(retire, -3) : null;
    var periodDays = (periodStart && last) ? Math.max(0, diffDays(periodStart, last) + 1) : 0;
    var averageDaily = periodDays > 0 ? wage3m / periodDays : 0;

    var capBase = uiCapBase(year, reform);
    var capDaily = Math.floor(capBase * 0.60);
    var base = Math.min(averageDaily, capBase);
    var sixty = Math.floor(base * 0.60);
    var lower = uiLowerDaily(year, dailyHours);
    var daily = Math.max(sixty, lower);
    if (averageDaily <= 0) daily = 0;

    var capReversed = lower > capDaily;
    var capped = averageDaily > capBase;
    var lowerApplied = averageDaily > 0 && sixty < lower;
    var insuredDays = insuredMonths * 30;
    var daysOk = insuredDays >= 180;
    var reasonOk = reason !== "voluntary";
    var wageOk = wage3m > 0;
    var eligible = daysOk && reasonOk && wageOk;
    var benefitDayCount = benefitDays(insuredMonths, age, disabled);
    var total = eligible ? daily * benefitDayCount : 0;

    return {
      lastWorkDate: last ? fmtDate(last) : "",
      retirementDate: retire ? fmtDate(retire) : "",
      year: year,
      age: age,
      insuredMonths: insuredMonths,
      insuredDays: insuredDays,
      dailyHours: dailyHours,
      reason: reason,
      disabled: disabled,
      reform2027: reform,
      wage3m: wage3m,
      periodStart: periodStart ? fmtDate(periodStart) : "",
      periodEnd: last ? fmtDate(last) : "",
      periodDays: periodDays,
      averageDaily: averageDaily,
      capBase: capBase,
      capDaily: capDaily,
      sixty: sixty,
      lower: lower,
      daily: daily,
      capped: capped,
      lowerApplied: lowerApplied,
      capReversed: capReversed,
      daysOk: daysOk,
      reasonOk: reasonOk,
      wageOk: wageOk,
      eligible: eligible,
      benefitDays: benefitDayCount,
      total: total,
      monthlyEquivalent: daily * 30
    };
  }

  /* ------------------------------------------------------------------ *
   * IRP 연금수령 vs 일시금
   * ------------------------------------------------------------------ */
  function pensionApplyRate(payoutYears) {
    var years = Math.max(1, Math.floor(dec(payoutYears)));
    var sum = 0;
    for (var i = 1; i <= years; i++) {
      sum += i <= 10 ? C.PENSION_RATE.FIRST : (i <= 20 ? C.PENSION_RATE.SECOND : C.PENSION_RATE.THIRD);
    }
    return sum / years;
  }

  function irpCompare(raw) {
    raw = raw || {};
    var pay = num(raw.severancePay);
    var years = Math.max(1, num(raw.serviceYears));
    var payout = [10, 20, 30].indexOf(Number(raw.payoutYears)) >= 0 ? Number(raw.payoutYears) : 10;
    var lump = retirementTax(pay, years);
    var rate = pensionApplyRate(payout);
    var tax = Math.floor(lump.tax * rate + 1e-6);
    var localTax = Math.floor(tax * C.LOCAL_RATE + 1e-6);
    var total = tax + localTax;
    var lumpTotal = lump.tax + lump.localTax;
    return {
      severancePay: pay,
      serviceYears: years,
      payoutYears: payout,
      applyRate: rate,
      lump: lump,
      pension: {
        tax: tax,
        localTax: localTax,
        total: total,
        net: pay - total,
        annualPay: Math.floor(pay / payout),
        annualTax: Math.floor(tax / payout),
        annualLocalTax: Math.floor(localTax / payout),
        annualTotal: Math.floor(total / payout)
      },
      saving: lumpTotal - total,
      savingRate: lumpTotal > 0 ? (lumpTotal - total) / lumpTotal : 0
    };
  }

  return {
    C: C,
    TAX_BRACKETS: TAX_BRACKETS,
    parseDate: parseDate,
    addDays: addDays,
    addMonths: addMonths,
    addYears: addYears,
    atLeastOneYear: atLeastOneYear,
    diffDays: diffDays,
    serviceDays: serviceDays,
    serviceMonths: serviceMonths,
    serviceYears: serviceYears,
    monthlyStdHours: monthlyStdHours,
    dailyHoursOf: dailyHoursOf,
    dailyOrdinary: dailyOrdinary,
    hourlyOrdinary: hourlyOrdinary,
    annualLeave: annualLeave,
    serviceDeduction: serviceDeduction,
    convertedDeduction: convertedDeduction,
    taxOnBase: taxOnBase,
    retirementTax: retirementTax,
    severance: severance,
    benefitYear: benefitYear,
    uiCapBase: uiCapBase,
    uiLowerDaily: uiLowerDaily,
    benefitDays: benefitDays,
    unemployment: unemployment,
    pensionApplyRate: pensionApplyRate,
    irpCompare: irpCompare
  };
});
