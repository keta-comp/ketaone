import { runtimeEnv } from "./runtime-env";

/**
 * Ovoz → matn (STT) sof qatlami.
 *
 * Nega Gemini: OpenRouter va Lovable gateway'i audio kiritishni qabul qilmaydi,
 * Azure REST esa faqat WAV/PCM kutadi — brauzer MediaRecorder'i webm/opus,
 * Telegram esa ogg/opus beradi. Gemini uchala formatni ham bir xil ishlatadi.
 *
 * Bu fayl tarmoqqa chirmaydi (`voice-stt.server.ts` chaqiradi), shuning uchun
 * har bir qadam — format belgisi, limit, javob ajratish — test bilan berkitleledi.
 */

/** Bir yozib olish uchun eng ko'p hajm: ~60 sekundlik opus ~480 KB, xavfsiz chegara 1 MB. */
export const STT_MAX_BYTES = 1024 * 1024;
/** Shundan keyingi ovoz matnga aylantirilmaydi (brauzer ham avtomatik to'xtaydi). */
export const STT_MAX_SECONDS = 90;
/** `askBusinessAssistant` savolida ham shu uzunlik chegarasi bor. */
export const TRANSCRIPT_MAX_CHARS = 500;

export const STT_UNAVAILABLE =
  "Ovozni matnga aylantirish sozlanmagan — administratorga murojaat qiling yoki matn bilan yozing.";
export const STT_EMPTY = "Ovozda so‘z eshitilmadi. Qayta urinib ko‘ring.";

export type AudioKind = "ogg" | "webm" | "mp3" | "wav" | "m4a";

/** Gemini qabul qiluvchi MIME turlari — format belgisidan olinadi, e'lon qilinganidan emas. */
export const AUDIO_MIME: Record<AudioKind, string> = {
  ogg: "audio/ogg",
  webm: "audio/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
};

/**
 * `gemini-2.5-flash` yangi kalitlarga berilmaydi: Google 404 qaytaradi
 * («no longer available to new users»), natijada ovozli savol javobsiz qoladi.
 * Shuning uchun audio bilan ishlaydigan yangi avlod modeli — tekshirilgan:
 * o'zbek tilidagi yozuvni to'g'ri matnga aylantiradi.
 */
const DEFAULT_STT_MODEL = "gemini-3.5-flash";

function startsWith(bytes: Uint8Array, signature: number[], at = 0): boolean {
  if (bytes.length < at + signature.length) return false;
  return signature.every((value, index) => bytes[at + index] === value);
}

function asciiAt(bytes: Uint8Array, at: number, length: number): string {
  if (bytes.length < at + length) return "";
  let out = "";
  for (let i = 0; i < length; i += 1) out += String.fromCharCode(bytes[at + i] ?? 0);
  return out;
}

/**
 * Faylning haqiqiy turi. `declared` ishonmaymiz: e'lon qilingan contentType
 * almashtirib yuborilishi yoki brauzerda bo'sh kelishi mumkin.
 */
export function sniffAudioKind(bytes: Uint8Array | null | undefined): AudioKind | null {
  if (!bytes || bytes.length < 12) return null;
  if (startsWith(bytes, [0x4f, 0x67, 0x67, 0x53])) return "ogg"; // "OggS" — Telegram ovozi
  if (startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return "webm"; // EBML — Chrome/Firefox
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && asciiAt(bytes, 8, 4) === "WAVE") return "wav";
  if (startsWith(bytes, [0x49, 0x44, 0x33])) return "mp3"; // "ID3"
  if (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0) return "mp3"; // MP3 kadr sinxroni
  if (asciiAt(bytes, 4, 4) === "ftyp") {
    const brand = asciiAt(bytes, 8, 4).toLowerCase().replace(/\s/g, "");
    if (brand.startsWith("m4a") || brand.startsWith("mp4") || brand === "aac") return "m4a";
    return null;
  }
  return null;
}

export type SttResolution =
  { configured: true; model: string } | { configured: false; model: null; reason: string };

/** GEMINI_API_KEY bo'lmasa ovozli rejim umuman taklif qilinmaydi — yashirin, xatosiz. */
export function resolveStt(env: Record<string, string | undefined> = runtimeEnv()): SttResolution {
  const key = (env["GEMINI_API_KEY"] ?? "").trim();
  if (!key) {
    return {
      configured: false,
      model: null,
      reason: "Ovoz uchun GEMINI_API_KEY sozlanmagan — matnli yordamchi ishlayveradi.",
    };
  }
  const model = (env["GEMINI_STT_MODEL"] ?? "").trim() || DEFAULT_STT_MODEL;
  return { configured: true, model };
}

export function sttEndpoint(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

/**
 * Transkripsiya buyrug'i. Tarjima va «to'g'rilash» ta'qiylanadi: aks holda
 * model eshitmagan raqamni yozib, yordamchini ham aldaydi.
 */
export function sttPrompt(): string {
  return [
    "Bu audio yozuvni so'zma-so'z matnga aylantiring.",
    "Til: o'zbek, qoraqalpoq yoki rus — qaysi tilda gapirilsa shu tilda yozing, tarjima qilmang.",
    "Izoh, sarlavha, tashxi va qo'shtirnoq qo'shmang. Eshitilmagan so'zni o'ylab topmang.",
    "Audio'da so'z bo'lmasa yoki tushunarsiz bo'lsa, faqat bo'sh javob qaytaring.",
  ].join(" ");
}

export function sttRequestPayload(input: {
  base64: string;
  mime: string;
  temperature?: number;
}): Record<string, unknown> {
  return {
    contents: [
      {
        role: "user",
        parts: [
          { text: sttPrompt() },
          { inline_data: { mime_type: input.mime, data: input.base64 } },
        ],
      },
    ],
    generationConfig: {
      // Sanab-o'tiradigan joy emas: bir xil yozuv bir xil matn bo'lishi kerak.
      temperature: input.temperature ?? 0,
      maxOutputTokens: 300,
      candidateCount: 1,
    },
  };
}

/** Gemini javobidagi matnni yig'adi — xavfsizlik bloki bo'lsa bo'sh qator. */
export function parseSttText(payload: unknown): string {
  const value = payload as {
    candidates?: { content?: { parts?: unknown }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
  } | null;
  if (value?.promptFeedback?.blockReason) return "";
  const parts = value?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) => {
      const text = (part as { text?: unknown })?.text;
      return typeof text === "string" ? text : "";
    })
    .join(" ")
    .trim();
}

/** Model ba'zan qo'shtirnoq va yangi qator qo'shadi — savolga kirishdan oldin tozalanadi. */
export function cleanTranscript(raw: string): string {
  const collapsed = (raw ?? "").replace(/\s+/g, " ").trim();
  const unwrapped = collapsed
    .replace(/^["«»'`]+|["«»'`]+$/g, "")
    .replace(/^(javob|matn|transkripsiya)\s*[:\-–]\s*/i, "")
    .trim();
  return unwrapped.slice(0, TRANSCRIPT_MAX_CHARS);
}

/** Gateway xatolarini foydalanuvchi tiliga tarjima qiladi — kalit matni chiqmaydi. */
export function sttErrorMessage(status: number): string {
  if (status === 400) return "Ovoz formati qabul qilinmadi — qayta yozib urinib ko‘ring.";
  if (status === 401 || status === 403) return STT_UNAVAILABLE;
  // 404 — model kalitga berilmagan. Foydalanuvchi buni tuzata olmaydi,
  // shuning uchun administratorga manzil ko'rsatiladi.
  if (status === 404)
    return "Ovoz xizmatida model mavjud emas — GEMINI_STT_MODEL ni tekshirib, administratorga xabar bering.";
  if (status === 429)
    return "Ovozni qayta ishlash navbatda — bir necha soniyadan keyin urinib ko‘ring.";
  if (status >= 500)
    return "Ovoz xizmati vaqtinchalik ishlamayapti — birozdan keyin qayta urinib ko‘ring.";
  return "Ovozni matnga aylantirib bo‘lmadi.";
}

export function formatVoiceSeconds(seconds: number): string {
  const whole = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return whole > STT_MAX_SECONDS ? `${STT_MAX_SECONDS}` : `${whole}`;
}
