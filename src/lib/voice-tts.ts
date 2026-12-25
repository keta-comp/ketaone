/**
 * Matn → ovoz (TTS) sof yordamchilari.
 *
 * Javobda markdown, ro'yxat va emoji bo'lishi mumkin — ularni o'qib bo'lmaydi.
 * Bundan tashqari Azure/ElevenLabs 1200 belgidan oshgan skriptni rad etadi,
 * shuning uchun matn gap chegarasida kesiladi (so'zning ortasidan emas).
 */

export const SPEECH_MAX_CHARS = 1100;

/** Markdown va emoji tozalash: o'qiladigan yozuvda faqat so'zlar qoladi. */
export function plainSpeechText(text: string): string {
  return (text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_#`>~]/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, ". ")
    .trim();
}

/** Belgilar sonini emas, gap chegarasini saqlaydi: 1100 belgi deb so'zni o'rmaydi. */
export function clampSpeechText(text: string, max = SPEECH_MAX_CHARS): string {
  const clean = plainSpeechText(text);
  if (clean.length <= max) return clean;
  const head = clean.slice(0, max);
  const boundary = Math.max(
    head.lastIndexOf(". "),
    head.lastIndexOf("! "),
    head.lastIndexOf("? "),
    max - 120,
  );
  return clean.slice(0, boundary + 1).trim();
}

/** Qoraqalpoqcha Azure/ElevenLabs'da yo'q — o'zbek ovozi bilan o'qiladi (TTS rejasi shu). */
export function spokenLanguageFor(lang: string | undefined): "uz" | "ru" {
  const value = (lang ?? "").toLowerCase();
  return value.startsWith("ru") ? "ru" : "uz";
}
