// @ts-nocheck
import { describe, expect, test } from "bun:test";

import {
  GROUP_STATUS_LABELS,
  isFull,
  lastDayOfMonth,
  lessonDatesInRange,
  lessonDaysLabel,
  monthKey,
  parseLessonDays,
  seatsLeft,
  teacherLoads,
  tuitionPrice,
  unmarkedLessonDays,
} from "./groups";

describe("oylik narx ustuvorligi", () => {
  test("a‘zo narxi guruh va kurs narxidan ustun", () => {
    expect(tuitionPrice({ memberPrice: 60_000, groupPrice: 80_000, coursePrice: 100_000 })).toBe(
      60_000,
    );
    expect(tuitionPrice({ groupPrice: 80_000, coursePrice: 100_000 })).toBe(80_000);
    expect(tuitionPrice({ coursePrice: 100_000 })).toBe(100_000);
  });

  test("0 va null belgilanmagan — pastdagi narxga qaytamiz", () => {
    expect(tuitionPrice({ memberPrice: 0, groupPrice: "80000", coursePrice: 100_000 })).toBe(
      80_000,
    );
    expect(
      tuitionPrice({ memberPrice: null, groupPrice: undefined, coursePrice: "120000.5" }),
    ).toBe(120_001);
    expect(tuitionPrice({})).toBe(0);
  });

  test("matndagi narx ham hisobgaolinadi", () => {
    expect(tuitionPrice({ coursePrice: "95000" })).toBe(95_000);
    expect(tuitionPrice({ coursePrice: "arp" })).toBe(0);
  });
});

describe("dars kunlari", () => {
  test("tartib va takrorlar tozalanadi", () => {
    expect(parseLessonDays("5,1,3,1")).toEqual([1, 3, 5]);
    expect(parseLessonDays("")).toEqual([]);
    expect(parseLessonDays(null)).toEqual([]);
    expect(parseLessonDays("0,8,abc,4")).toEqual([4]);
  });

  test("belgilar o‘qiladigan matnga aylanadi", () => {
    expect(lessonDaysLabel("1,3,5")).toBe("Du, Ch, Ju");
    expect(lessonDaysLabel("2")).toBe("Se");
    expect(lessonDaysLabel("")).toBe("");
  });

  test("statuslar to‘liq nomlangan", () => {
    expect(Object.keys(GROUP_STATUS_LABELS)).toEqual([
      "collecting",
      "active",
      "finished",
      "archived",
    ]);
  });
});

describe("sig‘im", () => {
  test("0 sig‘im cheksiz degani", () => {
    expect(seatsLeft(0, 40)).toBe(null);
    expect(isFull(0, 40)).toBe(false);
  });

  test("joy sanaladi va to‘lgan belgilanadi", () => {
    expect(seatsLeft(12, 5)).toBe(7);
    expect(seatsLeft(12, 12)).toBe(0);
    expect(isFull(12, 12)).toBe(true);
    expect(isFull("6", 5)).toBe(false);
  });
});

describe("oy davri", () => {
  test("monthKey YYYY-MM qaytaradi", () => {
    expect(monthKey(new Date(2026, 9, 31))).toBe("2026-10");
    expect(monthKey(new Date(2026, 0, 5))).toBe("2026-01");
  });

  test("oxirgi kun — kabiys kunlari ham", () => {
    expect(lastDayOfMonth("2026-10")).toBe("2026-10-31");
    expect(lastDayOfMonth("2026-02")).toBe("2026-02-28");
    expect(lastDayOfMonth("2024-02")).toBe("2024-02-29");
    expect(lastDayOfMonth("2026-11")).toBe("2026-11-30");
  });
});

describe("o‘qituvchi yuklamasi", () => {
  const group = (over: Record<string, unknown> = {}) => ({
    teacher_id: "t1",
    status: "active",
    member_count: 5,
    planned_sum: 250_000,
    lesson_days: "1,3",
    ...over,
  });

  test("guruhlar, o‘quvchilar va reja yig‘iladi", () => {
    const loads = teacherLoads([group(), group({ member_count: 8, planned_sum: "400000" })]);
    expect(loads.get("t1")).toEqual({ groups: 2, students: 13, planned: 650_000, days: [1, 3] });
  });

  test("dars kunlari takrorlanmasdan, tartibli birlashadi", () => {
    const loads = teacherLoads([group({ lesson_days: "3,5" }), group({ lesson_days: "1,3" })]);
    expect(loads.get("t1")?.days).toEqual([1, 3, 5]);
  });

  test("tugagan va arxivlangan guruh yuklamaga kirmaydi", () => {
    const loads = teacherLoads([
      group({ status: "finished" }),
      group({ status: "archived" }),
      group({ status: "collecting" }),
    ]);
    expect(loads.get("t1")).toEqual({ groups: 1, students: 5, planned: 250_000, days: [1, 3] });
  });

  test("o‘qituvchisi yo‘q guruh hech kimga yozilmaydi", () => {
    expect(teacherLoads([group({ teacher_id: null }), group({ teacher_id: "" })]).size).toBe(0);
    expect(teacherLoads([]).size).toBe(0);
    expect(teacherLoads([group({ teacher_id: null }), group()]).get("t1")?.groups).toBe(1);
  });

  test("har o‘qituvchi o‘ziga — bir-biriga aralashmaydi", () => {
    const loads = teacherLoads([group(), group({ teacher_id: "t2", member_count: 2, planned_sum: 100_000 })]);
    expect(loads.get("t1")?.students).toBe(5);
    expect(loads.get("t2")).toEqual({ groups: 1, students: 2, planned: 100_000, days: [1, 3] });
  });

  test("salbiy yoki buzilgan sonlar yuklamani pasaytirmaydi", () => {
    const loads = teacherLoads([
      group({ member_count: -4, planned_sum: "abc" }),
      group({ member_count: 3, planned_sum: -50_000 }),
    ]);
    expect(loads.get("t1")).toEqual({ groups: 2, students: 3, planned: 0, days: [1, 3] });
  });
});

describe("davr ichidagi dars kunlari", () => {
  const schedule = {
    status: "active",
    lesson_days: "1,3,5",
    starts_on: null,
    ends_on: null,
  };

  test("Dushanba–Yakshanba oralig‘ida Du,Ch,Ju kunlari chiqadi", () => {
    expect(lessonDatesInRange(schedule, "2026-11-02", "2026-11-08")).toEqual([
      "2026-11-02",
      "2026-11-04",
      "2026-11-06",
    ]);
  });

  test("cheklov kunlari o‘z ichiga olinadi", () => {
    expect(lessonDatesInRange({ ...schedule, starts_on: "2026-11-04" }, "2026-11-02", "2026-11-08")).toEqual([
      "2026-11-04",
      "2026-11-06",
    ]);
    expect(lessonDatesInRange({ ...schedule, ends_on: "2026-11-04" }, "2026-11-02", "2026-11-08")).toEqual([
      "2026-11-02",
      "2026-11-04",
    ]);
  });

  test("bitta kunning o‘zi ham sanaladi", () => {
    expect(lessonDatesInRange(schedule, "2026-11-04", "2026-11-04")).toEqual(["2026-11-04"]);
    expect(lessonDatesInRange(schedule, "2026-11-03", "2026-11-03")).toEqual([]);
  });

  test("tugagan va arxivlangan guruhda dars bo‘lmaydi", () => {
    expect(lessonDatesInRange({ ...schedule, status: "finished" }, "2026-11-02", "2026-11-08")).toEqual([]);
    expect(lessonDatesInRange({ ...schedule, status: "archived" }, "2026-11-02", "2026-11-08")).toEqual([]);
  });

  test("sana tartibi buzilsa yoki kunlar bo‘sh bo‘lsa ro‘yxat bo‘sh", () => {
    expect(lessonDatesInRange(schedule, "2026-11-08", "2026-11-02")).toEqual([]);
    expect(lessonDatesInRange({ ...schedule, lesson_days: "" }, "2026-11-02", "2026-11-08")).toEqual([]);
    expect(lessonDatesInRange(schedule, "nima", "2026-11-08")).toEqual([]);
  });

  test("belgilanmagan darslar qolgan belgilardan ajratiladi", () => {
    expect(unmarkedLessonDays(schedule, "2026-11-02", "2026-11-08", ["2026-11-02"])).toEqual([
      "2026-11-04",
      "2026-11-06",
    ]);
    expect(
      unmarkedLessonDays(schedule, "2026-11-02", "2026-11-08", new Set(["2026-11-02", "2026-11-04", "2026-11-06"])),
    ).toEqual([]);
  });
});
