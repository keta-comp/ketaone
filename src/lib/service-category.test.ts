// @ts-nocheck
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

/**
 * `services.category` — «Xizmatlar va narxlar» guruhlar bo'lib chiqishi uchun
 * yozadigan funksiya, ro'yxat komponenti va jonli sxema bir-biridan ayrilmasligi
 * kerak: ustun yo'q bo'lsa katalog butunlay ochilmaydi, funksiya yozmasa esa
 * kategoriya maydoni soxta bo'ladi.
 */
function sliceBetween(source: string, from: string, to: string): string {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("xizmat kategoriyasi", () => {
  const save = sliceBetween(
    readFileSync("src/lib/appointments.functions.ts", "utf8"),
    "export const saveService",
    "export const deleteService",
  );

  test("forma kategoriyani qabul qiladi va qatorga yozadi", () => {
    expect(save).toContain("category: z.string().trim().max(80).optional()");
    expect(save).toContain("...categoryPatch");
  });

  test("kategoriya yuborilmagani o'chirib yuborilmaydi", () => {
    // Ro'yxatdagi «faol» tugmasi va depozit katakchasi qatorni qisman yangilaydi.
    expect(save).toContain("data.category === undefined ? {} : { category: data.category }");
  });

  test("ro'yxat sahifasida kategoriya maydoni, sarlavhalari va filtri bor", () => {
    const catalog = readFileSync("src/components/app/services-catalog.tsx", "utf8");
    expect(catalog).toContain('id="svc-category"');
    expect(catalog).toContain("categoryOf(service)");
    expect(catalog).toContain('t("Barcha kategoriyalar")');
  });

  test("jonli sxema ustunni tasdiqlaydi", () => {
    const schema = readFileSync("neon/0001_neon_schema.sql", "utf8");
    expect(schema).toContain("ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT ''");
    expect(schema).toContain("idx_services_business_category");
  });
});
