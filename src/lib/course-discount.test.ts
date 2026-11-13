// @ts-nocheck
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  discountedCoursePrice,
  normalizeCourseDiscount,
  normalizePercent,
  otherCourseIds,
  readStoredCourseDiscount,
} from "@/lib/course-discount";

const LIB = import.meta.dir;

describe("ikkinchi kurs chegarasi", () => {
  test("foiz 0..100 oralig'ida, noto'g'ri qiymat «o'chiq»", () => {
    expect(normalizePercent("20")).toBe(20);
    expect(normalizePercent(20.4)).toBe(20);
    expect(normalizePercent(-5)).toBe(0);
    expect(normalizePercent("abc")).toBe(0);
    expect(normalizePercent(null)).toBe(0);
    expect(normalizePercent(150)).toBe(100);
  });

  test("chegirma faqat qo'shilayotgan kursga — birinchi kursda yo'q", () => {
    expect(discountedCoursePrice("40000.00", 20, [])).toBeNull();
    expect(discountedCoursePrice("40000.00", 20, ["kurs-2"])).toBe(32000);
    expect(discountedCoursePrice(40000, 100, ["kurs-2"])).toBe(0);
    expect(discountedCoursePrice(0, 20, ["kurs-2"])).toBeNull();
    expect(discountedCoursePrice(40000, 0, ["kurs-2"])).toBeNull();
    expect(discountedCoursePrice("shiliq", 20, ["kurs-2"])).toBeNull();
  });

  test("bitta kursning ikkala guruhi — bitta kurs hisoblanadi", () => {
    expect(otherCourseIds([{ course_id: "ingliz" }, { course_id: "ingliz" }], "matematika")).toEqual([
      "ingliz",
    ]);
    expect(otherCourseIds([{ course_id: "ingliz" }], "ingliz")).toEqual([]);
    expect(otherCourseIds([{ course_id: null }], "ingliz")).toEqual([]);
  });

  test("DDL hali qo'llanilmagan bazada sozlama «o'chiq» — eski biznesga tegmaydi", () => {
    expect(normalizeCourseDiscount(null)).toEqual({ enabled: false, percent: 0 });
    expect(normalizeCourseDiscount({})).toEqual({ enabled: false, percent: 0 });
    expect(normalizeCourseDiscount({ multi_course_discount_enabled: true })).toEqual({
      enabled: true,
      percent: 0,
    });
    expect(
      normalizeCourseDiscount({ multi_course_discount_enabled: true, multi_course_discount_percent: "25" }),
    ).toEqual({ enabled: true, percent: 25 });
  });

  test("tugma o'chiq bo'lsa ham saqlangan foiz ko'rinadi", () => {
    expect(
      readStoredCourseDiscount({ multi_course_discount_enabled: false, multi_course_discount_percent: "30" })
        .percent,
    ).toBe(30);
  });
});

describe("chegirma mavjud a'zo qo'shish yo'llariga ulangan", () => {
  const source = readFileSync(join(LIB, "groups.functions.ts"), "utf8");

  test("ikkala qo'shish yo'li ham narx hisoblagichidan foydalanadi", () => {
    expect(source.match(/membershipPrices\(/g)?.length).toBeGreaterThanOrEqual(2);
  });

  test("arxivdan qaytarilgan a'zoning eski narzi tiqilmaydi", () => {
    // Chegirma faqat INSERT qatoriga yoziladi; status tiklash eski narxni saqlaydi.
    expect(source.match(/\.update\(\{ status: "active", updated_at: now \}\)/g)?.length).toBeGreaterThanOrEqual(2);
  });

  test("ustunlar sxema va Neon ko'zgu SQL'ida bor", () => {
    const schema = readFileSync(join(LIB, "..", "db", "schema.ts"), "utf8");
    const neon = readFileSync(join(LIB, "..", "..", "neon", "0001_neon_schema.sql"), "utf8");
    for (const column of ["multi_course_discount_enabled", "multi_course_discount_percent"]) {
      expect(schema).toContain(column);
      expect(neon).toContain(column);
    }
  });
});
