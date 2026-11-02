// @ts-nocheck
import { describe, expect, test } from "bun:test";

import {
  attendanceCountsByStudent,
  attendanceDayCounts,
  attendanceRate,
  enrolledStudentCount,
  planTuitionPayment,
  studentMonthStatus,
  tuitionTotals,
} from "./education";
import { hasLessonOn, isoWeekday } from "./groups";

describe("oylik to‘lov aylanmasi", () => {
  test("paid va partial yig‘ilgan, pending qoldiq hisoblanadi", () => {
    const totals = tuitionTotals([
      { status: "paid", amount: "100000" },
      { status: "partial", amount: 40_000 },
      { status: "pending", amount: "60000" },
      { status: "pending", amount: 20_000 },
    ]);
    expect(totals).toEqual({ collected: 140_000, debt: 80_000, debtCount: 2, planned: 220_000 });
  });

  test("qaytarilgan pul na tushum, na qarz", () => {
    const totals = tuitionTotals([
      { status: "refunded", amount: 50_000 },
      { status: "pending", amount: 30_000 },
    ]);
    expect(totals.collected).toBe(0);
    expect(totals.debt).toBe(30_000);
    expect(totals.debtCount).toBe(1);
  });

  test("noma'lum holat qoldiqda qoladi — egasi to‘langan deb ko‘rmasligi kerak", () => {
    const totals = tuitionTotals([{ status: "unpaid", amount: 90_000 }]);
    expect(totals).toEqual({ collected: 0, debt: 90_000, debtCount: 1, planned: 90_000 });
  });

  test("inkor va shu kabi buzilgan summa hisobga kirmaydi", () => {
    const totals = tuitionTotals([
      { status: "paid", amount: "-5000" },
      { status: "pending", amount: "abc" },
    ]);
    expect(totals.collected).toBe(0);
    expect(totals.debt).toBe(0);
    expect(totals.debtCount).toBe(1);
  });
});

describe("guruh va davomat sanoslari", () => {
  test("ikki guruhda yurgan o‘quvchi bitta odam", () => {
    expect(
      enrolledStudentCount([
        { group_id: "g1", student_id: "s1" },
        { group_id: "g2", student_id: "s1" },
        { group_id: "g2", student_id: "s2" },
      ]),
    ).toBe(2);
  });

  test("belgilar holat bo‘yicha sanaladi, notanish holat e'tiborga olinmaydi", () => {
    const counts = attendanceDayCounts([
      { status: "present" },
      { status: "present" },
      { status: "late" },
      { status: "absent" },
      { status: "excused" },
      { status: "cancelled" },
    ]);
    expect(counts).toEqual({ present: 2, late: 1, absent: 1, excused: 1 });
  });

  test("bo‘sh kunda ham to‘rt holat chiqadi", () => {
    expect(attendanceDayCounts([])).toEqual({ present: 0, absent: 0, late: 0, excused: 0 });
  });
});

describe("bugungi dars kunlari", () => {
  const group = {
    status: "active",
    lesson_days: "1,3,5",
    starts_on: null,
    ends_on: null,
  };

  test("dars kunlari ro‘yxatidagi kun bugun hisoblanadi", () => {
    expect(hasLessonOn(group, "2026-11-02", isoWeekday(new Date("2026-11-02T12:00:00")))).toBe(true);
    expect(hasLessonOn(group, "2026-11-03", 2)).toBe(false);
  });

  test("Yakshanba — 7, Dushanba — 1 (JS `getDay()` tartibi emas)", () => {
    expect(isoWeekday(new Date("2026-11-02T12:00:00"))).toBe(1);
    expect(isoWeekday(new Date("2026-11-08T12:00:00"))).toBe(7);
  });

  test("yashirilgan va tugagan guruh dars ro‘yxatiga kirmaydi", () => {
    expect(hasLessonOn({ ...group, status: "archived" }, "2026-11-02", 1)).toBe(false);
    expect(hasLessonOn({ ...group, status: "finished" }, "2026-11-02", 1)).toBe(false);
    expect(hasLessonOn({ ...group, status: "collecting" }, "2026-11-02", 1)).toBe(true);
  });

  test("dars kunlari bo‘sh guruh hech qachon ro‘yxatda chiqmaydi", () => {
    expect(hasLessonOn({ ...group, lesson_days: "" }, "2026-11-02", 1)).toBe(false);
    expect(hasLessonOn({ ...group, lesson_days: "dushanba" }, "2026-11-02", 1)).toBe(false);
  });

  test("sana oralig‘i tekshiriladi, bo‘sh sana cheklemaydi", () => {
    expect(hasLessonOn({ ...group, starts_on: "2026-11-09" }, "2026-11-02", 1)).toBe(false);
    expect(hasLessonOn({ ...group, ends_on: "2026-10-30" }, "2026-11-02", 1)).toBe(false);
    // Cheklov kunlari o‘zida ham dars bor.
    expect(hasLessonOn({ ...group, starts_on: "2026-11-02" }, "2026-11-02", 1)).toBe(true);
    expect(hasLessonOn({ ...group, ends_on: "2026-11-02" }, "2026-11-02", 1)).toBe(true);
  });
});

describe("o‘quvchi profilining hisob-kitobi", () => {
  test("davomat fo‘izi keldi + kechikdi bo‘yicha, sababli ham qatnagan", () => {
    expect(attendanceRate({ present: 3, late: 1, absent: 2, excused: 0 })).toBe(67);
    expect(attendanceRate({ present: 4, late: 1, absent: 0, excused: 0 })).toBe(100);
  });

  test("belgisi yo‘q o‘quvchida davomat 0 — «kelgan» deb ko‘rsatish xato", () => {
    expect(attendanceRate({ present: 0, late: 0, absent: 0, excused: 0 })).toBe(0);
  });

  test("oylik qoldiq narxdan yig‘ilganni ayiradi", () => {
    const status = studentMonthStatus([{ status: "partial", amount: "70000" }], 100_000);
    expect(status).toEqual({ paid: 70_000, balance: 30_000, invoiced: true });
  });

  test("ortiqcha to‘lov qo‘shni oy qarzin yopmaydi", () => {
    const status = studentMonthStatus([{ status: "paid", amount: 150_000 }], 100_000);
    expect(status.balance).toBe(0);
    expect(status.paid).toBe(150_000);
  });

  test("oylik hisoblanmagan o‘quvchida «invoiced» false", () => {
    expect(studentMonthStatus([], 90_000)).toEqual({ paid: 0, balance: 90_000, invoiced: false });
  });
});

describe("oylik to‘lov rejasi", () => {
  const invoice = [{ id: "p1", status: "pending", amount: 100_000 }];

  test("to‘liq to‘lov hisob yozuvini paid qiladi, yangi qator yozilmaydi", () => {
    const plan = planTuitionPayment(invoice, 100_000, 100_000);
    expect(plan.error).toBeNull();
    expect(plan.settle).toBe(true);
    expect(plan.openId).toBe("p1");
    expect(plan.paidRowAmount).toBe(0);
    expect(plan.outstanding).toBe(100_000);
  });

  test("qisman to‘lov hisobni qisqartiradi va yig‘ilganni alohida yozadi", () => {
    const plan = planTuitionPayment(invoice, 100_000, 40_000);
    expect(plan.reduceTo).toBe(60_000);
    expect(plan.paidRowAmount).toBe(40_000);
    expect(plan.settle).toBe(false);
  });

  test("hisobdan ortig‘i yopib, qolganini yangi qatorga yozadi", () => {
    const plan = planTuitionPayment([{ id: "p1", status: "pending", amount: 30_000 }], 100_000, 70_000);
    expect(plan.settle).toBe(true);
    expect(plan.paidRowAmount).toBe(40_000);
  });

  test("qoldiqdan ko‘p summa rad etiladi — oldindan to‘lov boshqa oyga yoziladi", () => {
    const plan = planTuitionPayment(invoice, 100_000, 120_000);
    expect(plan.error).toBe("over");
    expect(plan.settle).toBe(false);
  });

  test("yig‘ilgan summa qoldiqdan ayiriladi", () => {
    const plan = planTuitionPayment(
      [
        { id: "c1", status: "paid", amount: 60_000 },
        { id: "p1", status: "pending", amount: 40_000 },
      ],
      100_000,
      40_000,
    );
    expect(plan.collected).toBe(60_000);
    expect(plan.outstanding).toBe(40_000);
    expect(plan.settle).toBe(true);
  });

  test("qaytarilgan to‘lov yig‘ilgan hisoblanmaydi", () => {
    const plan = planTuitionPayment(
      [
        { id: "r1", status: "refunded", amount: 50_000 },
        { id: "p1", status: "pending", amount: 100_000 },
      ],
      100_000,
      100_000,
    );
    expect(plan.collected).toBe(0);
    expect(plan.openId).toBe("p1");
  });

  test("hisob ochilmagan bo‘lsa ham to‘lov yoziladi", () => {
    const plan = planTuitionPayment([], 90_000, 90_000);
    expect(plan.error).toBeNull();
    expect(plan.paidRowAmount).toBe(90_000);
    expect(plan.openId).toBeNull();
  });

  test("narx belgilanmagan yoki summa 0 bo‘lsa amal yo‘q", () => {
    expect(planTuitionPayment([], 0, 50_000).error).toBe("no_price");
    expect(planTuitionPayment(invoice, 100_000, 0).error).toBe("no_amount");
    expect(planTuitionPayment(invoice, 100_000, -5_000).error).toBe("no_amount");
  });
});

describe("davomat hisoboti sanog‘i", () => {
  test("har o‘quvchi o‘z belgilari bo‘yicha sanaladi", () => {
    const counts = attendanceCountsByStudent([
      { student_id: "s1", status: "present" },
      { student_id: "s1", status: "absent" },
      { student_id: "s2", status: "late" },
    ]);
    expect(counts.get("s1")).toEqual({ present: 1, absent: 1, late: 0, excused: 0 });
    expect(counts.get("s2")).toEqual({ present: 0, absent: 0, late: 1, excused: 0 });
  });

  test("notanish holat hisobga kirmaydi, lekin o‘quvchi ro‘yxatda qoladi", () => {
    const counts = attendanceCountsByStudent([{ student_id: "s1", status: "suspension" }]);
    expect(counts.get("s1")).toEqual({ present: 0, absent: 0, late: 0, excused: 0 });
    expect(attendanceRate(counts.get("s1") ?? attendanceDayCounts([]))).toBe(0);
  });

  test("hisobot fo‘izi kelgan+kechikkandan hisoblanadi", () => {
    const counts = attendanceCountsByStudent([
      { student_id: "s1", status: "present" },
      { student_id: "s1", status: "present" },
      { student_id: "s1", status: "late" },
      { student_id: "s1", status: "absent" },
    ]);
    expect(attendanceRate(counts.get("s1") ?? attendanceDayCounts([]))).toBe(75);
  });
});
