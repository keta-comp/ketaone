// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
/**
 * Model navbati — «ovoz ishlamaydi» degan shikoyatning asosiy o'rni.
 *
 * Bir model navbatga ursa (429) yoki kalitda o'chirib qo'yilsa (404), yozuv
 * baribir o'qilishi kerak: foydalanuvchi «keyinroq urinib ko'ring»ni emas,
 * javobni kutadi. Shuning uchun bu yerda tarmoq javoblari sun'iy yaratiladi.
 */
import { afterEach, describe, expect, test } from "bun:test";

import { STT_MODELS } from "./voice-stt";

const WEBM = Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3, ...new Array(40).fill(7)]);
const B64 = Buffer.from(WEBM).toString("base64");

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete globalThis.__env__;
});

function reply(status: number, body: unknown) {
  return () =>
    Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(JSON.stringify(body)),
    });
}

function transcript(text: string) {
  return { candidates: [{ content: { parts: [{ text }] } }] };
}

async function transcribe() {
  const { transcribeAudioBase64 } = await import("./voice-stt.server");
  return transcribeAudioBase64(B64);
}

describe("ovoz → matn model navbati", () => {
  test("429 bo'lsa keyingi modelga o'tiladi va matn chiqadi", async () => {
    globalThis.__env__ = { GEMINI_API_KEY: "k" };
    const seen: string[] = [];
    globalThis.fetch = (url: string) => {
      seen.push(String(url));
      if (seen.length === 1) return reply(429, { error: { code: 429 } })();
      return reply(200, transcript("bugungi savdo qancha"))();
    };
    const result = await transcribe();
    expect(result.ok).toBe(true);
    expect(result.text).toBe("bugungi savdo qancha");
    expect(seen.length).toBe(2);
    // Birinchi model — navbatdagi asosiy nom, ikkinchisi zaxira.
    expect(seen[0]).toContain(STT_MODELS[0]);
    expect(seen[1]).toContain(STT_MODELS[1]);
  });

  test("kalitda model bo'lmasa (404) ham navbat davom etadi", async () => {
    globalThis.__env__ = { GEMINI_API_KEY: "k" };
    const seen: string[] = [];
    globalThis.fetch = (url: string) => {
      seen.push(String(url));
      if (seen.length < 3) return reply(404, { error: { code: 404 } })();
      return reply(200, transcript("kassa qancha"))();
    };
    const result = await transcribe();
    expect(result.ok).toBe(true);
    expect(result.text).toBe("kassa qancha");
    expect(seen.length).toBe(3);
  });

  test("barcha modellarda navbat bo'lsa aniq xato qaytadi", async () => {
    globalThis.__env__ = { GEMINI_API_KEY: "k" };
    const seen: string[] = [];
    globalThis.fetch = (url: string) => {
      seen.push(String(url));
      return reply(429, { error: { code: 429 } })();
    };
    const result = await transcribe();
    expect(result.ok).toBe(false);
    expect(result.error).toContain("navbatda");
    expect(seen.length).toBe(STT_MODELS.length);
  });

  test("400 takrorlanmaydi — payload xatosi model almashtirish bilan tuzalmaydi", async () => {
    globalThis.__env__ = { GEMINI_API_KEY: "k" };
    let calls = 0;
    globalThis.fetch = () => {
      calls += 1;
      return reply(400, { error: { code: 400 } })();
    };
    const result = await transcribe();
    expect(result.ok).toBe(false);
    expect(result.error).toContain("formati");
    expect(calls).toBe(1);
  });

  test("tarmoq uzilsa (timeout) ham keyingi modelga o'tiladi", async () => {
    globalThis.__env__ = { GEMINI_API_KEY: "k" };
    let calls = 0;
    globalThis.fetch = () => {
      calls += 1;
      if (calls === 1) return Promise.reject(Object.assign(new Error("aborted"), { name: "TimeoutError" }));
      return reply(200, transcript("mijozlar ro'yxati"))();
    };
    const result = await transcribe();
    expect(result.ok).toBe(true);
    expect(result.text).toBe("mijozlar ro'yxati");
    expect(calls).toBe(2);
  });

  test("so'z eshitilmasa navbat qayta urinilmaydi", async () => {
    globalThis.__env__ = { GEMINI_API_KEY: "k" };
    let calls = 0;
    globalThis.fetch = () => {
      calls += 1;
      return reply(200, transcript(""))();
    };
    const result = await transcribe();
    expect(result.ok).toBe(false);
    expect(result.error).toContain("so‘z eshitilmadi");
    expect(calls).toBe(1);
  });
});
