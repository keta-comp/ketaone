/**
 * AI Operator — provider imkoniyatlari (sof reestr, testlanadi).
 *
 * Bu fayl "nima ishlashini" yozib qo'yish uchun emas, aldamchi va'dani
 * to'xtatish uchun bor: har bir band 2026-11-21 kuni provider hujjatidan
 * tekshirilgan. Provider kalitlari bo'lmasa modul qo'ng'iroq qilmaydi va
 * sahifa aynan shuni ko'rsatadi.
 *
 * Asosiy topilma: telefon providerlarining o'z TTS'i o'zbek tilini
 * QOLLAMAYDI (Twilio <Say> va Plivo <Speak> tillari ro'yxatida uz/kaa yo'q).
 * Shuning uchun ovoz bizning /api/public/ai-operator/audio endpoint orqali
 * beriladi va XML `<Play>` bilan o'qiladi.
 */
import type { OperatorLanguage } from "./ai-operator";

export interface TelephonyCapability {
  id: "plivo" | "twilio";
  label: string;
  /** +998 mobil raqamiga chiqish (outbound) — tarif tasdiqlangan. */
  outboundToUzbekistan: boolean;
  usdPerMinute: number;
  /** Uzbekistonda ishlaydigan mahalliy kelish raqami (DID). */
  localUzNumber: boolean;
  /** Provider'ning o'z TTS'i o'zbekcha. */
  nativeVoiceUzbek: boolean;
  envKeys: string[];
  note: string;
}

export const TELEPHONY_CAPABILITIES: TelephonyCapability[] = [
  {
    id: "plivo",
    label: "Plivo",
    outboundToUzbekistan: true,
    usdPerMinute: 0.1457,
    localUzNumber: false,
    nativeVoiceUzbek: false,
    envKeys: ["PLIVO_AUTH_ID", "PLIVO_AUTH_TOKEN", "PLIVO_FROM_NUMBER"],
    note: "+998 ga chiqish ishlaydi; kirish (inbound) qo'ng'iroq qo'llab-quvvatlanmaydi, O'zbekiston raqami sotilmaydi.",
  },
  {
    id: "twilio",
    label: "Twilio",
    outboundToUzbekistan: true,
    usdPerMinute: 0.1972,
    localUzNumber: false,
    nativeVoiceUzbek: false,
    envKeys: ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER"],
    note: "Mobil yo'nalish $0.1972/daq; mahalliy UZ raqami yo'q. O'z raqamingizdan chiqish 'Verified Caller ID' orqali tekshiriladi — u da'vo qilinmaydi.",
  },
];

export interface SpeechCapability {
  id: "azure" | "elevenlabs" | "twilio_say" | "plivo_speak";
  label: string;
  uzbek: boolean;
  karakalpak: boolean;
  detail: string;
}

export const TTS_CAPABILITIES: SpeechCapability[] = [
  {
    id: "azure",
    label: "Azure Speech",
    uzbek: true,
    karakalpak: false,
    detail: "uz-UZ ovozlari (Madina, Sardor) bor; qoraqalpoqcha til/tovush ro'yxatda yo'q.",
  },
  {
    id: "elevenlabs",
    label: "ElevenLabs",
    uzbek: true,
    karakalpak: false,
    detail: "O'zbekcha qo'llab-quvvatlanadi; qoraqalpoqcha til ro'yxatida yo'q.",
  },
  {
    id: "twilio_say",
    label: "Twilio <Say>",
    uzbek: false,
    karakalpak: false,
    detail: "Hujjatdagi til ro'yxatida uz/kaa yo'q — shuning uchun ovoz bizning audio endpoint orqali beriladi.",
  },
  {
    id: "plivo_speak",
    label: "Plivo <Speak>",
    uzbek: false,
    karakalpak: false,
    detail: "Til ro'yxati en/fr/de/es/pt bilan cheklangan — uz yo'q.",
  },
];

export const STT_CAPABILITIES: SpeechCapability[] = [
  {
    id: "azure",
    label: "Azure Speech (STT)",
    uzbek: true,
    karakalpak: false,
    detail: "uz-UZ tanib olish bor; qoraqalpoqcha yo'q.",
  },
  {
    id: "elevenlabs",
    label: "ElevenLabs Scribe",
    uzbek: false,
    karakalpak: false,
    detail: "O'zbek/kaa til ro'yxatida tasdiqlanmagan.",
  },
];

/**
 * Mijoz tiliga mos ovoz rejalashtirilgan tili. Qoraqalpoqcha skript
 * o'zbekcha ovozda o'qiladi — bu yechim emas, vaqtinchalik holat, shuning
 * uchun `warning` interfeysda ko'rinadi.
 */
export function voicePlanFor(
  language: OperatorLanguage,
): { spokenLanguage: "uz" | "ru"; warning: string } {
  if (language === "kaa") {
    return {
      spokenLanguage: "uz",
      warning: "KAA_TTS_MISSING",
    };
  }
  if (language === "uz") return { spokenLanguage: "uz", warning: "" };
  return { spokenLanguage: "ru", warning: "" };
}

/** Providerlar tasnifi — sahifadagi "nima sozlanishi kerak" ro'yxati shu yerdan. */
export function providerChecklist(): { id: string; label: string; missing: string[]; note: string }[] {
  return TELEPHONY_CAPABILITIES.map((provider) => ({
    id: provider.id,
    label: provider.label,
    missing: provider.envKeys,
    note: provider.note,
  }));
}

/* ---------------------------------- SMS ------------------------------------ */

export interface SmsCapability {
  id: "smsxabarnoma";
  label: string;
  /** +998 raqamlariga yetkazib berish. */
  outboundToUzbekistan: true;
  /** Mahalliy yuboruvchi (short code / biznes nomi) — shlyuz hisobidan chiqadi. */
  localSender: true;
  /** Qoraqalpoqcha matn (lotin) to'siqsiz. */
  karakalpakText: true;
  somsPerPart: number;
  apiMonthlyFeeUzs: number;
  /** Keladigan SMS ( mijoz javobi) — hujjatda yo'q. */
  inboundSms: boolean;
  envKeys: string[];
  note: string;
}

/**
 * smsxabarnoma.uz — 2026-11-21 kuni sayt hujjatidan tekshirilgan qiymatlar.
 * `inboundSms: false` muhim: mijoz SMS orqali "to'xtating" deb javob bera
 * olmaydi, shuning uchun rad etish interfeysdagi tugma orqali qo'yiladi.
 */
export const SMS_CAPABILITIES: SmsCapability[] = [
  {
    id: "smsxabarnoma",
    label: "smsxabarnoma.uz",
    outboundToUzbekistan: true,
    localSender: true,
    karakalpakText: true,
    somsPerPart: 60,
    apiMonthlyFeeUzs: 20000,
    inboundSms: false,
    envKeys: ["SMSXABARNOMA_API_KEY"],
    note: "60 so'm/qism, faqat yetkazilgan SMS haqisi (FAILED puli qaytadi), webhook status. Kalit uchun oyiga 20 000 so'm. Kiradigan SMS yo'q — mijoz javobini xodim qabul qiladi.",
  },
];

/** SMS bir murojaatning taxminiy narxi (so'm) — taqqoslash uchun interfeysda ko'rsatiladi. */
export function smsPricePerPartUzs(): number {
  return SMS_CAPABILITIES[0]?.somsPerPart ?? 0;
}
