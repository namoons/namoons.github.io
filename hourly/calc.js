/*!
 * 시급·주휴수당·최저임금 계산 엔진
 * 근거: 근로기준법 제55조(유급휴일), 같은 법 시행령 제30조(주휴시간), 같은 법 제18조 제3항(15시간 기준),
 *       최저임금법 제5조(수습 감액)·제6조, 같은 법 시행령 제5조(임금의 환산)
 * 기준: 2026년 최저임금 10,320원(고용노동부 고시 제2025-47호)
 *       2027년 최저임금 10,700원(고용노동부 고시 제2026-60호, 2026. 8. 5.)
 * 확인일: 2026년 12월 19일
 * 의존성 없음. 브라우저(window.HourlyCalc)와 검산 스크립트에서 함께 씁니다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.HourlyCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var C = {
    MIN_WAGE: {
      2026: { hourly: 10320, daily: 82560, monthly: 2156880, hours: 209 },
      2027: { hourly: 10700, daily: 85600, monthly: 2236300, hours: 209 }
    },
    MIN_WEEKLY_HOURS: 15,        /* 4주 평균 1주 소정근로 15시간 미만은 주휴 규정 적용 제외(근로기준법 제18조 제3항) */
    MAX_WEEKLY_HOURS: 40,        /* 소정근로시간은 주 40시간까지(법정근로시간) */
    WEEKLY_HOLIDAY_HOURS: 8,     /* 주 40시간 근로자의 주휴시간(시행령 제30조) */
    HOLIDAY_RATIO: 0.2,          /* 단시간 주휴시간 = 주 소정근로시간 ÷ 40 × 8 */
    MONTHLY_HOURS: 209,          /* (40 + 8) × 365 ÷ 7 ÷ 12 = 208.57 → 최저임금 고시처럼 209시간 */
    WEEKS_PER_MONTH: 365 / 7 / 12,
    PROBATION_RATE: 0.9,         /* 수습 시작일부터 3개월 이내 최저임금 90%(1년 이상 계약·단순노무직 제외) */
    EPS: 1e-6
  };

  var SOURCES = ["hourly", "daily", "weekly", "monthly", "annual"];

  function num(v) {
    if (typeof v === "number") return isFinite(v) && v > 0 ? v : 0;
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.]/g, ""));
    return isFinite(n) && n > 0 ? n : 0;
  }
  function round1(x) { return Math.round(x * 10) / 10; }

  /* 1주 주휴시간: 15시간 이상 + 그 주 개근일 때만 생기고, 40시간 이상은 8시간 */
  function holidayHoursFor(weeklyHours, eligible) {
    if (!eligible) return 0;
    var w = Math.min(Math.max(num(weeklyHours), 0), C.MAX_WEEKLY_HOURS);
    if (w >= C.MAX_WEEKLY_HOURS) return C.WEEKLY_HOLIDAY_HOURS;
    return w * C.HOLIDAY_RATIO;   /* = w ÷ 40 × 8 */
  }

  /* 월 소정근로시간(유급 주휴 포함): 주 40시간·주휴 8시간이면 고시와 같이 209시간 */
  function monthlyHoursFor(weeklyHours, holidayHours) {
    var w = Math.min(Math.max(num(weeklyHours), 0), C.MAX_WEEKLY_HOURS);
    var total = w + num(holidayHours);
    if (total <= 0) return 0;
    if (w >= C.MAX_WEEKLY_HOURS && holidayHours >= C.WEEKLY_HOLIDAY_HOURS) return C.MONTHLY_HOURS;
    return round1(total * C.WEEKS_PER_MONTH);
  }

  /* 2026 → 2027 최저임금 인상폭 */
  var INCREASE = {
    from: 2026,
    to: 2027,
    hourlyDiff: C.MIN_WAGE[2027].hourly - C.MIN_WAGE[2026].hourly,
    monthlyDiff: C.MIN_WAGE[2027].monthly - C.MIN_WAGE[2026].monthly,
    pct: (C.MIN_WAGE[2027].hourly - C.MIN_WAGE[2026].hourly) / C.MIN_WAGE[2026].hourly
  };

  /*
   * input: {
   *   year: 2026 | 2027 (기본 2027),
   *   source: "hourly" | "daily" | "weekly" | "monthly" | "annual" (금액을 넣은 칸, 기본 hourly),
   *   amount: 그 칸에 넣은 금액,
   *   weeklyHours: 1주 소정근로시간(기본 40, 40 초과는 40으로 보고 연장근로로 안내),
   *   attended: 그 주 소정근로일 개근 여부(기본 true),
   *   probation: 수습 3개월 이내 최저임금 90% 적용 여부(기본 false)
   * }
   * 주급(weekly) 칸은 주휴수당을 포함한 한 주 급여를 뜻합니다.
   */
  function compute(input) {
    input = input || {};
    var year = input.year === 2026 ? 2026 : 2027;
    var mw = C.MIN_WAGE[year];
    var source = SOURCES.indexOf(input.source) >= 0 ? input.source : "hourly";

    var rawWeekly = (input.weeklyHours === undefined || input.weeklyHours === null || input.weeklyHours === "")
      ? 40 : num(input.weeklyHours);
    var weeklyHours = Math.min(rawWeekly, C.MAX_WEEKLY_HOURS);
    var capped = rawWeekly > C.MAX_WEEKLY_HOURS;

    var attended = input.attended !== false;
    var probation = !!input.probation;

    var over15 = weeklyHours >= C.MIN_WEEKLY_HOURS;
    var eligible = over15 && attended;
    var holidayHours = holidayHoursFor(weeklyHours, eligible);
    var dailyHours = weeklyHours / 5;
    var monthlyHours = monthlyHoursFor(weeklyHours, holidayHours);

    var amount = num(input.amount);
    var hourly = 0;
    if (source === "hourly") hourly = amount;
    else if (source === "daily") hourly = dailyHours > 0 ? amount / dailyHours : 0;
    else if (source === "weekly") hourly = (weeklyHours + holidayHours) > 0 ? amount / (weeklyHours + holidayHours) : 0;
    else if (source === "monthly") hourly = monthlyHours > 0 ? amount / monthlyHours : 0;
    else if (source === "annual") hourly = monthlyHours > 0 ? amount / 12 / monthlyHours : 0;

    var dailyPay = hourly * dailyHours;
    var weeklyBase = hourly * weeklyHours;
    var holidayPay = hourly * holidayHours;
    var weeklyTotal = weeklyBase + holidayPay;
    var monthly = hourly * monthlyHours;
    var annual = monthly * 12;

    var minHourly = mw.hourly * (probation ? C.PROBATION_RATE : 1);
    var minOk = hourly > 0 && hourly + C.EPS >= minHourly;
    var hourlyGap = minOk ? 0 : Math.max(0, minHourly - hourly);
    var monthlyGap = minOk ? 0 : Math.max(0, minHourly * monthlyHours - monthly);

    var otherYear = year === 2027 ? 2026 : 2027;
    var other = C.MIN_WAGE[otherYear];

    return {
      year: year,
      otherYear: otherYear,
      source: source,
      amount: amount,
      weeklyHoursInput: rawWeekly,
      weeklyHours: weeklyHours,
      capped: capped,
      attended: attended,
      probation: probation,
      over15: over15,
      eligible: eligible,
      reason: eligible ? "ok" : (over15 ? "absent" : "under15"),
      dailyHours: dailyHours,
      holidayHours: holidayHours,
      monthlyHours: monthlyHours,
      hourly: hourly,
      dailyPay: dailyPay,
      weeklyBase: weeklyBase,
      holidayPay: holidayPay,
      weeklyTotal: weeklyTotal,
      monthly: monthly,
      annual: annual,
      min: {
        hourly: minHourly,
        daily: minHourly * dailyHours,
        weekly: minHourly * (weeklyHours + holidayHours),
        monthly: minHourly * monthlyHours,
        annual: minHourly * monthlyHours * 12,
        rate: probation ? C.PROBATION_RATE : 1,
        baseHourly: mw.hourly
      },
      minOk: minOk,
      minHourly: minHourly,
      hourlyGap: hourlyGap,
      monthlyGap: monthlyGap,
      minWage: { hourly: mw.hourly, daily: mw.daily, monthly: mw.monthly, hours: mw.hours },
      otherMin: { year: otherYear, hourly: other.hourly, monthly: other.monthly },
      increase: {
        hourly: INCREASE.hourlyDiff,
        monthly: INCREASE.monthlyDiff,
        pct: INCREASE.pct
      }
    };
  }

  return {
    C: C,
    SOURCES: SOURCES,
    INCREASE: INCREASE,
    num: num,
    round1: round1,
    holidayHoursFor: holidayHoursFor,
    monthlyHoursFor: monthlyHoursFor,
    compute: compute
  };
});
