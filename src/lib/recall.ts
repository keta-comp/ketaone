/**
 * Qayta kelish (recall) qoidalari — sof hisob, bazaga tegmaydi, shuning uchun
 * testlarda to'liq qoplanadi. Yuborish tarafi `recall.server.ts`.
 *
 * Manba — tibbiy CRM yozuvidagi «Qayta ko'rik sanasi» maydoni (klinika: «Ko'rik
 * va tashxis», stomatologiya: «Davolash»). Sana kelganda eslatma bemonga
 * Telegram orqali, unga yetib bo'lmasa qabulxonagi ro'yxat ko'rinishida ketadi.
 */
import { DEFAULT_BUSINESS_TZ } from "./booking";
import { asData } from "./reminders";

/** Shifokor/bemor qayta kelishi belgilangan sana maydoni. */
export const RECALL_DATE_FIELD = "qayta_korik";
/** Bemorga bog'lash maydoni; relation bo'lsa identifikatori `{kalit}_id`da turadi. */
export const RECALL_PATIENT_FIELD = "bemor";
/** Sana kelgan kundan boshlab shuncha kun eslatamiz — skaner uzilib qolsa ham bemor unutilmaydi. */
export const RECALL_LATE_DAYS = 7;
/** Ish ekrani ro'yxati shuncha kunlik kechikishgacha ko'rsatadi (eski yozuvlar chiqa oladi). */
export const RECALL_LOOKBACK_DAYS = 30;
/** Bir skanerda ko'rib chiqiladigan yozuvlar soni. */
export const RECALL_SCAN_LIMIT = 500;
/** Bemorni ertalabdan oldin va kechdan keyin bezovta qilmaymiz (biznes soat mintaqasi). */
export const RECALL_SEND_FROM_HOUR = 8;
export const RECALL_SEND_TO_HOUR = 20;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avgust",
  "sentabr",
  "oktabr",
  "noyabr",
  "dekabr",
];

export function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && ISO_DATE.test(value);
}

/** «YYYY-MM-DD» sanalar orasidagi kunlar. Yarim tuni aralashmasligi uchun UTC'da o'qiladi. */
export function dayDiff(fromKey: string, toKey: string): number {
  const from = Date.parse(`${fromKey}T00:00:00Z`);
  const to = Date.parse(`${toKey}T00:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return Number.NaN;
  return Math.round((to - from) / 86_400_000);
}

/** Biznes soat mintaqasidagi soat (0-23) — eslatma yuborish oynasi shundan ochiladi. */
export function localHour(now: Date, timeZone: string = DEFAULT_BUSINESS_TZ): number {
  const raw = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hour12: false }).format(now);
  const hour = Number(raw);
  return Number.isFinite(hour) ? hour % 24 : now.getUTCHours();
}

/** «2026-11-18» → «18-noyabr»: xabarda sana raqamli chalkashlik tug'dirmasin. */
export function formatRecallDate(dateKey: string): string {
  if (!isIsoDate(dateKey)) return dateKey;
  const [year, month, day] = dateKey.split("-");
  const label = MONTHS[Number(month) - 1];
  return label ? `${Number(day)}-${label} ${year}` : dateKey;
}

export type RecallInfo = {
  date: string | null;
  /** Bemorga bog'langan karta identifikatori; relation bo'lmasa null. */
  patientId: string | null;
  patientName: string;
};

/** Yozuvdan qayta kelish sanasi va bemorni o'qiydi (maydonlar `data` jsonb ichida). */
export function recallOf(data: unknown): RecallInfo {
  const source = asData(data);
  const rawDate = source[RECALL_DATE_FIELD];
  const rawId = source[`${RECALL_PATIENT_FIELD}_id`];
  const rawName = source[RECALL_PATIENT_FIELD];
  return {
    date: isIsoDate(rawDate) ? rawDate : null,
    patientId: typeof rawId === "string" && rawId ? rawId : null,
    patientName: typeof rawName === "string" ? rawName.trim() : "",
  };
}

/** Shu sana uchun eslatma allaqachon ketganmi (sana o'zgartirilsa qayta faollashadi). */
export function recallAlreadySent(data: unknown, dateKey: string): boolean {
  return asData(data)["recall_sent_for"] === dateKey;
}

/** `data` ustuniga eslatma belgisini qo'shadi — qolgan mitti maydonlar saqlanadi. */
export function withRecallMark(
  data: Record<string, unknown> | null | undefined,
  dateKey: string,
  sentAt: string,
): Record<string, unknown> {
  return { ...asData(data), recall_sent_for: dateKey, recall_sent_at: sentAt };
}

/** Eslatma yuboriladimi: sana kelgan yoki kechikkan, ammo hali yuborilmagan. */
export function recallDue(data: unknown, todayKey: string): boolean {
  const { date } = recallOf(data);
  if (!date || recallAlreadySent(data, date)) return false;
  const late = dayDiff(date, todayKey);
  return Number.isFinite(late) && late >= 0 && late <= RECALL_LATE_DAYS;
}

/** Yuborish oynasidamiz: bemorni tunu yarim tuni uyg'otmaymiz. */
export function recallSendWindowOpen(hour: number): boolean {
  return hour >= RECALL_SEND_FROM_HOUR && hour < RECALL_SEND_TO_HOUR;
}

/** Bemorga ketadigan xabar matni. Kiruvchi nomlar chaqiruvchi tomonda HTML'ga moslanadi. */
export function patientRecallText(clinicName: string, dateKey: string): string {
  return `🩺 ${clinicName} sizni qayta ko‘rikka kutmoqda.\n\nBelgilangan sana: ${formatRecallDate(
    dateKey,
  )}.\nQulay vaqtni yozing — qabulxona sizga joy tanlab qo‘yadi.`;
}

/** Qabulxonaga ketadigan ro'yxat: bemorga yetmagan yoki Telegrami bo'lmagan har bir yozuv. */
export function staffRecallText(lines: string[]): string {
  return `Eslatma: qayta kelishi kutilayotgan bemorlar (${lines.length})\n${lines.join("\n")}`;
}

export function staffRecallLine(dateKey: string, patientName: string): string {
  return `• ${formatRecallDate(dateKey)} — ${patientName || "Bemor"}`;
}
