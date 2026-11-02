// @ts-nocheck
import { describe, expect, test } from "bun:test";

import {
  monthsInWindow,
  summariseEducationReport,
  type ReportGroupRow,
  type ReportMarkRow,
  type ReportTuitionRow,
} from "./education-report";

const GROUP: ReportGroupRow = {
  id: "g1",
  name: "Matematika 7-sinf",
  status: "active",
  course_id: "c1",
  teacher_id: "t1",
  capacity: 12,
};

function tuition(row: Partial<ReportTuitionRow> = {}): ReportTuitionRow {
  return {
    group_id: "g1",
    customer_id: "s1",
    amount: 200_000,
    status: "paid",
    paid_at: "2026-11-05T10:00:00+05:00",
    created_at: "2026-11-05T10:00:00+05:00",
    period_month: "2026-11",
    ...row,
  };
}

function mark(row: Partial<ReportMarkRow> = {}): ReportMarkRow {
  return { student_id: "s1", group_name: GROUP.name, lesson_date: "2026-11-05", status: "present", ...row };
}

function report(tuitionRows: ReportTuitionRow[], marks: ReportMarkRow[] = []) {
  return summariseEducationReport({
    from: "2026-11-01T00:00:00+05:00",
    to: "2026-12-01T00:00:00+05:00",
    groups: [GROUP],
    members: [
      { group_id: "g1", student_id: "s1" },
      { group_id: "g1", student_id: "s2" },
    ],
    tuition: tuitionRows,
    marks,
    names: new Map([
      ["c1", "Matematika"],
      ["t1", "Aziza opa"],
      ["s1", "Vali Valiyev"],
      ["s2", "Ali Aliev"],
    ]),
    newStudents: 3,
  });
}

describe("O'quv hisoboti — pul", () => {
  test("oylik to'langan sanasi bo'yicha davrga tushadi", () => {
    const data = report([tuition({ amount: 250_000 })]);
    expect(data.kpis.collected).toBe(250_000);
    expect(data.byGroup[0]?.collected).toBe(250_000);
    expect(data.byDay).toEqual([{ date: "2026-11-05", collected: 250_000 }]);
  });

  test("oldingi oyning qarzi bu oyda to'lansa qarzdorlik kamayadi", () => {
    const data = report([
      tuition({ amount: 200_000, period_month: "2026-10", paid_at: "2026-11-08T09:00:00+05:00" }),
    ]);
    expect(data.kpis.collected).toBe(200_000);
    expect(data.kpis.debt).toBe(0);
  });

  test("davrdan tashqaridagi to'lov hisobga kirmaydi", () => {
    const data = report([tuition({ paid_at: "2026-12-05T09:00:00+05:00" })]);
    expect(data.kpis.collected).toBe(0);
    expect(data.byDay).toEqual([]);
  });

  test("qoldiq oy nomeri bo'yicha sanaladi va qarzdorlar ro'yxati chiqadi", () => {
    const data = report([
      tuition({ status: "pending", amount: 300_000, paid_at: null, customer_id: "s1" }),
      tuition({ status: "pending", amount: 150_000, paid_at: null, customer_id: "s2" }),
      tuition({ status: "pending", amount: 900_000, paid_at: null, period_month: "2026-09", customer_id: "s1" }),
    ]);
    expect(data.kpis.debt).toBe(450_000);
    expect(data.kpis.debtors).toBe(2);
    expect(data.debtors).toEqual([
      { id: "s1", name: "Vali Valiyev", amount: 300_000, rows: 1 },
      { id: "s2", name: "Ali Aliev", amount: 150_000, rows: 1 },
    ]);
  });

  test("qaytarilgan pul na yig'ilgan, na qarz", () => {
    const data = report([tuition({ status: "refunded", amount: 500_000 })]);
    expect(data.kpis.collected).toBe(0);
    expect(data.kpis.debt).toBe(0);
  });

  test("guruhga bog'lanmagan qator tashlab yuboriladi", () => {
    const data = report([tuition({ group_id: null })]);
    expect(data.kpis.collected).toBe(0);
  });
});

describe("O'quv hisoboti — davomat va guruhlar", () => {
  test("belgilar guruhnom bo'yicha bog'lanadi va foiz hisoblanadi", () => {
    const data = report(
      [],
      [
        mark({ student_id: "s1" }),
        mark({ student_id: "s2", status: "late" }),
        mark({ student_id: "s2", status: "absent", lesson_date: "2026-11-07" }),
      ],
    );
    expect(data.kpis.marked).toBe(3);
    expect(data.kpis.attendanceRate).toBe(67);
    expect(data.kpis.lessons).toBe(2);
    expect(data.byGroup[0]).toMatchObject({ marked: 3, rate: 67, members: 2, capacity: 12 });
  });

  test("belgi bo'lmagan guruhda foiz yo'q — nol emas", () => {
    const data = report([]);
    expect(data.byGroup[0]?.rate).toBeNull();
    expect(data.kpis.attendanceRate).toBe(0);
  });

  test("o'qituvchi guruhlarining yig'indisi alohida qatorda", () => {
    const data = report([tuition({ amount: 400_000 })], [mark()]);
    expect(data.byTeacher).toEqual([
      {
        id: "t1",
        name: "Aziza opa",
        groups: 1,
        students: 2,
        collected: 400_000,
        marked: 1,
        rate: 100,
      },
    ]);
  });

  test("KPIlarda o'quvchilar takrorlanmaydi, guruhlar sanaladi", () => {
    const data = report([]);
    expect(data.kpis.enrolled).toBe(2);
    expect(data.kpis.activeGroups).toBe(1);
    expect(data.kpis.collectingGroups).toBe(0);
    expect(data.kpis.seats).toBe(12);
    expect(data.kpis.newStudents).toBe(3);
  });
});

describe("Oy nomerlari derazasi", () => {
  test("yil chekkasida dekabr + yanvar", () => {
    expect(monthsInWindow("2026-12-10T00:00:00+05:00", "2027-02-05T00:00:00+05:00")).toEqual([
      "2026-12",
      "2027-01",
      "2027-02",
    ]);
  });

  test("bitta oy ichidagi davr bitta nomer qaytaradi", () => {
    expect(monthsInWindow("2026-11-01T00:00:00+05:00", "2026-11-08T00:00:00+05:00")).toEqual(["2026-11"]);
  });

  test("teskari davr bo'sh ro'yxat qaytaradi", () => {
    expect(monthsInWindow("2026-11-08T00:00:00+05:00", "2026-11-01T00:00:00+05:00")).toEqual([]);
  });
});
