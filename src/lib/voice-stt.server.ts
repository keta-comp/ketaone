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
  let response: Response;
  try {
    response = await fetch(sttEndpoint(resolution.model), {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(
        sttRequestPayload({
          base64: Buffer.from(bytes).toString("base64"),
          mime: AUDIO_MIME[kind],
        }),
      ),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    console.error("[stt] network failure", error instanceof Error ? error.name : String(error));
    return { ok: false, error: sttErrorMessage(599), reason: "gateway" };
  }

  if (!response.ok) {
    console.error("[stt] rejected", response.status);
    return { ok: false, error: sttErrorMessage(response.status), reason: "gateway" };
  }

  const payload = await response.json().catch(() => null);
  const text = cleanTranscript(parseSttText(payload));
  if (!text) return EMPTY;
  return { ok: true, text, kind };
}
