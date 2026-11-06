// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, test, describe } from "bun:test";

import {
  isCredentialFailure,
  loginAllowed,
  loginEmailKey,
  recordLoginFailure,
  resetLoginFailures,
  TOO_MANY_ATTEMPTS,
} from "./login-throttle.server";
import { callerKey } from "./rate-limit.server";

const AUTH_SOURCE = readFileSync(fileURLToPath(new URL("./auth.server.ts", import.meta.url)), "utf8");
const THROTTLE_SOURCE = readFileSync(
  fileURLToPath(new URL("./login-throttle.server.ts", import.meta.url)),
  "utf8",
);

// Modul ichidagi raqamlar. «ulangan» bo'limi ular o'zgarsa xabar beradi.
const WINDOW = 10 * 60_000;
const LIMIT_PER_EMAIL = 5;

/** Bitta hisobga `n` ta xato urinish yozadi. */
function failTimes(email: string, n: number, start = 0): void {
  for (let i = 0; i < n; i++) recordLoginFailure(email, false, start + i);
}

describe("kirish urinishlarini sanash", () => {
  test("limitgacha ruxsat, keyin rad", () => {
    const email = `cap-${Date.now()}@test.uz`;
    for (let i = 0; i < LIMIT_PER_EMAIL; i++) {
      expect(loginAllowed(email, false, i)).toBe(true);
      recordLoginFailure(email, false, i);
    }
    expect(loginAllowed(email, false, LIMIT_PER_EMAIL)).toBe(false);
  });

  test("rad etilgan so'rov hisobga qo'shilmaydi", () => {
    // `loginAllowed` faqat qaraydi, sanamaydi — shu tufayli bloklangan mijoz
    // har yangi urinishda jarima muddatini uzaytirmaydi.
    const email = `peek-${Date.now()}@test.uz`;
    failTimes(email, LIMIT_PER_EMAIL);
    for (let i = 0; i < 20; i++) expect(loginAllowed(email, false, WINDOW - 1)).toBe(false);
    // Rad etilgan 20 urinish hisobga yozilgan bo'lsa, shu paytda ham
    // bloklab qo'yardi.
    expect(loginAllowed(email, false, WINDOW)).toBe(true);
  });

  test("har xil yozilgan bir xil email bitta hisob", () => {
    // Katta harf yoki bo'sh joy bilan almashtirish kalitni o'zgartirmaydi,
    // aks holda hujumchi bir xil hisobni cheksiz urilab bo'lardi.
    const base = `norm-${Date.now()}@test.uz`;
    expect(loginEmailKey(`  ${base.toUpperCase()} `)).toBe(loginEmailKey(base));
    failTimes(base, LIMIT_PER_EMAIL);
    expect(loginAllowed(`  ${base.toUpperCase()} `, false, 1)).toBe(false);
  });

  test("bitta hisobning xatolari boshqasiga o'tmaydi", () => {
    const stamp = Date.now();
    const first = `a-${stamp}@test.uz`;
    const second = `b-${stamp}@test.uz`;
    failTimes(first, LIMIT_PER_EMAIL);
    expect(loginAllowed(second, false, 1)).toBe(true);
    expect(loginAllowed(first, false, 1)).toBe(false);
  });

  test("oyna o'tib ketsa eski urinishlar unutiladi", () => {
    const email = `win-${Date.now()}@test.uz`;
    failTimes(email, LIMIT_PER_EMAIL);
    expect(loginAllowed(email, false, WINDOW - 1)).toBe(false);
    expect(loginAllowed(email, false, WINDOW)).toBe(true);
  });

  test("to'g'ri parol hisobning o'z xatolarini yuvadi", () => {
    const email = `reset-${Date.now()}@test.uz`;
    failTimes(email, LIMIT_PER_EMAIL);
    expect(loginAllowed(email, false, 1)).toBe(false);
    resetLoginFailures(email);
    expect(loginAllowed(email, false, 1)).toBe(true);
    // Yuvilgandan keyin ham bir xil limit bilan qaytadan sanaladi.
    failTimes(email, LIMIT_PER_EMAIL);
    expect(loginAllowed(email, false, 1)).toBe(false);
  });

  test("to'g'ri parol manzil hisobini yuvmaydi", () => {
    // Aks holda ofisdan yoki provayder tarmog'idan kirgan bitta haqiqiy
    // mijoz skanerlash jarayonini cheksiz «sifrlab» yuborardi.
    const email = `caller-${Date.now()}@test.uz`;
    // Test muhitida brauzer so'rovi yo'q: manzil kaliti `null`, ya'ni hisob
    // yurmaydi va blok ham bo'lmaydi.
    expect(callerKey("login-ip")).toBeNull();
    expect(loginAllowed(email, true, 1)).toBe(true);
    failTimes(email, LIMIT_PER_EMAIL);
    expect(loginAllowed(email, true, 1)).toBe(false);
    resetLoginFailures(email);
    expect(loginAllowed(email, true, 1)).toBe(true);
    expect(THROTTLE_SOURCE).not.toMatch(/resetHits\(callerKey/);
  });

  test("bloklanganlik xabari mijozga tushunarli", () => {
    expect(TOO_MANY_ATTEMPTS).toContain("10 daqiqadan");
  });
});

describe("rad javobi parol xatomi?", () => {
  test("email yoki parol xato — sanaladi", () => {
    expect(isCredentialFailure(400, "Invalid email or password")).toBe(true);
    expect(isCredentialFailure(401, "Invalid credentials")).toBe(true);
  });

  test("bizning sozlash xatoyimiz sanalmaydi", () => {
    // Domen Neon Auth ro'yxatida yo'q — mijozning aybi yo'q, shuning uchun
    // 5 urinishdan keyin u tashqarida qolmasligi kerak.
    expect(isCredentialFailure(403, "Invalid origin")).toBe(false);
  });

  test("tizim xatolari sanalmaydi", () => {
    // Neon Auth o'zi ham limit qo'yadi (429) — biz uni qayta sanab, haqiqiy
    // mijozni bloklab qo'ymasligimiz kerak.
    expect(isCredentialFailure(429, "Too many attempts")).toBe(false);
    expect(isCredentialFailure(500, "Internal Server Error")).toBe(false);
    expect(isCredentialFailure(503, "")).toBe(false);
  });

  test("muvaffaqiyatli javob sanalmaydi", () => {
    expect(isCredentialFailure(200, "")).toBe(false);
    expect(isCredentialFailure(302, "Invalid email or password")).toBe(false);
  });
});

describe("chegara auth.server.ts'ga ulangan", () => {
  test("oyna va limit testlardagidek", () => {
    expect(THROTTLE_SOURCE).toContain("const WINDOW_MS = 10 * 60_000;");
    expect(THROTTLE_SOURCE).toContain("const LIMIT_PER_EMAIL = 5;");
  });

  test("tarmoq chaqiruvidan oldin tekshiriladi", () => {
    const gate = AUTH_SOURCE.indexOf("loginAllowed(input.email, withCaller)");
    const call = AUTH_SOURCE.indexOf('authFetch("/sign-in/email"');
    expect(gate).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(call);
  });

  test("faqat xato parol sanaladi, to'g'risi yuvadi", () => {
    expect(AUTH_SOURCE).toContain("if (isCredentialFailure(response.status, rawMessage(response.body)))");
    expect(AUTH_SOURCE).toContain("recordLoginFailure(input.email, withCaller)");
    expect(AUTH_SOURCE).toContain("resetLoginFailures(input.email)");
  });

  test("bitta cho'qqi: barcha parol tekshiruvlari shu funksiyadan o'tadi", () => {
    expect(AUTH_SOURCE).toContain("const { userId, cookie } = await verifyPassword(input)");
    // Bot ichidagi kirish — manzil Telegramniki, shuning uchun IP kaliti o'chirilgan.
    expect(AUTH_SOURCE).toContain("await verifyPassword(input, false)");
    // Telegram/Google'dan keyingi email qadami ham shu cho'qqidan foydalanadi.
    expect(AUTH_SOURCE).toContain("return verifyPassword(input)");
  });

  test("parol tekshiruvi auth.server.ts'dan tashqarida takrorlanmaydi", () => {
    // Chegara faqat `verifyPassword` ichida bo'lsa ishlaydi: endpointga
    // boshqa yo'l bilan qaytadan urilishi teshik bo'ladi.
    const otherSources = [
      "./auth.functions.ts",
      "./telegram-auth.server.ts",
      "./telegram-login.server.ts",
      "./google-oauth.server.ts",
    ];
    for (const path of otherSources) {
      const source = readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
      expect(source).not.toContain('"/sign-in/email"');
    }
  });
});
