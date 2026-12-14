/*!
 * 연차수당 계산 엔진 — 근로기준법 제60조, 같은 법 시행령 제6조
 * 기준: 2026년 12월 14일 확인
 * 의존성 없음. 브라우저(window.LeaveCalc)와 검산 스크립트에서 함께 씁니다.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LeaveCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var DAY = 86400000;

  var C = {
    BASE_DAYS: 15,            /* 1년간 80% 이상 출근: 15일 */
    UNDER_ONE_YEAR_MAX: 11,   /* 1년 미만: 1개월 개근 1일, 최대 11일 */
    BONUS_FROM_YEARS: 3,      /* 3년 이상: 최초 1년을 초과하는 매 2년마다 1일 가산 */
    BONUS_EVERY_YEARS: 2,
    MAX_DAYS: 25,             /* 가산 포함 총 25일 한도 */
    MONTHLY_HOURS: 209,       /* 주 40시간 + 주휴 8시간 */
    WEEKLY_HOLIDAY_RATIO: 1 / 5,
    MIN_WEEKLY_HOURS: 15,     /* 4주 평균 1주 소정근로 15시간 미만은 적용 제외 */
    PRESCRIBE_YEARS: 1        /* 발생일부터 1년 미사용 시 소멸 */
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
  function addYears(dt, n) {
    var y = dt.getUTCFullYear() + n, m = dt.getUTCMonth(), d = dt.getUTCDate();
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(d, last)));
  }
  function dayDiff(a, b) { return Math.round((b.getTime() - a.getTime()) / DAY); }
  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var n = Number(String(v == null ? "" : v).replace(/[^0-9.-]/g, ""));
    return isFinite(n) ? n : 0;
  }

  /* 입사일부터 기준일까지 채운 개월·연수 */
  function service(hireDate, baseDate) {
    var h = toDate(hireDate), b = toDate(baseDate);
    var months = (b.getUTCFullYear() - h.getUTCFullYear()) * 12 + (b.getUTCMonth() - h.getUTCMonth());
    if (b.getUTCDate() < h.getUTCDate()) months -= 1;
    if (months < 0) months = 0;
    var years = Math.floor(months / 12);
    return { days: dayDiff(h, b) + 1, months: months, years: years };
  }

  /* 발생 연차일수 */
  function accruedDays(months, years) {
    if (years < 1) return Math.min(months, C.UNDER_ONE_YEAR_MAX);
    var bonus = 0;
    if (years >= C.BONUS_FROM_YEARS) {
      bonus = Math.floor((years - 1) / C.BONUS_EVERY_YEARS);
    }
    return Math.min(C.BASE_DAYS + bonus, C.MAX_DAYS);
  }

  /* 월 소정근로시간(주휴 포함) */
  function monthlyHours(weeklyHours) {
    var w = num(weeklyHours) || 40;
    if (w >= 40) return C.MONTHLY_HOURS;
    return Math.round(w * (1 + C.WEEKLY_HOLIDAY_RATIO) * 365 / 7 / 12 * 10) / 10;
  }

  /* 1일 통상임금 = 월 통상임금 ÷ 월 소정근로시간 × 1일 소정근로시간 */
  function dailyOrdinary(monthlyOrdinary, weeklyHours) {
    var w = num(weeklyHours) || 40;
    var mh = monthlyHours(w);
    var dh = w >= 40 ? 8 : w / 5;
    return Math.floor(num(monthlyOrdinary) / mh * dh);
  }

  function compute(input) {
    var hireDate = input.hireDate;
    var baseDate = input.baseDate;
    var weeklyHours = num(input.weeklyHours) || 40;
    var monthlyOrdinary = num(input.monthlyOrdinary);
    var usedDays = num(input.usedDays);
    var svc = service(hireDate, baseDate);
    var accrued = accruedDays(svc.months, svc.years);
    var unused = input.unusedDays !== undefined && num(input.unusedDays) > 0
      ? num(input.unusedDays)
      : Math.max(0, accrued - usedDays);
    var daily = dailyOrdinary(monthlyOrdinary, weeklyHours);
    var pay = Math.floor(unused * daily);
    var base = toDate(baseDate);
    return {
      hireDate: ymd(toDate(hireDate)),
      baseDate: ymd(base),
      days: svc.days,
      months: svc.months,
      years: svc.years,
      accrued: accrued,
      used: usedDays,
      unused: unused,
      weeklyHours: weeklyHours,
      monthlyHours: monthlyHours(weeklyHours),
      dailyHours: weeklyHours >= 40 ? 8 : weeklyHours / 5,
      monthlyOrdinary: monthlyOrdinary,
      dailyOrdinary: daily,
      pay: pay,
      weekOk: weeklyHours >= C.MIN_WEEKLY_HOURS,
      expireDate: ymd(addYears(base, C.PRESCRIBE_YEARS)),
      bonus: svc.years >= C.BONUS_FROM_YEARS ? Math.floor((svc.years - 1) / C.BONUS_EVERY_YEARS) : 0
    };
  }

  return {
    C: C,
    compute: compute,
    accruedDays: accruedDays,
    service: service,
    dailyOrdinary: dailyOrdinary,
    monthlyHours: monthlyHours,
    toDate: toDate,
    ymd: ymd,
    addDays: addDays,
    addYears: addYears,
    dayDiff: dayDiff,
    num: num
  };
});
