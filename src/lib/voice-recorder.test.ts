// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
/**
 * Mikrofondan yozish yordamchilari. Qurilmalar bo'yicha natija farq qiladi
 * (Chrome webm, Safari mp4), shuning uchun tanlov va xato matnlari shu yerda
 * tekshiriladi — brauzer ochilmasdan.
 */
import { expect, test, describe } from "bun:test";

import {
  RECORD_MAX_BYTES,
  RECORD_MAX_SECONDS,
  clampRecordSeconds,
  micErrorMessage,
  micSupported,
  pickRecorderMime,
} from "./voice-recorder";
import { browserSpeechSupported, speechLocaleFor } from "./voice-speak";
import { STT_MAX_SECONDS } from "./voice-stt";

const can = (supported: string[]) => (mime: string) => supported.includes(mime);

describe("yozuv formatini tanlash", () => {
  test("zamonaviy brauzer: opus'li webm", () => {
    expect(pickRecorderMime(can(["audio/webm;codecs=opus", "audio/ogg;codecs=opus"]))).toBe(
      "audio/webm;codecs=opus",
    );
  });

  test("opus'li webm bo'lmasa — oddiy ogg (Telegram shu formatni yuboradi)", () => {
    expect(pickRecorderMime(can(["audio/ogg;codecs=opus"]))).toBe("audio/ogg;codecs=opus");
  });

  test("iOS Safari: mp4 qobig'i", () => {
    expect(pickRecorderMime(can(["audio/mp4"]))).toBe("audio/mp4");
  });

  test("hech qaysi qo'llab-quvvatlanmasa bo'sh qator (server fayl belgisidan topadi)", () => {
    expect(pickRecorderMime(can([]))).toBe("");
  });

  test("bir nechasi bo'lsa brauzer navbatidagi birinchi format olinadi", () => {
    expect(pickRecorderMime(can(["audio/mpeg", "audio/mp4"]))).toBe("audio/mp4");
  });
});

describe("mavjudlik va limitlar", () => {
  test("brauzersiz muhitda mikrofon yo'q deb bilinadi", () => {
    expect(micSupported()).toBe(false);
    expect(browserSpeechSupported()).toBe(false);
  });

  test("yozuv vaqt chegarasi serverdagi STT chegarasidan uzun emas", () => {
    expect(RECORD_MAX_SECONDS).toBeLessThanOrEqual(STT_MAX_SECONDS);
    expect(clampRecordSeconds(15)).toBe(15);
    expect(clampRecordSeconds(999)).toBe(RECORD_MAX_SECONDS);
    expect(clampRecordSeconds(12.4)).toBe(12);
    expect(clampRecordSeconds(0)).toBe(0);
    expect(clampRecordSeconds(Number.NaN)).toBe(0);
    expect(RECORD_MAX_BYTES).toBeLessThanOrEqual(1024 * 1024);
  });
});

describe("mikrofon xatolarini tushunarli tilga aylantirish", () => {
  test("rad etgan foydalanuvchiga qayerdan ochish aytiladi", () => {
    const message = micErrorMessage({ name: "NotAllowedError" });
    expect(message).toContain("ruxsat");
    expect(message).toContain("sozlamalar");
  });

  test("mikrofon bo'lmasa boshqa maslahat beriladi", () => {
    expect(micErrorMessage({ name: "NotFoundError" })).toContain("topilmadi");
    expect(micErrorMessage({ name: "NotFoundError" })).not.toBe(
      micErrorMessage({ name: "NotAllowedError" }),
    );
  });

  test("band mikrofon alohida aytiladi, noma'lum xato matnsiz qolmaydi", () => {
    expect(micErrorMessage({ name: "NotReadableError" })).toContain("band");
    expect(micErrorMessage({ name: "SomethingElse" }).length).toBeGreaterThan(10);
    expect(micErrorMessage(null).length).toBeGreaterThan(10);
    expect(micErrorMessage(null)).not.toMatch(/undefined|null|Error:/);
  });
});

describe("ovozni brauzerda o'qish tili", () => {
  test("qoraqalpoqcha o'zbek lokali bilan, ruscha alohida", () => {
    expect(speechLocaleFor("kaa")).toBe("uz-UZ");
    expect(speechLocaleFor("uz")).toBe("uz-UZ");
    expect(speechLocaleFor("ru-RU")).toBe("ru-RU");
    expect(speechLocaleFor("en")).toBe("en-GB");
    expect(speechLocaleFor("kaa_UZ")).toBe("uz-UZ");
    expect(speechLocaleFor(undefined)).toBe("uz-UZ");
    expect(speechLocaleFor("de")).toBe("uz-UZ");
  });
});
