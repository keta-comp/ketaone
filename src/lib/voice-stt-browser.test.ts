// @ts-nocheck
/**
 * Brauzerning tekin STT qatlamini tekshirish.
 *
 * Sabab: bu yo'l pul turmaydi, lekin brauzer API'siga tayanadi — API bo'lmagan
 * muhitda (SSR, test) umidan uzilmasligi, natijalarni esa faqat yakuniy
 * qatorlardan yig'ishi kerak.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  BROWSER_STT_EMPTY,
  BROWSER_STT_MAX_SECONDS,
  browserSttErrorMessage,
  browserSttLocale,
  browserSttSupported,
  collectSpeechText,
  latestSpeechText,
  startBrowserSpeech,
} from "./voice-stt-browser";

const SOURCE = readFileSync(join(import.meta.dir, "voice-stt-browser.ts"), "utf8");

function event(...results: { text: string; final: boolean }[]) {
  return {
    results: results.map((item) => ({ isFinal: item.final, 0: { transcript: item.text } })),
  };
}

describe("brauzer STT qo'llab-quvvatlanishi", () => {
  test("Node'da (SSR) yo'q deb topiladi — xato ko'tarilmaydi", () => {
    expect(typeof window).toBe("undefined");
    expect(browserSttSupported()).toBe(false);
    expect(startBrowserSpeech({ lang: "uz" })).toBeNull();
  });

  test("ikkala prefiks ham qidiriladi", () => {
    expect(SOURCE).toContain("SpeechRecognition");
    expect(SOURCE).toContain("webkitSpeechRecognition");
  });

  test("chegara audio yo'liga qarab qisqa — tanib olish o'zi uziladi", () => {
    expect(BROWSER_STT_MAX_SECONDS).toBeGreaterThan(5);
    expect(BROWSER_STT_MAX_SECONDS).toBeLessThanOrEqual(60);
  });
});

describe("til tanlash", () => {
  test("o'zbek va qoraqalpoq bitta mijozga boradi", () => {
    expect(browserSttLocale("uz")).toBe("uz-UZ");
    expect(browserSttLocale("kaa")).toBe("uz-UZ");
    expect(browserSttLocale("kaa_UZ")).toBe("uz-UZ");
  });

  test("rus va ingliz tillari o'z mijozida qoladi", () => {
    expect(browserSttLocale("ru-RU")).toBe("ru-RU");
    expect(browserSttLocale("en")).toBe("en-GB");
  });

  test("notanish til yoki bo'sh qiymat o'zbekchaga qaytadi", () => {
    expect(browserSttLocale(undefined)).toBe("uz-UZ");
    expect(browserSttLocale("")).toBe("uz-UZ");
    expect(browserSttLocale("de-DE")).toBe("uz-UZ");
  });
});

describe("natijalarni yig'ish", () => {
  test("faqat yakuniy qatorlar saqlanadi", () => {
    expect(collectSpeechText(event({ text: "bugun qancha", final: true }))).toBe("bugun qancha");
    expect(collectSpeechText(event({ text: "bugun qancha", final: false }))).toBe("");
  });

  test("bo'laklar bitta qatorga qo'shiladi, ortiqcha bo'shliq yo'ladi", () => {
    const gathered = collectSpeechText(
      event(
        { text: "  kimlarning  ", final: true },
        { text: "qarzi bor", final: true },
        { text: "qarzi bor q", final: false },
      ),
    );
    expect(gathered).toBe("kimlarning qarzi bor");
  });

  test("bo'sh yoki yo'q hodisa matn qaytarmaydi", () => {
    expect(collectSpeechText(null)).toBe("");
    expect(collectSpeechText({})).toBe("");
    expect(latestSpeechText(null)).toBe("");
  });

  test("jonli ko'rsatish uchun oxirgi (oraliq) qator olinadi", () => {
    expect(
      latestSpeechText(
        event({ text: "bugun savdo", final: true }, { text: "bugun savdo bo", final: false }),
      ),
    ).toBe("bugun savdo bo");
  });
});

describe("xato matnlari", () => {
  test("ruxsat so'rovi — nima qilish kerakligi aytiladi", () => {
    expect(browserSttErrorMessage("not-allowed")).toContain("ruxsat");
    expect(browserSttErrorMessage("NotAllowedError")).toContain("ruxsat");
    expect(browserSttErrorMessage("service-not-allowed")).toContain("ruxsat");
  });

  test("jimlik — bo'sh javob bilan bir xil xabar", () => {
    expect(browserSttErrorMessage("no-speech")).toBe(BROWSER_STT_EMPTY);
    expect(browserSttErrorMessage("no-speech")).toContain("qayta");
  });

  test("bekor qilinish xato hisoblanmaydi", () => {
    expect(browserSttErrorMessage("aborted")).toBe("");
  });

  test("DOMException nomlari ham tushuniladi", () => {
    expect(browserSttErrorMessage("NotFoundError")).toContain("Mikrofon topilmadi");
    expect(browserSttErrorMessage("NotReadableError")).toContain("band");
  });

  test("internet uzilganda matnli yo'l eslatiladi", () => {
    expect(browserSttErrorMessage("network")).toContain("Matn bilan yozing");
  });

  test("hech qaysi tarmoq xatosida kalit yoki texnik kod chiqmaydi", () => {
    const message = browserSttErrorMessage("something-unknown");
    expect(message).toBe("Ovoz tanib olinmadi — qayta urinib ko'ring.");
    expect(message).not.toMatch(/api|key|token|SpeechRecognition/i);
  });
});

describe("tinglash boshqaruvi", () => {
  test("avtomatik to'xtatish chegaradan oshmaydi", () => {
    expect(SOURCE).toMatch(/setTimeout\(\(\) => recognition\.stop\(\), seconds \* 1000\)/);
    expect(SOURCE).toMatch(/Math\.max\(5, Math\.min\(BROWSER_STT_MAX_SECONDS/);
  });

  test("audio serverga yuborilmaydi — bu yo'lda yozuv ham yo'q", () => {
    expect(SOURCE).not.toContain("MediaRecorder");
    expect(SOURCE).not.toContain("getUserMedia");
  });

  test("bitta aylanish — natija takrorlanmaydi", () => {
    expect(SOURCE).toMatch(/if \(settled\) return/);
    expect(SOURCE).toMatch(/clearTimeout\(timer\)/);
  });

  test("xatodan keyin `onend` kelmasa ham kutib qolmaydi", () => {
    const errored = SOURCE.slice(
      SOURCE.indexOf("recognition.onerror"),
      SOURCE.indexOf("recognition.onend"),
    );
    expect(errored).toContain("setTimeout(finish, 1500)");
  });

  test("bekor qilinganda matn tashlab yuboriladi", () => {
    const cancel = SOURCE.slice(
      SOURCE.indexOf("cancel: () =>"),
      SOURCE.indexOf("result: new Promise"),
    );
    expect(cancel).toContain("recognition.abort()");
    expect(cancel).toContain('finalText = ""');
  });
});
