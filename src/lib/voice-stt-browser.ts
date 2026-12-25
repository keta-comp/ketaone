/**
 * Brauzerning o'zi biladigan ovoz tanib olish (Web Speech API) — server kaliti
 * va to'lov talab qilmaydigan STT yo'li.
 *
 * Nega kerak: Gemini kaliti bo'lmasa mikrofon tugmasi yashiriladi — Android
 * telefonlarda (Chrome) mutlaqo bepul ishlashi mumkin bo'lgan yo'l bo'sh qoladi.
 * Bu qatlam shu yo'lni ochadi: tanib olish brauzerda bo'ladi, serverga faqat
 * matn ketadi, audio yuborilmaydi.
 *
 * Cheklovi: iOS Safari qo'llab-quvvatlamaydi. Chrome esa Google serverlaridan
 * foydalanadi — shuning uchun "hech qayerga chiqmaydi" demaymiz; biz faqat
 * matnni olamiz va uni saqlamaymiz.
 */

export const BROWSER_STT_MAX_SECONDS = 45;
export const BROWSER_STT_EMPTY = "Hech narsa eshitilmadi — qayta aytib ko'ring.";

const BROWSER_STT_LOCALES: Record<string, string> = {
  uz: "uz-UZ",
  kaa: "uz-UZ",
  ru: "ru-RU",
  en: "en-GB",
};

interface SpeechAlternative {
  transcript?: string;
}

interface SpeechResult {
  isFinal?: boolean;
  0?: SpeechAlternative;
}

interface SpeechEventLike {
  results?: ArrayLike<SpeechResult | undefined>;
}

interface SpeechErrorLike {
  error?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechEventLike) => void) | null;
  onerror: ((event: SpeechErrorLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

/** Qurilma ro'yxatidan yuramiz — Safari'da bu funksiya umuman yo'q. */
export function browserSttSupported(): boolean {
  if (typeof window === "undefined") return false;
  const scope = window as SpeechWindow;
  return Boolean(scope.SpeechRecognition ?? scope.webkitSpeechRecognition);
}

export function browserSttLocale(lang: string | undefined): string {
  const key = (lang ?? "uz").toLowerCase().split(/[-_]/)[0] ?? "uz";
  return BROWSER_STT_LOCALES[key] ?? "uz-UZ";
}

/**
 * Oqib kelayotgan natijalarni yig'adi: faqat `isFinal` qatorlari saqlanadi,
 * oraliq natija ekranda ko'rsatiladi — tuzatilishi mumkin.
 */
export function collectSpeechText(event: SpeechEventLike | null | undefined): string {
  if (!event?.results) return "";
  const parts: string[] = [];
  for (let index = 0; index < event.results.length; index += 1) {
    const result = event.results[index];
    const transcript = (result?.[0]?.transcript ?? "").trim();
    if (!transcript || !result?.isFinal) continue;
    parts.push(transcript);
  }
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/** Eng oxirgi (oraliq bo'lishi mumkin) qator — ekranda ko'rsatish uchun. */
export function latestSpeechText(event: SpeechEventLike | null | undefined): string {
  const results = event?.results;
  if (!results || !results.length) return "";
  return (results[results.length - 1]?.[0]?.transcript ?? "").trim();
}

/**
 * Xalq tiliga aylantiramiz: texnik atama foydalanuvchiga kerak emas.
 * `name` ikki xil keladi — tanib olish xatosi kodi (`no-speech`) va
 * DOMException nomi (`NotAllowedError`), shuning uchun bir xil ko'rinishga
 * keltiramiz.
 */
export function browserSttErrorMessage(name: string | undefined): string {
  const key = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/error$/, "");
  if (key === "notallowed" || key === "security" || key === "servicenotallowed") {
    return "Mikrofonga ruxsat berilmagan — brauzer sozlamalaridan ruxsat bering.";
  }
  if (key === "nospeech" || key === "nomatch") return BROWSER_STT_EMPTY;
  if (key === "notfound" || key === "devicesnotfound") {
    return "Mikrofon topilmadi — qurilma ulanganini tekshiring.";
  }
  if (key === "notreadable" || key === "overconstrained") {
    return "Mikrofon band — boshqa ilova ishlatayotgan bo'lishi mumkin.";
  }
  if (key === "audiocapture") {
    return "Mikrofon ishlamayapti — brauzerni qayta ochib urinib ko'ring.";
  }
  if (key === "network") return "Internet yo'q — ulanib turganda ishlaydi. Matn bilan yozing.";
  if (key === "aborted") return "";
  return "Ovoz tanib olinmadi — qayta urinib ko'ring.";
}

export interface BrowserSpeechHandle {
  /** Tinglash to'xtatiladi, yig'ilgan matn qaytariladi. */
  stop: () => void;
  /** Bekor qilinadi — matn kerak emas. */
  cancel: () => void;
  result: Promise<{ text: string; error: string }>;
}

/**
 * Bitta savol uchun tinglash. Uzoq jimlikda tanib olish o'zi tugaydi, chegara-
 * dan oshsa esa biz to'xtatamiz — mikrofon ochiq qolmasligi kerak.
 */
export function startBrowserSpeech(input: {
  lang: string | undefined;
  maxSeconds?: number;
  onInterim?: (text: string) => void;
}): BrowserSpeechHandle | null {
  if (typeof window === "undefined") return null;
  const scope = window as SpeechWindow;
  const Ctor = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  if (!Ctor) return null;

  const recognition = new Ctor();
  recognition.lang = browserSttLocale(input.lang);
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalText = "";
  let failure = "";
  let settled = false;
  let resolvePromise: ((value: { text: string; error: string }) => void) | null = null;

  const finish = () => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    resolvePromise?.({ text: finalText.trim(), error: failure });
  };

  const seconds = Math.max(5, Math.min(BROWSER_STT_MAX_SECONDS, input.maxSeconds ?? 30));
  const timer = setTimeout(() => recognition.stop(), seconds * 1000);

  recognition.onresult = (event) => {
    const interim = latestSpeechText(event);
    if (interim) input.onInterim?.(interim);
    const done = collectSpeechText(event);
    if (done) finalText = finalText ? `${finalText} ${done}` : done;
  };
  recognition.onerror = (event) => {
    failure = browserSttErrorMessage(event?.error);
    // Xatodan keyin `onend` kelmasa ham panel «tahlil qilinmoqda»da qolib
    // ketmasligi kerak — yig'ilgan bo'lsa shu matn jo'natiladi.
    setTimeout(finish, 1500);
  };
  recognition.onend = finish;

  try {
    recognition.start();
  } catch (error) {
    clearTimeout(timer);
    return {
      stop: () => {},
      cancel: () => {},
      result: Promise.resolve({
        text: "",
        error:
          error instanceof Error
            ? browserSttErrorMessage(error.name.toLowerCase())
            : "Tinglashni bo'lib bo'lmadi.",
      }),
    };
  }

  return {
    stop: () => recognition.stop(),
    cancel: () => {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.abort();
      finalText = "";
      failure = "";
      finish();
    },
    result: new Promise((resolve) => {
      resolvePromise = resolve;
    }),
  };
}
