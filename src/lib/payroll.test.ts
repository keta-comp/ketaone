// @ts-nocheck
import { describe, expect, test } from "bun:test";

import {
  PAYROLL_STATUSES,
  buildPayrollExpense,
  computeStatement,
  dateBoundsIso,
  groupLessonLoad,
  lessonHours,
  monthPeriod,
  roundMoney,
  summariseTuition,
  teacherShare,
  tuitionWindow,
} from "./payroll";

describe("roundMoney", () => {
  test("rounds to two decimals", () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1234.565)).toBe(1234.57);
    expect(roundMoney(99.994)).toBe(99.99);
  });
});

describe("computeStatement", () => {
  test("splits revenue, per-service override beats rule percent", () => {
    const totals = computeStatement({
      baseSalary: 1_000_000,
      ruleCommissionPercent: 5,
      rows: [
        { service_id: "s1", price: 100_000 },
        { service_id: "s2", price: 200_000 },
      ],
      overrides: [{ service_id: "s2", commission_percent: 10 }],
    });
    expect(totals.serviceRevenue).toBe(300_000);
    // s1: 5% of 100k = 5000, s2: 10% of 200k = 20000
    expect(totals.commissionAmount).toBe(25_000);
    expect(totals.totalComputed).toBe(1_025_000);
  });

  test("rule percent applies when no override exists", () => {
    const totals = computeStatement({
      baseSalary: 0,
      ruleCommissionPercent: 15,
      rows: [{ service_id: "s1", price: 90_000 }],
      overrides: [],
    });
    expect(totals.commissionAmount).toBe(13_500);
    expect(totals.totalComputed).toBe(13_500);
  });

  test("rows without a service still count revenue but earn rule commission", () => {
    const totals = computeStatement({
      baseSalary: 500_000,
      ruleCommissionPercent: 10,
      rows: [{ service_id: null, price: 60_000 }],
      overrides: [{ service_id: "s1", commission_percent: 20 }],
    });
    expect(totals.serviceRevenue).toBe(60_000);
    expect(totals.commissionAmount).toBe(6_000);
  });

  test("zero and negative prices are ignored", () => {
    const totals = computeStatement({
      baseSalary: 0,
      ruleCommissionPercent: 10,
      rows: [
        { service_id: "s1", price: 0 },
        { service_id: "s1", price: -5_000 },
        { service_id: "s1", price: null },
      ],
      overrides: [],
    });
    expect(totals.serviceRevenue).toBe(0);
    expect(totals.commissionAmount).toBe(0);
  });

  test("bonus, advance and deduction adjust the total", () => {
    const totals = computeStatement({
      baseSalary: 800_000,
      ruleCommissionPercent: 0,
      rows: [{ service_id: "s1", price: 100_000 }],
      overrides: [],
      bonusAmount: 100_000,
      advanceAmount: 200_000,
      deductionAmount: 50_000,
    });
    expect(totals.totalComputed).toBe(650_000);
  });

  test("total may go negative when advances exceed earnings", () => {
    const totals = computeStatement({
      baseSalary: 100_000,
      ruleCommissionPercent: 5,
      rows: [],
      overrides: [],
      advanceAmount: 150_000,
    });
    expect(totals.totalComputed).toBe(-50_000);
  });
});

describe("monthPeriod", () => {
  test("february leap year bounds", () => {
    expect(monthPeriod(2028, 2)).toEqual({ period_start: "2028-02-01", period_end: "2028-02-29" });
  });
  test("december bounds", () => {
    expect(monthPeriod(2026, 12)).toEqual({ period_start: "2026-12-01", period_end: "2026-12-31" });
  });
});

describe("dateBoundsIso", () => {
  test("produces Tashkent-day [from, next-day-start) window", () => {
    const bounds = dateBoundsIso("2026-10-01", "2026-10-31");
    expect(bounds.from).toBe("2026-10-01T00:00:00+05:00");
    expect(bounds.to).toBe("2026-11-01T00:00:00+05:00");
  });
  test("single day is exclusive at the end", () => {
    const bounds = dateBoundsIso("2026-10-27", "2026-10-27");
    expect(bounds.to).toBe("2026-10-28T00:00:00+05:00");
  });
});

describe("PAYROLL_STATUSES", () => {
  test("only draft/approved/paid exist", () => {
    expect(PAYROLL_STATUSES).toEqual(["draft", "approved", "paid"]);
  });
});

describe("buildPayrollExpense", () => {
  const base = {
    employeeName: "Malika",
    periodStart: "2026-10-01",
    periodEnd: "2026-10-31",
    paymentMethod: "cash",
    paidAt: new Date("2026-10-27T21:00:00Z"),
  };

  test("a positive payout becomes a salary expense dated in Tashkent", () => {
    const expense = buildPayrollExpense({ ...base, amount: 1234567.891 });
    expect(expense).not.toBeNull();
    expect(expense?.category).toBe("salary");
    expect(expense?.amount).toBe(1234567.89);
    expect(expense?.expense_date).toBe("2026-10-28");
    expect(expense?.note).toContain("Malika");
    expect(expense?.note).toContain("2026-10-01");
  });

  test("nothing is booked when the statement pays out zero or less", () => {
    expect(buildPayrollExpense({ ...base, amount: 0 })).toBeNull();
    expect(buildPayrollExpense({ ...base, amount: -5000 })).toBeNull();
  });
});

describe("summariseTuition", () => {
  const window = tuitionWindow("2026-10-01", "2026-10-31");
  const groups = [
    { id: "g1", name: "Matematika A", course_id: "c1" },
    { id: "g2", name: "Ingliz tili B", course_id: null },
  ];
  const payment = (overrides = {}) => ({
    group_id: "g1",
    amount: 200_000,
    status: "paid",
    paid_at: "2026-10-15T10:00:00+05:00",
    created_at: "2026-10-01T09:00:00+05:00",
    period_month: "2026-10",
    ...overrides,
  });

  test("only paid tuition inside the window becomes the commission base", () => {
    const summary = summariseTuition(
      groups,
      [
        payment(),
        payment({ status: "partial", amount: "50000.50" }),
        payment({ paid_at: "2026-09-30T23:00:00+05:00" }),
        payment({ paid_at: "2026-11-01T00:00:00+05:00" }),
        payment({ status: "refunded" }),
        payment({ group_id: "g-other" }),
      ],
      window,
    );
    expect(summary.collected).toBe(250_001);
    expect(summary.rows).toEqual([
      { service_id: "c1", price: 200_000 },
      { service_id: "c1", price: 50_001 },
    ]);
  });

  test("a payment without paid_at falls back to created_at", () => {
    const summary = summariseTuition(groups, [payment({ paid_at: null })], window);
    expect(summary.collected).toBe(200_000);
  });

  test("pending tuition is reported as planned, never as collected", () => {
    const summary = summariseTuition(
      groups,
      [
        payment({ status: "pending", paid_at: null, amount: 120_000 }),
        payment({ status: "pending", paid_at: null, period_month: "2026-09" }),
      ],
      window,
    );
    expect(summary.planned).toBe(120_000);
    expect(summary.collected).toBe(0);
    expect(summary.rows).toEqual([]);
  });

  test("every taught group is listed even without payments", () => {
    const summary = summariseTuition(groups, [payment()], window);
    expect(summary.groups).toEqual([
      {
        id: "g1",
        name: "Matematika A",
        collected: 200_000,
        planned: 0,
        lessons: 0,
        hours: 0,
        students: 0,
        basis: "planned",
      },
      { id: "g2", name: "Ingliz tili B", collected: 0, planned: 0, lessons: 0, hours: 0, students: 0, basis: "planned" },
    ]);
  });

  test("tuition rows follow the group's course percent, then the rule percent", () => {
    const summary = summariseTuition(
      groups,
      [payment(), payment({ group_id: "g2", amount: 100_000 })],
      window,
    );
    const totals = computeStatement({
      baseSalary: 0,
      ruleCommissionPercent: 10,
      rows: summary.rows,
      overrides: [{ service_id: "c1", commission_percent: 25 }],
    });
    // g1 → kurs c1: 25% of 200k, g2 → kursi yo'q: qoida 10% of 100k
    expect(totals.commissionAmount).toBe(60_000);
    expect(totals.serviceRevenue).toBe(300_000);
  });
});

describe("dars soati va o'quvchilar soni bo'yicha haq", () => {
  test("nol stavka hisobni avvalgidek qoldiradi", () => {
    const totals = computeStatement({
      baseSalary: 800_000,
      ruleCommissionPercent: 10,
      rows: [{ service_id: "c1", price: 100_000 }],
      overrides: [],
    });
    expect(totals.lessonAmount).toBe(0);
    expect(totals.studentAmount).toBe(0);
    expect(totals.commissionAmount).toBe(10_000);
    expect(totals.totalComputed).toBe(810_000);
  });

  test("soat va o'quvchi haqi komissiyaga qo'shib hisoblanadi, alohida yig'iladi", () => {
    const totals = computeStatement({
      baseSalary: 500_000,
      ruleCommissionPercent: 20,
      rows: [{ service_id: "c1", price: 100_000 }],
      overrides: [],
      hourlyRate: 25_000,
      lessonHours: 12.5,
      perStudentRate: 15_000,
      studentCount: 9,
      bonusAmount: 50_000,
      advanceAmount: 100_000,
      deductionAmount: 20_000,
    });
    expect(totals.commissionAmount).toBe(20_000);
    expect(totals.lessonAmount).toBe(312_500);
    expect(totals.studentAmount).toBe(135_000);
    expect(totals.totalComputed).toBe(897_500);
  });

  test("manfiy stavka va sonlar hisobga olinmaydi", () => {
    const totals = computeStatement({
      baseSalary: 0,
      ruleCommissionPercent: 0,
      rows: [],
      overrides: [],
      hourlyRate: -5_000,
      lessonHours: 10,
      perStudentRate: 10_000,
      studentCount: -3,
    });
    expect(totals.lessonAmount).toBe(0);
    expect(totals.studentAmount).toBe(0);
    expect(totals.totalComputed).toBe(0);
  });
});

describe("lessonHours", () => {
  test("dars soni kurs davomiyligidan soatga aylanadi", () => {
    expect(lessonHours(4, 90)).toBe(6);
    expect(lessonHours(3, 45)).toBe(2.25);
    expect(lessonHours(1, 50)).toBe(0.83);
  });

  test("davomiyligi belgilanmagan guruh soat bermaydi", () => {
    expect(lessonHours(8, 0)).toBe(0);
    expect(lessonHours(-2, 60)).toBe(0);
  });
});

describe("groupLessonLoad", () => {
  const base = { group_id: "g1", heldDays: 0, scheduledDays: 0, durationMinutes: 60, students: 0 };

  test("davomat belgilangan kunlar dars o'tganini isbotlaydi", () => {
    expect(groupLessonLoad({ ...base, heldDays: 10, students: 8 })).toEqual({
      lessons: 10,
      hours: 10,
      students: 8,
      basis: "held",
    });
  });

  test("birorta belgi bo'lmasa jadval kunlari ishlatiladi", () => {
    const load = groupLessonLoad({ ...base, scheduledDays: 12, durationMinutes: 90 });
    expect(load.lessons).toBe(12);
    expect(load.hours).toBe(18);
    expect(load.basis).toBe("planned");
  });

  test("har ikki manba bo'sh — nolinan yuklama", () => {
    expect(groupLessonLoad(base).hours).toBe(0);
  });
});

describe("summariseTuition + dars yuklamasi", () => {
  const window = tuitionWindow("2026-10-01", "2026-10-31");
  const groups = [
    { id: "g1", name: "Matematika A", course_id: "c1" },
    { id: "g2", name: "Ingliz tili B", course_id: "c2" },
  ];

  test("soat, dars va o'quvchilar guruhlar bo'yicha yig'iladi", () => {
    const summary = summariseTuition(
      groups,
      [{ group_id: "g1", amount: 200_000, status: "paid", paid_at: "2026-10-15T10:00:00+05:00", created_at: null, period_month: "2026-10" }],
      window,
      [
        { group_id: "g1", heldDays: 8, scheduledDays: 12, durationMinutes: 90, students: 10 },
        { group_id: "g2", heldDays: 0, scheduledDays: 4, durationMinutes: 60, students: 5 },
      ],
    );
    expect(summary.lessons).toBe(12);
    expect(summary.hours).toBe(16);
    expect(summary.students).toBe(15);
    expect(summary.groups[0]).toMatchObject({ lessons: 8, basis: "held" });
    expect(summary.groups[1]).toMatchObject({ lessons: 4, basis: "planned" });
  });

  test("dars yuklamasi berilmasa pul hisobi o'zgarmaydi", () => {
    const summary = summariseTuition(groups, [], window);
    expect(summary.hours).toBe(0);
    expect(summary.students).toBe(0);
  });
});

describe("teacherShare — ustozga va sof daromad", () => {
  test("yig'ilgan oylikning foizi ustozga, qolgani sof daromad", () => {
    expect(teacherShare(1_000_000, 30)).toEqual({
      percent: 30,
      teacherAmount: 300_000,
      netAmount: 700_000,
    });
  });

  test("0% — hammasi biznesda, 100% — hammasi ustozda", () => {
    expect(teacherShare(500_000, 0)).toEqual({ percent: 0, teacherAmount: 0, netAmount: 500_000 });
    expect(teacherShare(500_000, 100)).toEqual({ percent: 100, teacherAmount: 500_000, netAmount: 0 });
  });

  test("foiz 0–100 oralig'iga qisiladi", () => {
    expect(teacherShare(100_000, 150).teacherAmount).toBe(100_000);
    expect(teacherShare(100_000, -20).teacherAmount).toBe(0);
    expect(teacherShare(100_000, -20).netAmount).toBe(100_000);
  });

  test("foiz yo'q yoki buzilgan — haq chiqmaydi, daromad kamaymaydi", () => {
    for (const percent of [null, undefined, Number.NaN, "abc"]) {
      expect(teacherShare(400_000, percent)).toEqual({
        percent: 0,
        teacherAmount: 0,
        netAmount: 400_000,
      });
    }
  });

  test("manfiy yoki noma'lum summa nolinan hisoblanadi", () => {
    expect(teacherShare(-5_000, 30).teacherAmount).toBe(0);
    expect(teacherShare(Number.NaN, 30).netAmount).toBe(0);
  });

  test("PostgREST matn bo'lib qaytargan sonlar ham hisoblanadi", () => {
    expect(teacherShare("1000000", "30")).toEqual({
      percent: 30,
      teacherAmount: 300_000,
      netAmount: 700_000,
    });
  });

  test("yaxlitlashda pul yo'qolmaydi: ustoz + sof = yig'ilgan", () => {
    const share = teacherShare(333_333, 33.33);
    expect(share.teacherAmount).toBe(111_099.89);
    expect(share.netAmount).toBe(222_233.11);
    expect(share.teacherAmount + share.netAmount).toBe(333_333);
  });
});

describe("guruh oyligi hisob-kitob varaqasi bilan bir xil chiqadi", () => {
  const window = tuitionWindow("2026-11-01", "2026-11-30");
  const groups = [{ id: "g1", name: "Ingliz tili A1", course_id: "c1" }];
  const paid = (amount, paidAt = "2026-11-08T10:00:00+05:00", status = "paid") => ({
    group_id: "g1",
    amount,
    status,
    paid_at: paidAt,
    created_at: null,
    period_month: "2026-11",
  });

  test("komissiya summasi teacherShare bilan teng", () => {
    const summary = summariseTuition(groups, [paid(350_000), paid(350_000, "2026-11-09T10:00:00+05:00", "partial")], window);
    const statement = computeStatement({
      rows: summary.rows,
      overrides: [],
      ruleCommissionPercent: 40,
    });
    const share = teacherShare(summary.collected, 40);
    expect(summary.collected).toBe(700_000);
    expect(statement.commissionAmount).toBe(share.teacherAmount);
    expect(share.teacherAmount).toBe(280_000);
    expect(share.netAmount).toBe(420_000);
  });

  test("xizmat bo'yicha foiz qoida foizidan ustun — ikki joyda ham", () => {
    const summary = summariseTuition(groups, [paid(1_000_000)], window);
    const overrides = [{ service_id: "c1", commission_percent: 25 }];
    const statement = computeStatement({ rows: summary.rows, overrides, ruleCommissionPercent: 40 });
    const share = teacherShare(summary.collected, 25);
    expect(statement.commissionAmount).toBe(250_000);
    expect(share.teacherAmount).toBe(statement.commissionAmount);
  });

  test("qarzdor (pending) oylik ustoz haqini oshirmaydi", () => {
    const summary = summariseTuition(groups, [paid(350_000), paid(350_000, null, "pending")], window);
    expect(summary.collected).toBe(350_000);
    expect(summary.planned).toBe(350_000);
    expect(teacherShare(summary.collected, 40).teacherAmount).toBe(140_000);
  });

  test("oydan tashqari to'lov shu oyning haqiga kirmaydi", () => {
    const summary = summariseTuition(
      groups,
      [paid(350_000), paid(900_000, "2026-12-01T00:00:00+05:00"), paid(900_000, "2026-10-31T23:59:59+05:00")],
      window,
    );
    expect(summary.collected).toBe(350_000);
    expect(teacherShare(summary.collected, 40).netAmount).toBe(210_000);
  });
});
