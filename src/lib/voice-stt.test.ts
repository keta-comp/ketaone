// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
/**
 * Ovoz qatlamining sof funksiyalari: format belgisi, limitlar, so'rov shakli va
 * transkripsiya tozalash. Bularning xato ishlashi foydalanuvchiga «AI noto'g'ri
 * javob berdi» bo'lib ko'rinadi — shuning uchun har biri shu yerda berkitleydi.
 */
import { expect, test, describe } from "bun:test";

import {
  AUDIO_MIME,
  STT_EMPTY,
  STT_MAX_BYTES,
  STT_MAX_SECONDS,
  STT_MODELS,
  STT_UNAVAILABLE,
  TRANSCRIPT_MAX_CHARS,
  cleanTranscript,
  formatVoiceSeconds,
  parseSttText,
  resolveStt,
  sniffAudioKind,
  sttEndpoint,
  sttErrorMessage,
  sttPrompt,
  sttRequestPayload,
} from "./voice-stt";
import { clampSpeechText, plainSpeechText, spokenLanguageFor } from "./voice-tts";

const pad = (bytes: number[]) => Uint8Array.from([...bytes, ...new Array(24).fill(0)]);

describe("audio formatini fayl belgisidan aniqlash", () => {
  test("Telegram ovozi (OggS) taniladi", () => {
    expect(sniffAudioKind(pad([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02]))).toBe("ogg");
  });

  test("Chrome/Firefox yozuvi (EBML) taniladi", () => {
    expect(sniffAudioKind(pad([0x1a, 0x45, 0xdf, 0xa3, 0x01, 0x00]))).toBe("webm");
  });

  test("WAV faqat RIFF + WAVE bilan kelganda taniladi", () => {
    expect(sniffAudioKind(Uint8Array.from(Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ")))).toBe(
      "wav",
    );
    expect(sniffAudioKind(Uint8Array.from(Buffer.from("RIFF\x24\x00\x00\x00AVI fmt ")))).toBe(null);
  });

  test("MP3 ID3 tagi va kadr sinxroni bo'yicha taniladi", () => {
    expect(sniffAudioKind(pad([0x49, 0x44, 0x33, 0x04, 0x00]))).toBe("mp3");
    expect(sniffAudioKind(pad([0xff, 0xfb, 0x90, 0x00]))).toBe("mp3");
  });

  test("Safari yozuvi (ftyp M4A) taniladi, video containeri tanilmaydi", () => {
    expect(
      sniffAudioKind(Uint8Array.from(Buffer.from("\x00\x00\x00 ftypM4A \x00\x00\x00\x00"))),
    ).toBe("m4a");
    expect(
      sniffAudioKind(Uint8Array.from(Buffer.from("\x00\x00\x00 ftypisom\x00\x00\x00\x00"))),
    ).toBe(null);
  });

  test("rasm va bo'sh fayl rad etiladi", () => {
    expect(
      sniffAudioKind(Uint8Array.from(Buffer.from("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"))),
    ).toBe(null);
    expect(sniffAudioKind(new Uint8Array(0))).toBe(null);
    expect(sniffAudioKind(null)).toBe(null);
    expect(sniffAudioKind(Uint8Array.from([1, 2, 3]))).toBe(null);
  });

  test("har bir format Gemini yuboradigan MIME'ga ega", () => {
    expect(Object.values(AUDIO_MIME).every((mime) => mime.startsWith("audio/"))).toBe(true);
    expect(AUDIO_MIME.ogg).toBe("audio/ogg");
  });
});

describe("STT kaliti", () => {
  test("GEMINI_API_KEY bo'lmasa sabab bilan rad etiladi", () => {
    const result = resolveStt({});
    expect(result.configured).toBe(false);
    expect(result.reason).toContain("GEMINI_API_KEY");
    expect(resolveStt({ GEMINI_API_KEY: "   " }).configured).toBe(false);
  });

  test("kalit bo'lsa navbat ishlaydigan modellardan olinadi, env birinchi bo'ladi", () => {
    // Bu kalitda `gemini-3.5-flash` har bir so'rovda 429 qaytaradi (26.12-da
    // o'lchangan) — shuning uchun default «lite» qatori va zaxira ro'yxati.
    expect(resolveStt({ GEMINI_API_KEY: "k" })).toEqual({ configured: true, models: STT_MODELS });
    expect(STT_MODELS).not.toContain("gemini-3.5-flash");
    expect(STT_MODELS.every((model) => model.includes("lite") || model.includes("transcribe"))).toBe(
      true,
    );
    const pinned = resolveStt({ GEMINI_API_KEY: "k", GEMINI_STT_MODEL: "gemini-2.5-pro" });
    expect(pinned.models[0]).toBe("gemini-2.5-pro");
    // Env'dagi model ishlamasa ham yozuv o'qilishi kerak: zaxira qoladi.
    expect(pinned.models.length).toBeGreaterThan(1);
    expect(resolveStt({})).toEqual({ configured: false, models: [], reason: expect.any(String) });
  });

  test("model nomi URL'ga kodlanib qo'yiladi", () => {
    expect(sttEndpoint("gemini-3.5-flash-lite")).toContain(":generateContent");
    expect(sttEndpoint("a/b")).not.toContain("a/b");
  });
});

describe("so'rov shakli", () => {
  const payload = sttRequestPayload({ base64: "QUJD", mime: "audio/ogg" });

  test("audio inline_data orqali, MIME e'lon qilinganidek boradi", () => {
    const parts = payload.contents[0].parts;
    expect(parts[1].inline_data).toEqual({ mime_type: "audio/ogg", data: "QUJD" });
  });

  test("harorat nol: bir xil yozuv — bir xil matn", () => {
    expect(payload.generationConfig.temperature).toBe(0);
    expect(
      sttRequestPayload({ base64: "x", mime: "audio/wav", temperature: 0.4 }).generationConfig
        .temperature,
    ).toBe(0.4);
  });

  test("buyruq tarjima va o'ylab topishni taqiqlaydi", () => {
    const prompt = sttPrompt();
    expect(prompt).toContain("tarjima qilmang");
    expect(prompt).toContain("o'ylab topmang");
    expect(prompt).toContain("qoraqalpoq");
  });
});

describe("Gemini javobidan matn olish", () => {
  test("bo'laklar birlashtiriladi", () => {
    expect(
      parseSttText({
        candidates: [{ content: { parts: [{ text: "Bugungi" }, { text: "savdo" }] } }],
      }),
    ).toBe("Bugungi savdo");
  });

  test("javob bo'lmasa yoki bloklangan bo'lsa bo'sh qator", () => {
    expect(parseSttText({})).toBe("");
    expect(parseSttText(null)).toBe("");
    expect(parseSttText({ candidates: [{ content: {} }] })).toBe("");
    expect(parseSttText({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] })).toBe("");
  });
});

describe("transkripsiyani tozalash", () => {
  test("qo'shtirnoq, prefiks va ortiqcha bo'shliqlar olinadi", () => {
    expect(cleanTranscript('  "Bugun   qancha\n savdo?"  ')).toBe("Bugun qancha savdo?");
    expect(cleanTranscript("Javob: qoldiq kam")).toBe("qoldiq kam");
  });

  test("uzun yozuv savol chegarasida kesiladi", () => {
    expect(cleanTranscript("a".repeat(900)).length).toBe(TRANSCRIPT_MAX_CHARS);
    expect(TRANSCRIPT_MAX_CHARS).toBeLessThanOrEqual(500);
  });

  test("bo'sh javob bo'sh qator bo'lib qoladi (narsa to'qilmaydi)", () => {
    expect(cleanTranscript("   ")).toBe("");
    expect(cleanTranscript("«»")).toBe("");
  });
});

describe("xato matnlari foydalanuvchi tilida", () => {
  test("kalit va format xatolari alohida, texnik detallar yo'q", () => {
    expect(sttErrorMessage(401)).toBe(STT_UNAVAILABLE);
    expect(sttErrorMessage(403)).toBe(STT_UNAVAILABLE);
    expect(sttErrorMessage(400)).toContain("formati");
    expect(sttErrorMessage(429)).toContain("soniya");
    expect(sttErrorMessage(503)).toContain("vaqtinchalik");
    expect(STT_EMPTY.length).toBeGreaterThan(5);
    expect(STT_UNAVAILABLE).not.toMatch(/Gemini|generativelanguage|api/i);
  });
});

describe("chegara va ovozga tayyorlash", () => {
  test(" hajm chegarasi 1 MB, vaqt chegarasi 90 sekund", () => {
    expect(STT_MAX_BYTES).toBe(1024 * 1024);
    expect(STT_MAX_SECONDS).toBe(90);
    expect(formatVoiceSeconds(12.7)).toBe("13");
    expect(formatVoiceSeconds(999)).toBe(String(STT_MAX_SECONDS));
    expect(formatVoiceSeconds(Number.NaN)).toBe("0");
  });

  test("markdown va emoji o'qiladigan matndan tashqarida qoladi", () => {
    expect(plainSpeechText("**Bugun** `1200` so'm")).toBe("Bugun 1200 so'm");
    expect(plainSpeechText("[hisobot](https://x.uz)")).toBe("hisobot");
    expect(plainSpeechText("Birinchi satr\nIkkinchi satr")).toBe("Birinchi satr. Ikkinchi satr");
  });

  test("uzun javob gap chegarasida kesiladi, so'z o'rmaydi", () => {
    const long = `${"Javob matni. ".repeat(120)}Oxirgi gap.`;
    const cut = clampSpeechText(long, 200);
    expect(cut.length).toBeLessThanOrEqual(200);
    expect(cut.endsWith(".") || cut.endsWith("matni")).toBe(true);
    expect(cut).not.toMatch(/\s\S{1,3}$/);
  });

  test("qisqa matn o'zgarmaydi", () => {
    expect(clampSpeechText("Bugun 3 savdo.")).toBe("Bugun 3 savdo.");
  });

  test("qoraqalpoqcha o'zbek ovozi bilan o'qiladi, ruscha — rus", () => {
    expect(spokenLanguageFor("kaa")).toBe("uz");
    expect(spokenLanguageFor("uz")).toBe("uz");
    expect(spokenLanguageFor("ru-RU")).toBe("ru");
    expect(spokenLanguageFor(undefined)).toBe("uz");
  });
});
