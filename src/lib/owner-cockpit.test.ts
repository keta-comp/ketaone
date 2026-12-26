// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
/**
 * Ega ekranining ulanishini statik tekshirish.
 *
 * Maqsad — «ega PWA'ga kirganda bir sahifa» va'dasi buzilmasligi: ekran roldan
 * chiqadi, raqamlar faqat bazadan keladi (soxta son yo'q), preset yashirgan
 * bo'limga havola berilmaydi va yangi server so'rovi qo'shilmaydi.
 */
import { expect, test, describe } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

const page = read("../routes/_authenticated/dashboard.index.tsx");
const cockpit = read("../components/app/OwnerCockpit.tsx");

describe("ega uchun bitta ekran", () => {
  test("ekran roldan chiqadi — owner bo'lsa cockpit, bo'lmasa eski ish ekrani", () => {
    expect(page).toContain('owner={role === "owner"}');
    expect(page).toContain("if (owner)");
    expect(page).toContain("<OwnerCockpit");
    expect(page).toContain("function Overview({ owner = false }");
  });

  test("ega sahifasi keraksiz ma'lumot so'rovlari ustida ishlamaydi", () => {
    // Buyurtma, vidjet va tibbiy so'rovlar ega ekranida kerak emas.
    expect(page).toContain("const showOrders = !owner &&");
    expect(page).toContain("enabled: !owner && !landing && !!crmConfig.data?.hasConfig");
    expect(page).toContain("enabled: !owner && !landing && isMedical");
  });

  test("raqamlar faqat props orqali — ega ekranida soxta son yo'q", () => {
    expect(cockpit).not.toMatch(/value=\{?\s*["'`]\s*[0-9]/);
    expect(cockpit).not.toMatch(/formatMoney\(\s*[0-9]/);
    expect(cockpit).toContain("kpis.revenueToday");
    expect(cockpit).toContain("kpis.pendingPaymentsAmount");
    // Yangi kanal ochilmaydi: ma'lumot ish ekrani olgan so'rovdan keladi.
    expect(cockpit).not.toContain("useServerFn(");
    expect(cockpit).not.toContain("createServerFn(");
  });

  test("preset yashirgan bo'limga havola berilmaydi", () => {
    expect(cockpit).toContain("hidden: Set<string>");
    expect(cockpit).toContain("hidden.has(to)");
    expect(cockpit).toContain("!hidden.has(link.to)");
  });

  test("soha o'z atamasi bilan keladi — o'quv markazi va salon bir xil emas", () => {
    expect(cockpit).toContain("O‘quvchilar qarzdorligi");
    expect(cockpit).toContain("Kutilayotgan to‘lovlar");
    expect(cockpit).toContain("Bugungi darslar");
    expect(cockpit).toContain("Bugungi qabullar");
    expect(cockpit).toContain("customerTerm");
  });

  test("ovozli savol eslatib turiladi — yirik mikrofon voqedan tashqarida emas", () => {
    expect(cockpit).toContain("mikrofon tugmasini bosib so‘rang");
  });
});
