// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test, describe } from "bun:test";

import { callerKey, rateLimited } from "./public-throttle.server";

const BOOKING_SOURCE = readFileSync(
  fileURLToPath(new URL("./public-booking.functions.ts", import.meta.url)),
  "utf8",
);

const MINUTE = 60_000;

describe("ommaviy sahifa chegarasi", () => {
  test("limitgacha ruxsat, keyin rad", () => {
    const key = `limit:${Date.now()}`;
    expect(rateLimited(key, 3, 10 * MINUTE, 0)).toBe(false);
    expect(rateLimited(key, 3, 10 * MINUTE, 1_000)).toBe(false);
    expect(rateLimited(key, 3, 10 * MINUTE, 2_000)).toBe(false);
    expect(rateLimited(key, 3, 10 * MINUTE, 3_000)).toBe(true);
    // Rad etilgan so'rov ham hisobga qo'shilmaydi — limit «qotib» qolmaydi.
    expect(rateLimited(key, 3, 10 * MINUTE, 4_000)).toBe(true);
  });

  test("oyna o'tib ketsa eski urinishlar unutiladi", () => {
    const key = `window:${Date.now()}`;
    expect(rateLimited(key, 2, MINUTE, 0)).toBe(false);
    expect(rateLimited(key, 2, MINUTE, 1_000)).toBe(false);
    expect(rateLimited(key, 2, MINUTE, 2_000)).toBe(true);
    expect(rateLimited(key, 2, MINUTE, 61_000)).toBe(false);
  });

  test("har bir kalit o'z hisobini yuradi", () => {
    const stamp = Date.now();
    expect(rateLimited(`a:${stamp}`, 1, MINUTE, 0)).toBe(false);
    expect(rateLimited(`b:${stamp}`, 1, MINUTE, 0)).toBe(false);
    expect(rateLimited(`a:${stamp}`, 1, MINUTE, 1_000)).toBe(true);
  });

  test("kalit bo'lmasa tekshiruv o'tkazib yuboriladi", () => {
    // Mobil operatorlar bitta manzilni minglab mijozga bo'lishadi — manzil
    // aniq bo'lmaganda qat'iylash haqiqiy mijozni kirishdan qoldiradi.
    expect(rateLimited(null, 1, MINUTE, 0)).toBe(false);
    expect(rateLimited(undefined, 1, MINUTE, 0)).toBe(false);
    expect(rateLimited("", 1, MINUTE, 0)).toBe(false);
  });

  test("so'rov kaliti IP bilan birga turli sohalarda almashinmaydi", () => {
    // `callerKey` bazaga ulanmaydi: so'rov konteksti bo'lmasa `null` qaytadi,
    // ya'ni yuqoridagi «o'tkazib yuborish» yo'li ishlaydi.
    expect(callerKey("booking-status")).toBeNull();
  });
});

describe("chegara ommaviy bron funksiyalariga ulangan", () => {
  test("holat so'rovi IKKI kalit bilan cheklanadi", () => {
    expect(BOOKING_SOURCE).toContain("STATUS_LIMIT_PER_TARGET");
    expect(BOOKING_SOURCE).toContain("STATUS_LIMIT_PER_CALLER");
    expect(BOOKING_SOURCE).toContain('callerKey("booking-status")');
    // Eski yozuv bitta kalitga — «kim haqida» — tayanardi, raqamni almashtirib
    // butun ro'yxatni tekshirishni shu to'xtatmaydi.
    expect(BOOKING_SOURCE).not.toContain("statusLookupAllowed");
  });

  test("bron raqamni almashtirib yozishda biznes byudjetiga uriladi", () => {
    expect(BOOKING_SOURCE).toContain("phoneAttempts ?? 0) >= 5");
    expect(BOOKING_SOURCE).toContain("businessAttempts ?? 0) >= 200");
  });
});
