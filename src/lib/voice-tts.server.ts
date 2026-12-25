/**
 * Javob matnini ovozga aylantirish — AI Operator TTS adapteri qayta ishlatiladi.
 *
 * Kalit sozlanmagan bo'lsa `null` qaytamiz: UI brauzerdagi `speechSynthesis`ga
 * o'tadi. Xato ovoz yuzasidan butun savolni buzmasligi kerak — javob matn bo'lib
 * baribir chiqadi.
 */
import { resolveSpeech } from "./ai-operator.tts.server";
import { clampSpeechText, spokenLanguageFor } from "./voice-tts";
import type { OperatorLanguage } from "./ai-operator";

export interface VoiceAnswerAudio {
  base64: string;
  contentType: string;
}

function languageFor(lang: string | undefined): OperatorLanguage {
  const value = (lang ?? "").toLowerCase();
  if (value.startsWith("kaa")) return "kaa";
  return spokenLanguageFor(value);
}

/** Kalit bormi — shu bo'yicha UI ovozli tugmani ko'rsatadi yoki yashiradi. */
export function ttsConfigured(): boolean {
  return resolveSpeech().configured;
}

export async function synthesizeAnswerAudio(
  answer: string,
  lang?: string,
): Promise<VoiceAnswerAudio | null> {
  const text = clampSpeechText(answer);
  if (!text) return null;
  try {
    const { synthesizeSpeech } = await import("./ai-operator.tts.server");
    if (!resolveSpeech().configured) return null;
    const result = await synthesizeSpeech(text, languageFor(lang));
    if (!result.ok || !result.bytes) return null;
    return {
      base64: Buffer.from(result.bytes).toString("base64"),
      contentType: result.contentType || "audio/mpeg",
    };
  } catch (error) {
    console.error(
      "[voice-tts] sintez rad etildi",
      error instanceof Error ? error.message : String(error),
    );
    return null;
  }
}
