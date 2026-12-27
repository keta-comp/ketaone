/**
 * Ovoz → matn: tarmoq qatlami.
 *
 * Transkripsiya matni logga chiqarilmaydi — foydalanuvchining ovozli savoli
 * xuddi parol kabi shaxsiy ma'lumot. Xatoda faqat HTTP holati qoladi.
 */
import {
  AUDIO_MIME,
  STT_EMPTY,
  STT_MAX_BYTES,
  STT_UNAVAILABLE,
  cleanTranscript,
  parseSttText,
  resolveStt,
  sniffAudioKind,
  sttEndpoint,
  sttErrorMessage,
  sttRequestPayload,
  type AudioKind,
} from "./voice-stt";
import { readEnv } from "./runtime-env";

export type TranscriptResult =
  | { ok: true; text: string; kind: AudioKind }
  | { ok: false; error: string; reason?: "unconfigured" | "format" | "empty" | "gateway" };

const EMPTY: TranscriptResult = { ok: false, error: STT_EMPTY, reason: "empty" };

/**
 * Bitta modelga beriladigan vaqt. O'rtacha transkripsiya 1-2 soniya (o'lchangan),
 * 12 soniya — sekin tarmoq uchun ham yetarli. Uch model urinilsa ham jami
 * ~36 soniyadan oshmaydi, mikrofon esa shu orada band bo'lmaydi.
 */
const STT_TIMEOUT_MS = 12_000;

/**
 * Navbat/5xx rad etilsa keyingi modelga o'tamiz: ular turli kvota hisoblarida
 * yuradi. 400/401/403 esa modelga bog'liq emas — payload yoki kalit xato,
 * takrorlash vaqt o'g'irlaydi.
 */
function canTryAnotherModel(status: number): boolean {
  return status === 404 || status === 429 || status >= 500;
}

export function sttConfigured(): boolean {
  return resolveStt().configured;
}

/** Brauzerden base64 bo'lib kelgan yozuvni matnga aylantiradi. */
export async function transcribeAudioBase64(base64: string): Promise<TranscriptResult> {
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(Buffer.from(base64, "base64"));
  } catch {
    return { ok: false, error: STT_EMPTY, reason: "format" };
  }
  return transcribeAudioBytes(bytes);
}

export async function transcribeAudioBytes(bytes: Uint8Array): Promise<TranscriptResult> {
  if (!bytes || bytes.length === 0) return { ok: false, error: STT_EMPTY, reason: "format" };
  if (bytes.length > STT_MAX_BYTES) {
    return {
      ok: false,
      error: "Ovoz juda uzun yoki katta — 60 soniyagacha yozib yuboring.",
      reason: "format",
    };
  }

  const kind = sniffAudioKind(bytes);
  if (!kind)
    return {
      ok: false,
      error: "Bu fayl audio emas — mikrofondan yozib urinib ko‘ring.",
      reason: "format",
    };

  const resolution = resolveStt();
  if (!resolution.configured) return { ok: false, error: STT_UNAVAILABLE, reason: "unconfigured" };

  const key = readEnv("GEMINI_API_KEY");
  const base64 = Buffer.from(bytes).toString("base64");
  let lastError = sttErrorMessage(599);

  for (const model of resolution.models) {
    const startedAt = Date.now();
    let status = 599;
    let payload: unknown = null;
    try {
      const response = await fetch(sttEndpoint(model), {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(sttRequestPayload({ base64, mime: AUDIO_MIME[kind] })),
        signal: AbortSignal.timeout(STT_TIMEOUT_MS),
      });
      status = response.status;
      if (response.ok) payload = await response.json().catch(() => null);
    } catch (error) {
      // Timeout/abo'l — model ishlamadi degani emas, lekin kutishni
      // cho'zmaslik uchun keyinursiga o'tamiz.
      status = 599;
      console.error("[stt] network failure", model, error instanceof Error ? error.name : String(error));
    }

    if (status === 200) {
      console.log(`[stt] ${model} ${Date.now() - startedAt}ms`);
      const read = cleanTranscript(parseSttText(payload));
      // Model javob berdi-u so'z eshitilmadi: buni boshqa model ham
      // o'zgartirmaydi — foydalanuvchi qayta yozadi.
      if (!read) return EMPTY;
      return { ok: true, text: read, kind };
    }

    console.error("[stt] rejected", model, status);
    if (!canTryAnotherModel(status)) return { ok: false, error: sttErrorMessage(status), reason: "gateway" };
    lastError = sttErrorMessage(status);
  }

  return { ok: false, error: lastError, reason: "gateway" };
}
