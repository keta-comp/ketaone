/**
 * Javobni ovoz bilan o'qish (brauzer).
 *
 * Serverda TTS kaliti bo'lsa MP3 keladi — shu eshitiladi. Kalit bo'lmasa
 * brauzerning o'z `speechSynthesis`iga o'tamiz: javob baribir ovozli bo'ladi,
 * faqat ohang oddiyroq. Ikkinchi kanal ishlamasa — matn o'qiladi, xato chiqmaydi.
 */
import { clampSpeechText } from "./voice-tts";

export function browserSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

const SPEECH_LOCALES: Record<string, string> = {
  uz: "uz-UZ",
  kaa: "uz-UZ",
  ru: "ru-RU",
  en: "en-GB",
};

export function speechLocaleFor(lang: string | undefined): string {
  const key = (lang ?? "uz").toLowerCase().split(/[-_]/)[0] ?? "uz";
  return SPEECH_LOCALES[key] ?? "uz-UZ";
}

/** Matnni o'qib beradi. Ovoz bo'lmasa ham urinamiz — ba'zi brauzerlar default'ni ishlatadi. */
export function speakInBrowser(text: string, lang: string | undefined): boolean {
  if (!browserSpeechSupported()) return false;
  const speech = clampSpeechText(text);
  if (!speech) return false;
  const locale = speechLocaleFor(lang);
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(speech);
    utterance.lang = locale;
    utterance.rate = 0.95;
    const voice = window.speechSynthesis
      .getVoices()
      .find((item) => (item.lang ?? "").toLowerCase().startsWith(locale.slice(0, 2).toLowerCase()));
    if (voice) utterance.voice = voice;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch (error) {
    console.error("[voice-speak] speechSynthesis", error);
    return false;
  }
}

export function stopSpeaking(): void {
  if (!browserSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Bekor qilib bo'lmasa — qisqa javob o'qilib bo'ladi.
  }
}

/** Server TTS'idan kelgan MP3'ni eshitish. Boshqa ovoz chalmasin — avval bekor qilamiz. */
export async function playBase64Audio(base64: string, mime: string): Promise<boolean> {
  if (!base64 || typeof Audio === "undefined") return false;
  try {
    stopSpeaking();
    const audio = new Audio(`data:${mime};base64,${base64}`);
    await audio.play();
    return true;
  } catch (error) {
    console.error("[voice-speak] audio playback", error);
    return false;
  }
}
