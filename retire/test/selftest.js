/* 퇴직금·퇴직소득세·실업급여·IRP·연차수당 계산 엔진 자체 검증 (브라우저에서 실행) */
(function () {
  "use strict";

  var rows = [];
  var R = RetireCalc;

  function check(name, expected, actual) {
    var pass = typeof expected === "number" && typeof actual === "number"
      ? Math.abs(expected - actual) <= 1
      : expected === actual;
    rows.push({ name: name, expected: expected, actual: actual, pass: pass, ok: pass });
  }
  function checkClose(name, expected, actual, tol) {
    var ok = Math.abs(expected - actual) <= (tol || 0.01);
    rows.push({ name: name, expected: expected, actual: actual, pass: ok, ok: ok });
  }
  function checkTrue(name, actual) { check(name, true, !!actual); }

  /* ---------------- 1. 기준값 ---------------- */
  check("2026 최저임금 시급", 10320, R.C.MIN_WAGE[2026]);
  check("2027 최저임금 시급", 10700, R.C.MIN_WAGE[2027]);
  check("구직급여 기초일액 상한", 113500, R.C.UI_CAP_BASE);
  check("2026 8시간 하한액", 66048, R.uiLowerDaily(2026, 8));
  check("2026 4시간 하한액", 33024, R.uiLowerDaily(2026, 4));
  check("2026 1시간 하한액", 8256, R.uiLowerDaily(2026, 1));
  check("2027 8시간 하한액", 68480, R.uiLowerDaily(2027, 8));
  check("2027 4시간 하한액", 34240, R.uiLowerDaily(2027, 4));
  check("2027 상한 연동안 기초일액", 117614, R.uiCapBase(2027, true));
  check("2027 상한 연동안 상한액", 70568, Math.floor(R.uiCapBase(2027, true) * 0.6));

  /* ---------------- 2. 날짜·근속 ---------------- */
  check("재직일수 2014-10-02~2017-09-15", 1080, R.serviceDays("2014-10-02", "2017-09-15"));
  check("재직일수 364일", 364, R.serviceDays("2026-01-02", "2026-12-31"));
  check("재직일수 365일", 365, R.serviceDays("2026-01-01", "2026-12-31"));
  check("근속월수 7년 3개월", 87, R.serviceMonths("2019-04-01", "2026-06-30"));
  check("근속연수 7년 3개월은 8년", 8, R.serviceYears("2019-04-01", "2026-06-30"));
  check("근속월수 1년+1일", 13, R.serviceMonths("2024-11-06", "2025-11-06"));
  check("근속연수 1년+1일은 2년", 2, R.serviceYears("2024-11-06", "2025-11-06"));
  check("근속월수 1년 정확", 12, R.serviceMonths("2024-11-06", "2025-11-05"));
  check("근속연수 1년 정확", 1, R.serviceYears("2024-11-06", "2025-11-05"));
  check("3개월 기간 시작(9/16 퇴직)", "2017-06-16", (function () {
    var s = R.severance({ hireDate: "2014-10-02", lastWorkDate: "2017-09-15", weeklyHours: 40, wage3m: 7080000, monthlyOrdinary: 2360000 });
    return s.periodStart;
  })());
  check("3개월 기간 일수", 92, (function () {
    var s = R.severance({ hireDate: "2014-10-02", lastWorkDate: "2017-09-15", weeklyHours: 40, wage3m: 7080000, monthlyOrdinary: 2360000 });
    return s.periodDays;
  })());

  /* ---------------- 3. 통상임금·월 소정근로시간 ---------------- */
  check("월 소정근로 40시간", 209, R.monthlyStdHours(40));
  check("월 소정근로 35시간", 183, R.monthlyStdHours(35));
  check("월 소정근로 20시간", 104, R.monthlyStdHours(20));
  check("월 소정근로 15시간", 78, R.monthlyStdHours(15));
  check("1일 소정근로 20시간제", 4, R.dailyHoursOf(20));
  checkClose("1일 통상임금 400만원", 153110.04784688994, R.dailyOrdinary(4000000, 40));
  checkClose("1일 통상임금 200만원 20시간제", 76923.07692307692, R.dailyOrdinary(2000000, 20));

  /* ---------------- 4. 근속연수공제 ---------------- */
  check("근속연수공제 5년", 5000000, R.serviceDeduction(5));
  check("근속연수공제 6년", 7000000, R.serviceDeduction(6));
  check("근속연수공제 10년", 15000000, R.serviceDeduction(10));
  check("근속연수공제 11년", 17500000, R.serviceDeduction(11));
  check("근속연수공제 20년", 40000000, R.serviceDeduction(20));
  check("근속연수공제 21년", 43000000, R.serviceDeduction(21));

  /* ---------------- 5. 환산급여공제·세율 ---------------- */
  check("환산급여공제 800만", 8000000, Math.floor(R.convertedDeduction(8000000)));
  check("환산급여공제 800만+1", 8000000, Math.floor(R.convertedDeduction(8000001)));
  check("환산급여공제 7,000만", 45200000, Math.floor(R.convertedDeduction(70000000)));
  check("환산급여공제 7,000만+1", 45200000, Math.floor(R.convertedDeduction(70000001)));
  check("환산급여공제 1억+1", 61700000, Math.floor(R.convertedDeduction(100000001)));
  check("환산급여공제 3억+1", 151700000, Math.floor(R.convertedDeduction(300000001)));
  check("기본세율 1,400만", 840000, R.taxOnBase(14000000));
  check("기본세율 5,000만", 6240000, R.taxOnBase(50000000));
  check("기본세율 8,800만", 15360000, R.taxOnBase(88000000));

  /* ---------------- 6. 퇴직소득세 ---------------- */
  var t1 = R.retirementTax(50000000, 10);
  check("퇴직소득세 5,000만·10년", 680000, t1.tax);
  check("지방소득세 5,000만·10년", 68000, t1.localTax);
  check("총세액 5,000만·10년", 748000, t1.total);
  check("실수령 5,000만·10년", 49252000, t1.net);
  check("환산급여 5,000만·10년", 42000000, t1.converted);
  check("과세표준 5,000만·10년", 13600000, t1.taxBase);
  check("퇴직소득세 1억·20년", 1120000, R.retirementTax(100000000, 20).tax);
  check("퇴직소득세 1.5억·20년", 3700000, R.retirementTax(150000000, 20).tax);
  check("퇴직소득세 3.6억·32년", 13390000, R.retirementTax(360000000, 32).tax);
  check("퇴직소득세 200만·1년", 8000, R.retirementTax(2000000, 1).tax);
  check("퇴직소득세 100만·1년(공제 이하)", 0, R.retirementTax(1000000, 1).tax);
  check("퇴직소득세 0원", 0, R.retirementTax(0, 10).tax);

  /* ---------------- 7. 퇴직금 경계 ---------------- */
  var s364 = R.severance({ hireDate: "2026-01-02", lastWorkDate: "2026-12-31", weeklyHours: 40, wage3m: 9000000, monthlyOrdinary: 3000000 });
  checkTrue("364일은 지급 대상 아님", !s364.eligible);
  check("364일 퇴직금", 0, s364.pay);
  checkTrue("364일 사유 yearOk false", !s364.yearOk);

  var s365 = R.severance({ hireDate: "2026-01-01", lastWorkDate: "2026-12-31", weeklyHours: 40, wage3m: 9000000, monthlyOrdinary: 3000000 });
  checkTrue("365일은 지급 대상", s365.eligible);
  check("365일 퇴직금", 3444976, s365.pay);
  check("365일 퇴직소득세", 42679, s365.tax.tax);

  var leapShort = R.severance({ hireDate: "2024-01-01", lastWorkDate: "2024-12-30", weeklyHours: 40, wage3m: 9000000, monthlyOrdinary: 3000000 });
  check("윤년 365일도 1년 미만이면 미발생", false, leapShort.yearOk);
  check("윤년 365일 퇴직금", 0, leapShort.pay);
  var leapFull = R.severance({ hireDate: "2024-01-01", lastWorkDate: "2024-12-31", weeklyHours: 40, wage3m: 9000000, monthlyOrdinary: 3000000 });
  checkTrue("윤년 366일은 1년 충족", leapFull.yearOk);
  check("윤년 366일 퇴직금", 3454414, leapFull.pay);

  var s14 = R.severance({ hireDate: "2020-01-01", lastWorkDate: "2026-12-31", weeklyHours: 14, wage3m: 9000000, monthlyOrdinary: 3000000 });
  checkTrue("주 14시간은 지급 대상 아님", !s14.eligible);
  check("주 14시간 퇴직금", 0, s14.pay);
  var s15 = R.severance({ hireDate: "2020-01-01", lastWorkDate: "2026-12-31", weeklyHours: 15, wage3m: 9000000, monthlyOrdinary: 3000000 });
  checkTrue("주 15시간은 지급 대상", s15.eligible);
  check("주 15시간 퇴직금", 24249736, s15.pay);

  var s10 = R.severance({ hireDate: "2017-01-02", lastWorkDate: "2026-12-31", weeklyHours: 40, wage3m: 12000000, annualBonus: 4000000, priorLeavePay: 1200000, monthlyOrdinary: 4000000 });
  check("10년 근속연수", 10, s10.serviceYears);
  check("10년 재직일수", 3651, s10.serviceDays);
  check("10년 3개월 일수", 92, s10.periodDays);
  checkClose("10년 평균임금", 144565.22, s10.averageDaily, 0.01);
  checkClose("10년 통상임금", 153110.05, s10.ordinaryDaily, 0.01);
  checkTrue("평균<통상 → 통상 적용", s10.ordinaryApplied);
  check("10년 퇴직금", 45945598, s10.pay);
  check("10년 퇴직소득세", 582694, s10.tax.tax);
  check("10년 지방소득세", 58269, s10.tax.localTax);
  check("10년 실수령", 45304635, s10.net);
  check("상여 3/12", 1000000, s10.bonusShare);
  check("연차수당 3/12", 300000, s10.leaveShare);

  var s10no = R.severance({ hireDate: "2017-01-02", lastWorkDate: "2026-12-31", weeklyHours: 40, wage3m: 12000000, monthlyOrdinary: 4000000 });
  checkTrue("상여 없어도 평균<통상", s10no.ordinaryApplied);
  checkClose("상여 없을 때 평균임금", 130434.78, s10no.averageDaily, 0.01);

  var s10high = R.severance({ hireDate: "2017-01-02", lastWorkDate: "2026-12-31", weeklyHours: 40, wage3m: 24000000, monthlyOrdinary: 4000000 });
  checkTrue("평균>통상이면 평균 적용", !s10high.ordinaryApplied);
  checkClose("평균>통상 적용값", 260869.57, s10high.appliedDaily, 0.01);
  check("평균>통상 퇴직금", 78282310, s10high.pay);

  var s3 = R.severance({ hireDate: "2024-01-01", lastWorkDate: "2026-12-31", weeklyHours: 40, wage3m: 9000000, monthlyOrdinary: 3000000 });
  check("3년 근속연수", 3, s3.serviceYears);
  check("3년 퇴직금", 10344366, s3.pay);
  check("3년 퇴직소득세", 128264, s3.tax.tax);

  var s20 = R.severance({ hireDate: "2007-01-01", lastWorkDate: "2026-12-31", weeklyHours: 40, wage3m: 18000000, annualBonus: 12000000, monthlyOrdinary: 6000000 });
  check("20년 근속연수", 20, s20.serviceYears);
  check("20년 퇴직금", 137893425, s20.pay);
  check("20년 퇴직소득세", 2973605, s20.tax.tax);

  var s20h = R.severance({ hireDate: "2020-01-01", lastWorkDate: "2026-12-31", weeklyHours: 20, wage3m: 6000000, monthlyOrdinary: 2000000 });
  checkClose("20시간제 통상임금", 76923.08, s20h.ordinaryDaily, 0.01);
  check("20시간제 퇴직금", 16166491, s20h.pay);

  check("주 15시간 미만 사유", false, R.severance({ hireDate: "2020-01-01", lastWorkDate: "2026-12-31", weeklyHours: 10, wage3m: 9000000, monthlyOrdinary: 3000000 }).hourOk);
  check("입사일 누락 오류", "hireDate", R.severance({ lastWorkDate: "2026-12-31" }).errors[0]);
  check("퇴사일<입사일 오류", "order", R.severance({ hireDate: "2026-12-31", lastWorkDate: "2020-01-01" }).errors[0]);

  /* ---------------- 8. 실업급여 ---------------- */
  var u26low = R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, dailyHours: 8, reason: "involuntary", wage3m: 9000000 });
  check("2026 이직 연도", 2026, u26low.year);
  check("2026 하한 적용 1일", 66048, u26low.daily);
  check("2026 하한 총액", 15851520, u26low.total);
  check("2026 240일", 240, u26low.benefitDays);
  check("2026 3개월 92일", 92, u26low.periodDays);

  var u26high = R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, dailyHours: 8, reason: "involuntary", wage3m: 12000000 });
  check("2026 상한 적용 1일", 68100, u26high.daily);
  check("2026 상한 총액", 16344000, u26high.total);
  checkTrue("2026 상한 적용", u26high.capped);

  var u26p = R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, dailyHours: 4, reason: "involuntary", wage3m: 3000000 });
  check("2026 4시간 1일", 33024, u26p.daily);
  check("2026 4시간 총액", 7925760, u26p.total);

  check("경계 평균 110,000", 66048, R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, wage3m: 10120000 }).daily);
  check("경계 평균 110,100", 66060, R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, wage3m: 10129200 }).daily);
  check("경계 평균 113,500", 68100, R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, wage3m: 10442000 }).daily);
  check("경계 평균 113,600", 68100, R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, wage3m: 10451200 }).daily);

  var u27 = R.unemployment({ lastWorkDate: "2027-02-26", age: 45, insuredMonths: 120, dailyHours: 8, reason: "involuntary", wage3m: 12000000 });
  check("2027 이직 연도", 2027, u27.year);
  check("2027 상·하한 역전 표시", true, u27.capReversed);
  check("2027 1일(현행 시행령)", 68480, u27.daily);
  check("2027 총액", 16435200, u27.total);

  var u27r = R.unemployment({ lastWorkDate: "2027-02-26", age: 45, insuredMonths: 120, dailyHours: 8, reason: "involuntary", wage3m: 12000000, reform2027: true });
  check("2027 개정안 1일", 70568, u27r.daily);
  check("2027 개정안 총액", 16936320, u27r.total);
  checkTrue("2027 개정안 역전 해소", !u27r.capReversed);
  check("2027 개정안 상한액", 70568, u27r.capDaily);

  var u27low = R.unemployment({ lastWorkDate: "2027-02-26", age: 45, insuredMonths: 120, dailyHours: 8, reason: "involuntary", wage3m: 9000000 });
  check("2027 저임금도 하한", 68480, u27low.daily);

  checkTrue("5개월은 180일 미만", !R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 5, wage3m: 9000000 }).eligible);
  checkTrue("6개월은 180일 충족", R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 6, wage3m: 9000000 }).eligible);
  check("6개월 소정급여일수", 120, R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 6, wage3m: 9000000 }).benefitDays);
  checkTrue("자발적 퇴사는 수급 불가", !R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, reason: "voluntary", wage3m: 9000000 }).eligible);
  checkTrue("정당한 사유는 수급 가능", R.unemployment({ lastWorkDate: "2026-12-30", age: 45, insuredMonths: 120, reason: "justified", wage3m: 9000000 }).eligible);

  check("소정급여일수 11개월", 120, R.benefitDays(11, 45, false));
  check("소정급여일수 12개월·49세", 150, R.benefitDays(12, 49, false));
  check("소정급여일수 12개월·50세", 180, R.benefitDays(12, 50, false));
  check("소정급여일수 35개월·49세", 150, R.benefitDays(35, 49, false));
  check("소정급여일수 36개월·49세", 180, R.benefitDays(36, 49, false));
  check("소정급여일수 36개월·50세", 210, R.benefitDays(36, 50, false));
  check("소정급여일수 59개월·50세", 210, R.benefitDays(59, 50, false));
  check("소정급여일수 60개월·50세", 240, R.benefitDays(60, 50, false));
  check("소정급여일수 119개월·50세", 240, R.benefitDays(119, 50, false));
  check("소정급여일수 120개월·50세", 270, R.benefitDays(120, 50, false));
  check("장애인은 50세 이상 칸", 210, R.benefitDays(36, 30, true));

  /* ---------------- 9. 연차수당 ---------------- */
  var l1 = R.annualLeave({ monthlyOrdinary: 4000000, weeklyHours: 40, unusedDays: 7 });
  check("연차 1일 통상임금 400만", 153110, l1.dailyOrdinary);
  check("연차수당 400만·7일", 1071770, l1.pay);
  check("연차 월 소정근로 209", 209, l1.monthlyStdHours);
  var l2 = R.annualLeave({ monthlyOrdinary: 3000000, weeklyHours: 40, unusedDays: 5 });
  check("연차 1일 통상임금 300만", 114832, l2.dailyOrdinary);
  check("연차수당 300만·5일", 574160, l2.pay);
  var l3 = R.annualLeave({ monthlyOrdinary: 2000000, weeklyHours: 20, unusedDays: 10 });
  check("연차 20시간제 1일", 76923, l3.dailyOrdinary);
  check("연차 20시간제 10일", 769230, l3.pay);
  var l4 = R.annualLeave({ monthlyOrdinary: 2500000, weeklyHours: 15, unusedDays: 3 });
  check("연차 15시간제 1일", 96153, l4.dailyOrdinary);
  check("연차 15시간제 3일", 288459, l4.pay);

  /* ---------------- 10. IRP ---------------- */
  var i1 = R.irpCompare({ severancePay: 50000000, serviceYears: 10, payoutYears: 10 });
  check("IRP 10년 적용률", 0.7, i1.applyRate);
  check("IRP 10년 세금", 476000, i1.pension.tax);
  check("IRP 10년 총세금", 523600, i1.pension.total);
  check("IRP 10년 절감", 224400, i1.saving);
  check("IRP 연 수령액", 5000000, i1.pension.annualPay);

  var i2 = R.irpCompare({ severancePay: 50000000, serviceYears: 10, payoutYears: 20 });
  check("IRP 20년 적용률", 0.65, i2.applyRate);
  check("IRP 20년 총세금", 486200, i2.pension.total);
  check("IRP 20년 절감", 261800, i2.saving);

  var i3 = R.irpCompare({ severancePay: 50000000, serviceYears: 10, payoutYears: 30 });
  check("IRP 30년 적용률", 0.6, i3.applyRate);
  check("IRP 30년 총세금", 448800, i3.pension.total);
  check("IRP 30년 절감", 299200, i3.saving);

  var i4 = R.irpCompare({ severancePay: 150000000, serviceYears: 20, payoutYears: 20 });
  check("IRP 1.5억·20년 총세금", 2645500, i4.pension.total);
  check("IRP 1.5억·20년 절감", 1424500, i4.saving);

  var i5 = R.irpCompare({ severancePay: 360000000, serviceYears: 32, payoutYears: 30 });
  check("IRP 3.6억·30년 세금", 8034000, i5.pension.tax);
  check("IRP 3.6억·30년 총세금", 8837400, i5.pension.total);
  check("IRP 3.6억·30년 절감", 5891600, i5.saving);

  var passed = 0;
  rows.forEach(function (r) { if (r.pass) passed += 1; });
  window.__TEST_RESULTS = {
    total: rows.length,
    passed: passed,
    failed: rows.length - passed,
    rows: rows
  };
})();
