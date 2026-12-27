/**
 * AI yordamchining savol qrollari — sof arifmetika qismi.
 *
 * Agent avval tayyor snapshot o'qiyotgan edi: «qaysi mijozlar qarzdor?» degan
 * savolga ismni aytib bo'lmardi, chunki snapshotda mijoz bo'yicha qarz yo'q edi.
 * Endi sanlarni o'zi chiqaradi, shuning uchun butun hisob-kitob shu yerda
 * turadi va bazaga tegilmaydi — har qural javobi testlanadi.
 *
 * Qarz ta'rifi bu yerda ham `payments.status = "pending"` + `due_date`
 * (AI Operator SMS kampaniyasi — `ai-operator.server.ts` — xuddi shu ta'rifni
 * ishlatadi). Ikkisi bir xil ta'rifdan chiqmasligi uchun `assistant-tools.test.ts`
 * shu qoidani qotirib qo'yadi.
 */
import { DEFAULT_BUSINESS_TZ } from "./booking";

export const NO_DATA_ANSWER = "Bu ma'lumotni aniqlash uchun yetarli ma'lumot mavjud emas.";

/**
 * Savol bugungi pul haqida bo'lishi mumkinmi?
 *
 * Bugungi sonlarni oldindan sanash bir nechta baza so'rovini oladi, shuning
 * uchun u faqat pul savollarida qilinadi. Ro'yxatda faqat ot so'zlar turadi:
 * «qancha» har qanday savolga to'g'ri keladi, «ombor» esa pul emas.
 * Uzbek, qaraqalpoq va ruscha yozuvlar qamtilgan.
 */
const MONEY_WORDS = [
  "savdo", "sawda", "sotuv", "tushum", "túsim", "túsım", "tabıs", "daromad", "pul", "xarajat",
  "shıǵın", "chiqim", "foyda", "paıda", "qarz", "qarız", "to'lov", "tolov", "kirim", "kassa",
  "hisobot", "so'm", "uzs",
  "выручка", "доход", "прибыль", "расход", "долг", "оплат", "касса", "отчёт", "денег",
];

export function asksMoney(text: string): boolean {
  const low = (text ?? "").toLowerCase();
  return MONEY_WORDS.some((word) => low.includes(word));
}

/**
 * Boshqa davr so'ralganda bugungi sanok keraksiz: u bir nechta baza so'rovini
 * oladi (jonli o'lchovda 3,6 soniya) va modelga «bugun» raqamlarini
 * chalg'ituvchi qator sifatida yuboradi.
 *
 * «haftalik», «oylik», «yilda» kabi yasalma so'zlar qism holda topiladi,
 * «oy» va «yil» esa alohida so'z bo'lsa — aks holda «qoyil», «to'yilgan»
 * kabi so'zlar ham davr deb o'qilardi.
 */
const PERIOD_STEMS = [
  "kecha",
  "o'tgan",
  "otgan",
  "hafta",
  "hepta",
  "oylik",
  "oyda",
  "oyga",
  "oyning",
  "oylar",
  "kvartal",
  "yillik",
  "yilda",
  "yiliga",
  "yillardan",
  "недел",
  "месяц",
  "квартал",
  "вчера",
  "прошл",
];
const PERIOD_WORDS = ["oy", "yil"];

export function asksOtherPeriod(text: string): boolean {
  const low = (text ?? "").toLowerCase();
  if (PERIOD_STEMS.some((stem) => low.includes(stem))) return true;
  return PERIOD_WORDS.some((word) =>
    new RegExp(`(^|[^\\p{L}])${word}([^\\p{L}]|$)`, "iu").test(low),
  );
}

/** Bir so'rovda 1 yildan uzoq oyni sanamaymiz — bazadan minglab qator tortib keladi. */
export const MAX_PERIOD_DAYS = 366;
export const DEBTOR_LIMIT = 25;
export const STOCK_LIST_LIMIT = 20;
export const APPOINTMENT_LIMIT = 60;
/** Qarzni sanash uchun tortiladigan eng ko'p to'lov qatori (jamoasi katta biznesda ham). */
export const PAYMENT_SCAN_LIMIT = 2000;
export const CUSTOMER_SEARCH_LIMIT = 8;
/** Xizmatlar ro'yxatida ko'rsatiladigan eng ko'p nom — jami son alohida sanaladi. */
export const SERVICE_PREVIEW_LIMIT = 8;

const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Model 0 yoki 100000 kun so'rasa — o'yin terazi ishlamasligi uchun chegaralanadi. */
export function clampDays(value: unknown, fallback = 30): number {
  const safeFallback = Math.min(Math.max(Math.floor(num(fallback)) || 1, 1), MAX_PERIOD_DAYS);
  const days = Math.floor(num(value));
  if (days < 1) return safeFallback;
  return Math.min(days, MAX_PERIOD_DAYS);
}

/** `days` kunlik oyning boshlanishi: 1 = bugungi yarim tun (UTC, `dayStart` bilan bir xil). */
export function windowStart(days: number, now = new Date()): Date {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (clampDays(days, 1) - 1));
  return start;
}

/** Biznes zonasidagi bugungi sana — `date` ustunlari shu ko'rinishda solishiladi. */
export function todayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_BUSINESS_TZ }).format(now);
}

/** Bir kunlik oynning chegarasi: `offsetDays` = 0 bugun, 1 ertaga, -1 kecha. */
export function dayWindow(offsetDays = 0, now = new Date()): { from: string; to: string } {
  const base = new Date(now);
  base.setUTCDate(base.getUTCDate() + Math.trunc(num(offsetDays)));
  const from = windowStart(1, base);
  const to = new Date(from);
  to.setUTCDate(to.getUTCDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

/** Qidiruv iborasi: vergul/qavs PostgREST `or()` sintaksisini buzadi, `%` esa niyatli emas. */
export function sanitizeSearchTerm(term: string): string {
  return term
    .replace(/[,()*%]/g, " ")
    .trim()
    .slice(0, 60);
}

/* ------------------------------- qarz ---------------------------------- */

export interface DebtPaymentRow {
  id: string;
  customer_id: string | null;
  amount: unknown;
  due_date: string | null;
}

export interface DebtEntry {
  customerId: string;
  amount: number;
  /** Eng eski muddat — huquqiy jihatdan eng muhimi va mijozga shu aytiladi. */
  dueDate: string;
  payments: number;
  overdue: boolean;
}

/**
 * Mijozga bitta qator: uchta muddati o'tgan to'lov uchun uch qarzdor chiqmaydi.
 * `due_date` bo'lmagan to'lov muddati kelgan hisoblanadi — qarz sanalmay qolmasin.
 */
export function groupDebts(rows: DebtPaymentRow[], today = todayKey()): DebtEntry[] {
  const byCustomer = new Map<string, DebtEntry>();
  for (const row of rows) {
    const customerId = row.customer_id;
    if (!customerId) continue;
    const dueDate = String(row.due_date ?? "");
    const entry = byCustomer.get(customerId) ?? {
      customerId,
      amount: 0,
      dueDate,
      payments: 0,
      overdue: false,
    };
    entry.amount += num(row.amount);
    entry.payments += 1;
    if (dueDate && (!entry.dueDate || dueDate < entry.dueDate)) entry.dueDate = dueDate;
    if (!dueDate || dueDate <= today) entry.overdue = true;
    byCustomer.set(customerId, entry);
  }
  return [...byCustomer.values()]
    .map((entry) => ({ ...entry, amount: Math.round(entry.amount * 100) / 100 }))
    .sort((a, b) => b.amount - a.amount);
}

/* ------------------------------ ombor ---------------------------------- */

export interface ProductStockRow {
  name: string;
  sku: string | null;
  stock_quantity: unknown;
  reserved_quantity: unknown;
  low_stock_threshold: unknown;
  cost_price: unknown;
  price: unknown;
}

export type StockState = "out" | "low" | "ok";

export function stockState(row: ProductStockRow): StockState {
  const available = num(row.stock_quantity) - num(row.reserved_quantity);
  if (available <= 0) return "out";
  return available <= num(row.low_stock_threshold) ? "low" : "ok";
}

export interface StockSummary {
  tracked: number;
  units: number;
  /** Ombor qiymati: o'z narxi bo'lmasa sotish narxi olinadi (0 emas — chet el hisobi). */
  value: number;
  outOfStock: { name: string; sku: string | null; available: number }[];
  lowStock: { name: string; sku: string | null; available: number; threshold: number }[];
}

export function summarizeStock(rows: ProductStockRow[]): StockSummary {
  let units = 0;
  let value = 0;
  const outOfStock: StockSummary["outOfStock"] = [];
  const lowStock: StockSummary["lowStock"] = [];
  for (const row of rows) {
    const available = Math.max(0, num(row.stock_quantity) - num(row.reserved_quantity));
    units += available;
    value += available * (num(row.cost_price) || num(row.price));
    const state = stockState(row);
    if (state === "out") outOfStock.push({ name: row.name, sku: row.sku ?? null, available });
    if (state === "low")
      lowStock.push({
        name: row.name,
        sku: row.sku ?? null,
        available,
        threshold: num(row.low_stock_threshold),
      });
  }
  return {
    tracked: rows.length,
    units,
    value: Math.round(value),
    outOfStock: outOfStock.sort((a, b) => a.name.localeCompare(b.name)).slice(0, STOCK_LIST_LIMIT),
    lowStock: lowStock.sort((a, b) => a.available - b.available).slice(0, STOCK_LIST_LIMIT),
  };
}

/* ------------------------------ qabullar -------------------------------- */

export interface AppointmentLiteRow {
  starts_at: string;
  status: string;
  customer_name: string | null;
  employee_name: string | null;
  service_name: string | null;
}

export interface AppointmentSummary {
  total: number;
  byStatus: Record<string, number>;
  list: { time: string; status: string; customer: string; employee: string; service: string }[];
}

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: DEFAULT_BUSINESS_TZ,
  hour: "2-digit",
  minute: "2-digit",
});

/** Vaqt biznes zonasida — qabulxona soati bilan bir xil bo'lishi shart. */
export function appointmentTime(startsAt: string, now = new Date()): string {
  const date = new Date(startsAt);
  return Number.isFinite(date.getTime()) ? clock.format(date) : startsAt.slice(11, 16);
}

export function summarizeAppointments(rows: AppointmentLiteRow[]): AppointmentSummary {
  const byStatus: Record<string, number> = {};
  const list: AppointmentSummary["list"] = [];
  for (const row of rows) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    if (list.length < APPOINTMENT_LIMIT) {
      list.push({
        time: appointmentTime(row.starts_at),
        status: row.status,
        customer: row.customer_name ?? "",
        employee: row.employee_name ?? "",
        service: row.service_name ?? "",
      });
    }
  }
  return { total: rows.length, byStatus, list };
}

/* ------------------------------ javob qoidalari ------------------------- */

export type AssistantCapability = "money" | "stock" | "appointments" | "customers" | "write";

/**
 * Modelga beriladigan qattiq qoidalar. `capabilities` ro'yxati rol bilan
 * keladi: kassir «qarz» ro'yxatini so'rasa javob «ruxsat yo'q» bo'ladi,
 * uydirma son emas.
 */
export function buildAssistantRules(input: {
  currency: string;
  today: string;
  capabilities: AssistantCapability[];
}): string {
  const caps = new Set(input.capabilities);
  const allowed: string[] = [];
  if (caps.has("money")) allowed.push("pul, daromad, xarajat, foyda, to'lov va qarz");
  if (caps.has("stock")) allowed.push("ombor qoldig'i va mahsulotlar");
  if (caps.has("appointments")) allowed.push("qabullar va bronlar");
  if (caps.has("customers")) allowed.push("mijozlar (bemorlar) soni va mijozni topish");
  if (caps.has("write")) allowed.push("qabulga yozish taklifini kartochka orqali berish");
  return [
    "Siz KetaOne ichidagi biznes tahlilchisisiz. Savolga faqat qural natijasi yoki berilgan snapshot asosida javob bering.",
    "Qoidalar:",
    "- Hech qachon taxminiy yoki uydirma raqam bermang. Raqam faqat qural/snapshotdan keladi.",
    `- Ma'lumot yo'q bo'lsa aynan shu gapni yozing: "${NO_DATA_ANSWER}"`,
    "- Qo'lda sanash kerak bo'lsa (masalan bir necha kundik jami) quralni chaqiring, javobdan eslatmang.",
    `- Bugungi sana: ${input.today}. Pul birligi: ${input.currency}. Javobda pul birligini so'z bilan yozing — «so'm» (ruscha javobda «сум»); qisqartma yozib, uni buzma.`,
    "- Javob qisqa bo'lsin: 2-4 gap yoki 3-5 bandli ro'yxat. Markdown jadval va emoji spam'i yo'q.",
    `- Bu ish joyida sizga ruxsat: ${allowed.length ? allowed.join(", ") : "faqat umumiy savollar"}.`,
    "- Bo'lim yopiq bo'lsa (rol ruxsat bermasa yoki ish joyi sozlamasida o'chirilgan bo'lsa): «Bu bo'lim sizga ochilmagan» deb yozing, son uydirmang.",
    "- Javobni so'rov tilida bering (savol qaysi tilda bo'lsa, o'sha tilda).",
  ]
    .concat(
      caps.has("write")
        ? [
            "- Yozish uchun faqat `propose_appointment` quralidan foydalaning: u kartochka chiqaradi, bazaga hech narsa yozilmaydi.",
            "- Kartochkada «Tasdiqlash» bosilgandagina qabul yoziladi. Hech qachon «yozib qo'ydim» demang — «kartochka tayyor, tasdiqlang» deb ayting.",
            "- Mijoz yoki xizmat aniq bo'lmasa ro'yxatdan qayta so'rang; ID uydirmang.",
          ]
        : [],
    )
    .join("\n");
}
