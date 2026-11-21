/**
 * AI Operator — avtomatik eslatma qoidalari (sof hisob).
 *
 * Bu fayl bazaga tegilmaydi: deraza, rozilik, takrorlanish, urinishlar, xarajat
 * va matnlar shu yerda yashaydi, shuning uchun to'liq testlanadi.
 * Yuborish tarafi — `ai-operator.server.ts`, shlyuzlar — `ai-operator.sms.server.ts`
 * (SMS) va `ai-operator.telephony.server.ts` (ovoz).
 *
 * Nega hozir SMS: qoraqalpoq tilida tijorat TTS'i yo'q (tekshiruv:
 * `ai-operator.providers.ts`), ovozli qo'ng'iroqning daqiqasi $0.14–0.20 turadi,
 * kirish raqami (DID) sotilmaydi. SMSda esa kaa matni to'g'ridan-to'g'ri ishlaydi,
 * bir murojaat 60 so'm va raqam mahalliy shlyuzdan chiqadi.
 *
 * Huquqiy asos (PQ-265, 01.11.2026 dan kuchda): avtomatik murojaat
 *   1) faqat oldindan rozilik bilan,
 *   2) faqat 09:00–18:00 oralig'ida,
 *   3) rad etish imkoni bilan.
 * Uchala talab shu faylda tekshiriladi — interfeys aldamchi holatda
 * qolmasligi uchun deraza yopiq bo'lsa reja bo'sh qaytadi.
 */
import { DEFAULT_BUSINESS_TZ } from "./booking";
import { canonicalPhone, phoneCore } from "./phone";

/** Qonun ruxsat etgan ish derazasi — kampaniya buni kengaytira olmaydi. */
export const LEGAL_WINDOW = { start: "09:00", end: "18:00" } as const;

export const CAMPAIGN_KINDS = ["debt", "appointment", "recontact"] as const;
export type CampaignKind = (typeof CAMPAIGN_KINDS)[number];

export const OPERATOR_LANGUAGES = ["uz", "kaa", "ru"] as const;
export type OperatorLanguage = (typeof OPERATOR_LANGUAGES)[number];

/** Murojaat kanali. MVP'da faqat SMS ishlatiladi — ovoz adapteri keyingi bosqich. */
export const OPERATOR_CHANNELS = ["sms", "voice"] as const;
export type OperatorChannel = (typeof OPERATOR_CHANNELS)[number];

export const CALL_STATUSES = ["queued", "placed", "answered", "completed", "failed", "skipped"] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export const CALL_RESULTS = [
  "unknown",
  "confirmed",
  "paid_promise",
  "reschedule",
  "human_requested",
  "not_reachable",
  "opt_out",
  "wrong_number",
] as const;
export type CallResult = (typeof CALL_RESULTS)[number];

/** Kampaniya maydonlari (jadval qatoridan olingan minimal to'plam). */
export interface CampaignLike {
  kind: CampaignKind;
  language: OperatorLanguage;
  /** Bo'sh qoldirilsa SMS hisoblanadi — MVP shu kanal. */
  channel?: OperatorChannel;
  window_start: string;
  window_end: string;
  lead_minutes: number;
  days_inactive: number;
  max_calls_per_day: number;
}

/** Urinishlar narvoni: birinisi darhol, keyin 2 soat va erta kun. */
export const RETRY_LADDER_MINUTES = [0, 120, 1440];
export const MAX_ATTEMPTS = RETRY_LADDER_MINUTES.length;

/** Provider minut narxi (USD) — 2026-11 textlarida tasdiqlangan tariflar. */
export const PROVIDER_RATES_USD_PER_MINUTE: Record<string, number> = {
  plivo: 0.1457,
  twilio: 0.1972,
};

/* --------------------------------- vaqt ---------------------------------- */

/** "09:30" → 570 daqiqa; noto'g'ri formatda null. */
export function minutesOf(hhmm: string | null | undefined): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec((hhmm ?? "").trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** LaHzani soat mintaqasidagi daqiqalariga aylantiradi (0–1439). */
export function minutesInTimeZone(date: Date, timeZone: string = DEFAULT_BUSINESS_TZ): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return (hour % 24) * 60 + minute;
}

/** Kampaniya derazasi qonun derazasi ichidami (09:00–18:00). */
export function windowWithinLegalHours(windowStart: string, windowEnd: string): boolean {
  const from = minutesOf(windowStart);
  const to = minutesOf(windowEnd);
  const legalFrom = minutesOf(LEGAL_WINDOW.start);
  const legalTo = minutesOf(LEGAL_WINDOW.end);
  if (from === null || to === null || legalFrom === null || legalTo === null) return false;
  return from >= legalFrom && to <= legalTo && from < to;
}

/**
 * Hozir qo'ng'iroq qilish mumkinmi: deraza ichida va kun davomida.
 * Qaytadigan `reason` interfeysda ko'rinadi — "hali erta"/"bugun kech"ni
 * foydalanuvchi o'zi farqlasin.
 */
export function callWindowAllowed(
  campaign: Pick<CampaignLike, "window_start" | "window_end">,
  now: Date = new Date(),
  timeZone: string = DEFAULT_BUSINESS_TZ,
): { ok: boolean; reason: string } {
  if (!windowWithinLegalHours(campaign.window_start, campaign.window_end)) {
    return { ok: false, reason: "Deraza 09:00–18:00 chegarasidan chiqqan" };
  }
  const at = minutesInTimeZone(now, timeZone);
  const from = minutesOf(campaign.window_start) ?? 0;
  const to = minutesOf(campaign.window_end) ?? 0;
  if (at < from) return { ok: false, reason: `Ish vaqti ${campaign.window_start}da boshlanadi` };
  if (at >= to) return { ok: false, reason: `Ish vaqti ${campaign.window_end}da tugadi` };
  return { ok: true, reason: "" };
}

/**
 * Bir lahzaning soat mintaqasidagi kun boshi. `now` dan daqiqalarini ayiramiz,
 * chunki UTC+5 deb yozish yozgi vaqt / boshqa mintaqada xato bo'ladi.
 */
export function localDayStart(now: Date, timeZone: string = DEFAULT_BUSINESS_TZ): Date {
  return new Date(now.getTime() - minutesInTimeZone(now, timeZone) * 60_000);
}

/** `attempt`-urinishga mo'ljallangan vaqt (1 = darhol). */
export function attemptTime(now: Date, attempt: number): Date {
  const index = Math.min(Math.max(attempt, 1), MAX_ATTEMPTS) - 1;
  return new Date(now.getTime() + (RETRY_LADDER_MINUTES[index] ?? 0) * 60_000);
}

/* ------------------------------ rozilik / rad ----------------------------- */

export interface ConsentLike {
  granted?: boolean | null;
  revoked_at?: string | null;
}

/**
 * Rozilik — faol `granted` va rad etilmagan bo'lishi. Qator bo'lmasa ham,
 * `granted=false` bo'lsa ham yo'q hisoblanadi: PQ-265 bo'yicha sukunat rozilik emas.
 */
export function hasCallConsent(consent: ConsentLike | null | undefined): boolean {
  if (!consent) return false;
  if (consent.granted !== true) return false;
  if (consent.revoked_at) return false;
  return true;
}

const OPT_OUT_PHRASES = [
  "qo'ng'iroq qilmang",
  "qongiroq qilmang",
  "eslatmang",
  "rozi emasm",
  "qońıraq qılmang",
  "qonıraq qılmang",
  "esletpeń",
  "разон емес",
  "не звоните",
  "звонить не надо",
  "откажите меня",
];

/** Mijoz rad etdimi — transkriptdagi ochiq iboralar bo'yicha. */
export function detectOptOut(transcript: string | null | undefined): boolean {
  const text = (transcript ?? "").toLowerCase();
  if (!text) return false;
  return OPT_OUT_PHRASES.some((phrase) => text.includes(phrase));
}

const HUMAN_PHRASES = [
  "operator",
  "odam bilan",
  "insan menen",
  "адам менен",
  "менеджер",
  "администратор",
  "direktor",
  "директор",
  "call center",
];

/** Mijoz xodim bilan gaplashishni so'radimi. */
export function detectHumanRequest(transcript: string | null | undefined): boolean {
  const text = (transcript ?? "").toLowerCase();
  if (!text) return false;
  return HUMAN_PHRASES.some((phrase) => text.includes(phrase));
}

/* -------------------------------- takror ---------------------------------- */

/**
 * Bitta sabab = bitta qo'ng'iroq. Muddat yangilansa (masalan yangi oylik
 * qarzdorlik) kalit ham yangilanadi va qo'ng'iroq qayta ruxsat etiladi.
 */
export function dedupKeyFor(
  kind: CampaignKind,
  source: { due_date?: string | null | undefined; starts_at?: string | null | undefined },
  now: Date = new Date(),
  timeZone: string = DEFAULT_BUSINESS_TZ,
): string {
  if (kind === "debt") return `debt:${source.due_date ?? "nodue"}`;
  if (kind === "appointment") return `apt:${(source.starts_at ?? "").slice(0, 16)}`;
  return `recontact:${localKey(now, timeZone)}`;
}

/** Soat mintaqasidagi "YYYY-MM-DD" kaliti (sanalar UTC ga bo'linmasin). */
export function localKey(date: Date, timeZone: string = DEFAULT_BUSINESS_TZ): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Raqam qo'ng'iroqga yaramlimi: 998… yoki xalqaro format, 9–15 xona. */
export function callablePhone(phone: string | null | undefined): string {
  const canonical = canonicalPhone(phone);
  const digits = phoneCore(canonical);
  if (digits.length !== 9) return "";
  return canonical.startsWith("+") ? canonical : `+998${digits}`;
}

/* ------------------------------- xarajat ---------------------------------- */

/**
 * Minut narxi bo'yicha xarajat. Providerlar daqiqa (yoki uning bo'lagi) bilan
 * hisoblaydi — biz yuqoriga yaxlitlaymiz, shunda hisobda kamaymaydi.
 */
export function costUsdFor(provider: string, durationSeconds: number): number {
  const rate = PROVIDER_RATES_USD_PER_MINUTE[(provider ?? "").toLowerCase()];
  if (!rate || durationSeconds <= 0) return 0;
  const minutes = Math.ceil(durationSeconds / 60);
  return Math.round(minutes * rate * 10000) / 10000;
}

/* --------------------------------- SMS ------------------------------------ */

/** smsxabarnoma.uz hujjatidagi narx: har bir qism uchun 60 so'm (2026-11-21 tekshirildi). */
export const SMS_PRICE_PER_PART_UZS = 60;
/** Lotin yozuvida 160 belgi/qism; uzun xabarda qismning davomi 153 belgi. */
const SMS_LATIN_FIRST = 160;
const SMS_LATIN_NEXT = 153;
/** Kirill yozuvida 70 belgi/qism; davomiy qism 67 belgi. */
const SMS_CYRILLIC_FIRST = 70;
const SMS_CYRILLIC_NEXT = 67;

/** Kirill belgisi bormi — ruscha matn lotinchasiga qarab 2 marta qimmatroq. */
export function hasCyrillic(text: string): boolean {
  return /[Ѐ-ӿ]/.test(text);
}

/**
 * Xabarcha nechta SMS qismiga bo'linadi. Har qism bitta narx, shuning uchun
 * uzunlik iqtisodni to'g'ridan-to'g'ri belgilaydi — interfeysda ko'rsatiladi.
 */
export function smsPartCount(text: string | null | undefined): number {
  const length = [...(text ?? "").trim()].length;
  if (length === 0) return 0;
  const [first, next] = hasCyrillic(text ?? "")
    ? [SMS_CYRILLIC_FIRST, SMS_CYRILLIC_NEXT]
    : [SMS_LATIN_FIRST, SMS_LATIN_NEXT];
  if (length <= first) return 1;
  return 1 + Math.ceil((length - first) / next);
}

/** SMS narxi so'mda (qism soni × 60). */
export function smsCostUzs(text: string | null | undefined): number {
  return smsPartCount(text) * SMS_PRICE_PER_PART_UZS;
}

/* -------------------------------- skriptlar ------------------------------- */

export interface ScriptVars {
  name: string;
  business: string;
  amount?: string | undefined;
  dueDate?: string | undefined;
  date?: string | undefined;
  time?: string | undefined;
  service?: string | undefined;
}

type ScriptTable = Record<CampaignKind, Record<OperatorLanguage, string>>;

/**
 * Og'zaki matnlar — qisqa, bir marta eshitilganda tushunarli bo'lishi shart.
 * Qoraqalpoqcha matn adabiy tilida; ovoz hozircha o'zbekcha (TTS tekshiruvi:
 * tijorat providerlarida kaa yo'q — `SPEECH_CAPABILITIES`).
 */
const SCRIPTS: ScriptTable = {
  debt: {
    uz: "Assalomu alaykum, {name}! Bu {business}dan eslatma qo'ng'irogi. Sizda {amount} to'lov qoldi, muddati {dueDate}. Qaysi kuni to'lay olasiz? Xohlasangiz, xodimimiz bilan bog'laymiz.",
    kaa: "Assalomu alaykum, {name}! Bul {business}nan eslepke qońıraq. Sizde {amount} tólem qaldı, múddeti {dueDate}. Qaysı kúni tóleymiz? Xızmetker menen baylanısıwımızdı tileseńiz — aytıń.",
    ru: "Здравствуйте, {name}! Это напоминание от {business}. У вас остаётся {amount}, срок — {dueDate}. Когда сможете оплатить? По желанию соединим с сотрудником.",
  },
  appointment: {
    uz: "Assalomu alaykum, {name}! {business}dan qo'ng'iroq qilyapmiz. Qabulingiz {date}, soat {time}{service}. Vaqtni tasdiqlaysizmi? Kelolmasangiz, ertaroq aytganda joy bo'shaydi.",
    kaa: "Assalomu alaykum, {name}! {business}nan qońıraq. Qabılıńız {date}, saat {time}{service}. Waqıttı tastıyıqlaysız ba? Kela almasańız, aldın aytıń — orın bosaydı.",
    ru: "Здравствуйте, {name}! Звоним из {business}. Ваша запись — {date}, в {time}{service}. Подтверждаете время? Если не сможете, сообщите заранее — освободится место.",
  },
  recontact: {
    uz: "Assalomu alaykum, {name}! {business}dan qo'ng'iroq. Sizni uzoq vaqt ko'rmayapmiz. Yangi joylar bor — xohlagan vaqtingizni tanlab qo'yishimiz mumkin.",
    kaa: "Assalomu alaykum, {name}! {business}nan qońıraq. Sizdi uzaq waqıt kórmeymiz. Jańa orınlar bar — qolaylı waqıttı tańlap jazıp qoyamız.",
    ru: "Здравствуйте, {name}! Звоним из {business}. Давно вас не видели. Есть свободное время — можем записать на удобное.",
  },
};

function fillTemplate(template: string, vars: ScriptVars): string {
  const serviceLine = vars.service ? ` — ${vars.service}` : "";
  return template
    .replace(/\{name\}/g, vars.name || "hurmatli mijoz")
    .replace(/\{business\}/g, vars.business || "biznes")
    .replace(/\{amount\}/g, vars.amount ?? "")
    .replace(/\{dueDate\}/g, vars.dueDate ?? "")
    .replace(/\{date\}/g, vars.date ?? "")
    .replace(/\{time\}/g, vars.time ?? "")
    .replace(/\{service\}/g, serviceLine);
}

/** Skript matni + til haqidagi ogohlantirish (kaa ovoz topilmaganda ishlatiladi). */
export function buildCallScript(
  kind: CampaignKind,
  language: OperatorLanguage,
  vars: ScriptVars,
): string {
  const template = SCRIPTS[kind]?.[language] ?? SCRIPTS[kind]?.uz ?? "";
  return fillTemplate(template, vars).trim();
}

/**
 * SMS matnlari — ovoz skriptlaridan qisqa: bir ekranda o'qilishi va arzon
 * bo'lishi (1 qism = 160 belgi) shart. Boshidagi `{business}` imzo, chunki
 * shlyuz raqami mijozga nima demoqchi ekanini o'zi aytib bermaydi.
 */
const SMS_TEMPLATES: ScriptTable = {
  debt: {
    uz: "{business}: Assalomu alaykum, {name}! Sizda {amount} to'lov qoldi, muddati {dueDate}. Qaysi kuni to'lay olasiz? Savol bo'lsa xodimimizga yozing.",
    kaa: "{business}: Assalomu alaykum, {name}! Sizde {amount} tólem qaldı, múddeti {dueDate}. Qaysı kúni tóleymiz? Soraw bolsa xızmetkerimizge jazıń.",
    ru: "{business}: Здравствуйте, {name}! Остался платёж {amount}, срок {dueDate}. Когда сможете оплатить? Есть вопрос — напишите сотруднику.",
  },
  appointment: {
    uz: "{business}: {name}, qabulingiz {date}, soat {time}{service}. Tasdiqlaysizmi? Kelolmasangiz erta xabar qiling — joy bo'shaydi.",
    kaa: "{business}: {name}, qabılıńız {date}, saat {time}{service}. Waqıttı tastıyıqlaysız ba? Kela almasańız aldın xabar qılıń — orın bosaydı.",
    ru: "{business}: {name}, ваша запись {date} в {time}{service}. Подтверждаете? Не сможете — предупредите заранее, место освободится.",
  },
  recontact: {
    uz: "{business}: {name}, sizni uzoq vaqtdan beri ko'rmayapmiz. Joylar bor — qulay vaqtni tanlash uchun xodimimizga yozing.",
    kaa: "{business}: {name}, sizdi uzaq waqıttan beren kórmeymiz. Orınlar bar — qolaylı waqıt tańlaw ushın xızmetkerimizge jazıń.",
    ru: "{business}: {name}, давно вас не видели. Места есть — напишите сотруднику, чтобы выбрать удобное время.",
  },
};

/** So'mni xabarchaga yoziladigan ko'rinishga keltiradi: 1000000 → "1 000 000 so'm". */
export function sumUzsLabel(value: number | string | null | undefined): string {
  // Summa yo'q xabarga "0 so'm" yozilmaydi — mijozga ma'nosi tushunarsiz bo'lardi.
  if (value === null || value === undefined || value === "") return "";
  const amount = Math.round(Number(value));
  if (!Number.isFinite(amount)) return "";
  return `${amount.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;
}

/** SMS matni. Uzunlik qism sonini, qism soni narxni belgilaydi. */
export function buildSmsMessage(
  kind: CampaignKind,
  language: OperatorLanguage,
  vars: ScriptVars,
): string {
  const template = SMS_TEMPLATES[kind]?.[language] ?? SMS_TEMPLATES[kind]?.uz ?? "";
  return fillTemplate(template, vars).trim();
}

/** Kanal matnini tanlaydi: SMS — qisqa xabarcha, ovoz — o'qib eshitiladigan skript. */
export function buildMessage(
  channel: OperatorChannel,
  kind: CampaignKind,
  language: OperatorLanguage,
  vars: ScriptVars,
): string {
  return channel === "voice" ? buildCallScript(kind, language, vars) : buildSmsMessage(kind, language, vars);
}

/* ------------------------------- reja (plan) ------------------------------ */

export interface TargetRow {
  customerId: string;
  sourceId: string;
  phone: string | null | undefined;
  name?: string;
  /** Mijoz ma'lumotlari o'chirilgan bo'lsa (erased_at) — qo'ng'iroq taqiqlanadi. */
  erased?: boolean;
  dueDate?: string | null;
  startsAt?: string | null;
  amountLabel?: string;
  serviceLabel?: string;
  dateLabel?: string;
  timeLabel?: string;
}

export interface PlannedCall {
  customerId: string;
  sourceId: string;
  dedupKey: string;
  phone: string;
  attempt: number;
  scheduledFor: string;
  /** Yuboriladigan matn: SMSda xabarcha, ovozda o'qiladigan skript. */
  text: string;
  language: OperatorLanguage;
  channel: OperatorChannel;
  /** SMS uchun qism soni (ovozda 0). */
  parts: number;
  /** SMS uchun taxminiy narx, so'mda (ovozda 0). */
  costUzs: number;
}

export interface SkippedTarget {
  key: string;
  customerId: string;
  reason: string;
}

export interface PlanInput {
  campaign: CampaignLike;
  targets: TargetRow[];
  /** Skriptdagi {business} o'rniga qo'yiladi — biznes nomi. */
  businessName?: string;
  now?: Date;
  timeZone?: string;
  /** customer_id → rozilik qatori (yo'q bo'lsa roziliksiz hisoblanadi). */
  consentByCustomer?: Record<string, ConsentLike | null | undefined>;
  /** customer_id → bugun qilingan urinishlar soni (kunlik limit uchun). */
  placedTodayByCustomer?: Record<string, number>;
  /** (dedupKey, attempt) bazada mavjudmi — takrorlanishning oxirgi qalqoni. */
  alreadyPlaced?: (dedupKey: string, attempt: number) => boolean;
  /** Qayta urinishlar: mijoz javob bermasa shuncha urinishga ruxsat. */
  maxAttempts?: number;
}

/**
 * Kampaniyani qo'ng'iroq ro'yxatiga aylantiradi. Ro'yxat bo'sh bo'lsa
 * `skipped` sabablari qaytadi — interfeys "hech kim yo'q" emas, "nima uchun
 * yo'q"ni ko'rsatadi.
 */
export function planCampaignCalls(input: PlanInput): {
  calls: PlannedCall[];
  skipped: SkippedTarget[];
  window: { ok: boolean; reason: string };
} {
  const now = input.now ?? new Date();
  const timeZone = input.timeZone ?? DEFAULT_BUSINESS_TZ;
  const channel: OperatorChannel = input.campaign.channel === "voice" ? "voice" : "sms";
  const maxAttempts = Math.min(input.maxAttempts ?? 1, MAX_ATTEMPTS);
  const window = callWindowAllowed(input.campaign, now, timeZone);
  const calls: PlannedCall[] = [];
  const skipped: SkippedTarget[] = [];
  if (!window.ok) {
    return { calls, skipped: [{ key: "window", customerId: "", reason: window.reason }], window };
  }

  const today = localKey(now, timeZone);
  const perCustomerPlanned = new Map<string, number>();

  for (const target of input.targets) {
    const baseKey = dedupKeyFor(input.campaign.kind, { due_date: target.dueDate, starts_at: target.startsAt }, now, timeZone);
    const key = `${baseKey}|${target.customerId}`;

    const phone = callablePhone(target.phone);
    if (target.erased) {
      skipped.push({ key, customerId: target.customerId, reason: "Ma'lumotlar o'chirilgan" });
      continue;
    }
    if (!phone) {
      skipped.push({ key, customerId: target.customerId, reason: "Raqam yo'q yoki noto'g'ri" });
      continue;
    }
    if (!hasCallConsent(input.consentByCustomer?.[target.customerId])) {
      skipped.push({ key, customerId: target.customerId, reason: "Rozilik yo'q" });
      continue;
    }

    const alreadyToday = input.placedTodayByCustomer?.[target.customerId] ?? 0;
    const plannedToday = perCustomerPlanned.get(target.customerId) ?? 0;
    if (alreadyToday + plannedToday >= input.campaign.max_calls_per_day) {
      skipped.push({ key, customerId: target.customerId, reason: "Kunlik limit tugadi" });
      continue;
    }

    let attemptChosen = 0;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (input.alreadyPlaced?.(key, attempt)) continue;
      attemptChosen = attempt;
      break;
    }
    if (!attemptChosen) {
      skipped.push({ key, customerId: target.customerId, reason: "Bu sabab bo'yicha allaqachon yuborilgan" });
      continue;
    }

    const text = buildMessage(channel, input.campaign.kind, input.campaign.language, {
      name: target.name ?? "",
      business: input.businessName ?? "",
      amount: target.amountLabel,
      dueDate: target.dueDate ?? "",
      date: target.dateLabel ?? "",
      time: target.timeLabel ?? "",
      service: target.serviceLabel,
    });
    calls.push({
      customerId: target.customerId,
      sourceId: target.sourceId,
      dedupKey: key,
      phone,
      attempt: attemptChosen,
      scheduledFor: attemptTime(now, attemptChosen).toISOString(),
      language: input.campaign.language,
      channel,
      text,
      parts: channel === "sms" ? smsPartCount(text) : 0,
      costUzs: channel === "sms" ? smsCostUzs(text) : 0,
    });
    perCustomerPlanned.set(target.customerId, plannedToday + 1);
  }

  return { calls, skipped, window: { ok: true, reason: `${today} uchun deraza ochiq` } };
}
