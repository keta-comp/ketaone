/**
 * AI yordamchining «qabulga yozish» taklifi — sof qism.
 *
 * Nega alohida fayl: model bazaga o'zi yozmaydi. U faqat taklif tuzadi, odam
 * kartochkani ko'rib «Tasdiqlash»ni bosgandagina yozuv bo'ladi. Shuning uchun
 * taklifning qanday ko'rinishi, qachon eskirishi va qaysi holatda o'tmishga
 * ketganligi shu yerda bir marta yoziladi — server funksiyasi va kartochka
 * bir xil qoidaga qaraydi.
 *
 * Bu fayl bazaga tegmaydi va React kerak qilmaydi: testlar `now` berib, sanani
 * aniq tekshiradi.
 */
import { z } from "zod";

import { DEFAULT_BUSINESS_TZ, appointmentEnd, isoWeekdayOf, slotInstant } from "./booking";

/** Kartochka qancha vaqt yashaydi — chetda qolgan taklif bilan eski vaqtga yozmaslik uchun. */
export const PROPOSAL_TTL_MS = 15 * 60_000;
/** Model 1 yildan uzoq kelajakni so'rasa — qabulxona jadvali uchun keraksiz. */
export const PROPOSAL_MAX_DAYS = 60;
/** Qabulxona kartochkalari qadami — `listFreeSlots` va ommaviy bron bilan bir xil. */
export const PROPOSAL_STEP_MINUTES = 30;
export const PROPOSAL_NOTE_MAX = 300;
/** Tasdiq bosilganda «hozir»dan shuncha vaqt o'tgan bo'lsa ham qabul qilinadi. */
export const PAST_GRACE_MS = 2 * 60_000;

export const PROPOSAL_KIND = "appointment";

export interface ProposalCustomer {
  id: string;
  name: string;
  phone: string | null;
}

export interface ProposalService {
  id: string;
  name: string;
  durationMinutes: number;
  price: number | null;
}

export interface ProposalEmployee {
  id: string;
  name: string;
}

export interface BookingProposal {
  kind: typeof PROPOSAL_KIND;
  customer: ProposalCustomer;
  service: ProposalService;
  /** Xodimsiz bizneslar (klub, ustaxona) uchun `null`. */
  employee: ProposalEmployee | null;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  note: string;
  /** Biznes zonasidagi sana (`YYYY-MM-DD`) va soat (`HH:MM`) — kartochkada ko'rsatiladi. */
  dateLabel: string;
  timeLabel: string;
  weekday: number;
  warnings: string[];
  source: "web" | "voice";
  createdAt: number;
}

/** Modelning qoralama javobi — ID'lar serverda ro'yxatdan topiladi. */
export interface ProposalDraft {
  date?: string | undefined;
  offsetDays?: number | undefined;
  /** «15:00», «15.00», «9:30» kabi — 24 soatlik formatga keltiriladi. */
  time?: string | undefined;
  durationMinutes?: number | undefined;
  note?: string | undefined;
}

/* ---------------------------- sana-soat ---------------------------------- */

/** «15:00»/«15.00»/«9:30» → kunda nechinchi daqiqa; bo'lmasa `null`. */
export function clockMinutes(value: string | undefined): number | null {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\./g, ":")
    .replace(/\s+/g, "");
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return hour * 60 + minute;
}

/** Kartochkadagi `HH:MM`. */
export function clockLabel(minutes: number): string {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Bugundan `days` keyindagi sana (biznes zonasida). */
export function dateKeyFromOffset(offsetDays: number, now = new Date()): string {
  const base = new Date(now);
  base.setUTCDate(base.getUTCDate() + Math.trunc(offsetDays));
  return new Intl.DateTimeFormat("en-CA", { timeZone: DEFAULT_BUSINESS_TZ }).format(base);
}

/**
 * Sanani bir ko'rinishga keltiradi. Xato bo'lsa matn qaytadi — modelga
 * tushunarli javob shu yerda beriladi, yozuvda emas.
 */
export function resolveProposalDate(
  draft: ProposalDraft,
  today: string,
  now = new Date(),
): { dateKey: string } | { error: string } {
  const explicit = String(draft.date ?? "").trim();
  let dateKey = "";
  if (explicit) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(explicit)) return { error: "Sana formati: YYYY-MM-DD." };
    dateKey = explicit;
  } else {
    const offset = Math.trunc(Number(draft.offsetDays ?? 0)) || 0;
    if (offset < 0)
      return { error: "O'tmishga qabul yozilmaydi — bugun yoki keyingi kunni bering." };
    dateKey = dateKeyFromOffset(offset, now);
  }
  if (dateKey < today) return { error: "Sana o'tmishda qoldi — kelgusi kunni tanlang." };
  if (dateKey > dateKeyFromOffset(PROPOSAL_MAX_DAYS, now)) {
    return { error: `Eng ko'pi ${PROPOSAL_MAX_DAYS} kun keyinga yozish mumkin.` };
  }
  return { dateKey };
}

/** Talaba qilingan soatni 30 daqiqali kartochka qadamiga yaxlitlaydi. */
export function roundToStep(minutes: number, step = PROPOSAL_STEP_MINUTES): number {
  return Math.round(minutes / step) * step;
}

/**
 * Qoralamadan taklif yasaydi: sana/soat tekshiriladi, davomiylik xizmatnikidan
 * olinadi, yaxlitlash bo'lsa ogohlantirish qo'shiladi.
 */
export function buildProposal(input: {
  draft: ProposalDraft;
  today: string;
  customer: ProposalCustomer;
  service: ProposalService;
  employee: ProposalEmployee | null;
  source: "web" | "voice";
  warnings?: string[] | undefined;
  now?: Date | undefined;
}): { proposal: BookingProposal } | { error: string } {
  const now = input.now ?? new Date();
  const date = resolveProposalDate(input.draft, input.today, now);
  if ("error" in date) return date;

  const rawMinutes = clockMinutes(input.draft.time);
  if (rawMinutes === null)
    return { error: "Soat formati: «15:00» kabi. Qaysi vaqtga yozish kerak?" };

  const rounded = roundToStep(rawMinutes);
  if (rounded >= 1440) return { error: "Kun oxiriga to'g'ri keldi — boshqa vaqt tanlang." };

  const warnings = [...(input.warnings ?? [])];
  if (rounded !== rawMinutes) {
    warnings.push(
      `Vaqt ${clockLabel(rawMinutes)} o'rniga ${clockLabel(rounded)} ga qo'yildi — jadval ${PROPOSAL_STEP_MINUTES} daqiqali qatlamlardan yuradi.`,
    );
  }
  if (!input.employee) {
    warnings.push("Xodim tanlanmadi — qabulxona tasdiqdan keyin biriktiradi.");
  }

  const duration =
    Math.trunc(Number(input.draft.durationMinutes ?? 0)) || input.service.durationMinutes;
  if (!(duration > 0)) return { error: "Davomiylikni ko'rsating yoki xizmatni tanlang." };

  const startsAt = slotInstant(date.dateKey, rounded);
  return {
    proposal: {
      kind: PROPOSAL_KIND,
      customer: input.customer,
      service: input.service,
      employee: input.employee,
      startsAt,
      endsAt: appointmentEnd(startsAt, duration),
      durationMinutes: duration,
      note: String(input.draft.note ?? "")
        .trim()
        .slice(0, PROPOSAL_NOTE_MAX),
      dateLabel: date.dateKey,
      timeLabel: clockLabel(rounded),
      weekday: isoWeekdayOf(date.dateKey),
      warnings,
      source: input.source,
      createdAt: now.getTime(),
    },
  };
}

/* --------------------------- holat tekshiruvi ---------------------------- */

export function isExpired(proposal: { createdAt: number }, now = Date.now()): boolean {
  return now - Number(proposal.createdAt || 0) > PROPOSAL_TTL_MS;
}

/** Tasdiq bosilganda vaqt o'tib ketgan bo'lsa — o'tmishga yozmaymiz. */
export function isInPast(proposal: { startsAt: string }, now = Date.now()): boolean {
  const start = Date.parse(proposal.startsAt);
  return Number.isFinite(start) && start < now - PAST_GRACE_MS;
}

/**
 * Bir xil taklifning ikki marta yuborilishi shu izda taniladi: tugmani ikki
 * bosish yoki kartochkani qayta ochish — qabulxona bir xil qatorni ikki marta
 * ko'rmaydi.
 */
export function proposalFingerprint(proposal: BookingProposal): string {
  return [
    PROPOSAL_KIND,
    proposal.customer.id,
    proposal.service.id,
    proposal.employee?.id ?? "none",
    proposal.startsAt,
    proposal.durationMinutes,
  ].join("|");
}

/* ------------------------------ kartochka --------------------------------- */

/** Narxni guruhlab ko'rsatish (1200000 → «1 200 000») — mijozga aytilgan son qiyin o'qiladi. */
export function moneyLabel(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "";
  return String(Math.round(Number(value))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export interface ProposalRow {
  label: string;
  value: string;
}

/** Kartochkadagi qatorlar — tartib o'zgarmasligi kerak: odam bir nazarida o'qiydi. */
export function proposalRows(proposal: BookingProposal): ProposalRow[] {
  const rows: ProposalRow[] = [
    { label: "Mijoz", value: proposal.customer.name },
    { label: "Xizmat", value: proposal.service.name },
    { label: "Xodim", value: proposal.employee?.name || "Keyin tanlanadi" },
    { label: "Sana", value: `${proposal.dateLabel} ${proposal.timeLabel}` },
    { label: "Davomiylik", value: `${proposal.durationMinutes} daqiqa` },
  ];
  const price = moneyLabel(proposal.service.price);
  if (price) rows.push({ label: "Narx", value: price });
  if (proposal.note) rows.push({ label: "Izoh", value: proposal.note });
  return rows;
}

/* --------------------------- kelishuv sxemasi ---------------------------- */

/**
 * Kartochkadan qaytib keladigan javob. Server buni qayta tekshiradi: brauzerda
 * turgan matnni ishonchli kiritish deb hisoblay olmaymiz — mijoz, xizmat va
 * xodim ID'lari bazada qayta qidiriladi, bandlik esa `saveAppointmentRow`da.
 */
export const proposalPayloadSchema = z
  .object({
    kind: z.literal(PROPOSAL_KIND),
    customer: z.object({
      id: z.string().min(1),
      name: z.string().trim().min(2).max(120),
      phone: z.string().trim().max(40).nullable(),
    }),
    service: z.object({
      id: z.string().min(1),
      name: z.string().max(120),
      durationMinutes: z.number().int().positive().max(1440),
      price: z.number().finite().nullable(),
    }),
    employee: z.object({ id: z.string().min(1), name: z.string().max(120) }).nullable(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    durationMinutes: z.number().int().positive().max(1440),
    note: z.string().max(PROPOSAL_NOTE_MAX),
    dateLabel: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeLabel: z.string().regex(/^\d{2}:\d{2}$/),
    weekday: z.number().int().min(1).max(7),
    warnings: z.array(z.string().max(200)).max(6),
    source: z.enum(["web", "voice"]),
    createdAt: z.number().int().positive(),
  })
  .strict();

export type ProposalPayload = z.infer<typeof proposalPayloadSchema>;

/** Kartochkadan kelgan jismni tekshiradi; xato bo'lsa birinchi sababni qaytaradi. */
export function parseProposalPayload(
  input: unknown,
): { ok: true; payload: ProposalPayload } | { ok: false; error: string } {
  const parsed = proposalPayloadSchema.safeParse(input);
  if (parsed.success) return { ok: true, payload: parsed.data };
  const first = parsed.error.issues[0];
  return {
    ok: false,
    error: `Taklif ma'lumoti to'liq emas${first ? `: ${first.path.join(".")}` : ""}.`,
  };
}

/** Taklif → kartochka orqali qaytib keladigan tana. */
export function payloadOf(proposal: BookingProposal): ProposalPayload {
  return proposalPayloadSchema.parse(proposal);
}

/**
 * Kartochkadan kelgan taklif → qabul yozuviga kerakli maydonlar.
 * `branch_id` berilmaydi: filialni qabulxona o'zi tanlaydi, model bila olmaydi.
 */
export function writeInputOf(payload: ProposalPayload): {
  service_id: string;
  customer_id: string;
  employee_id: string | null;
  starts_at: string;
  duration_minutes: number;
  note: string;
  status: "confirmed";
} {
  return {
    service_id: payload.service.id,
    customer_id: payload.customer.id,
    employee_id: payload.employee?.id ?? null,
    starts_at: payload.startsAt,
    duration_minutes: payload.durationMinutes,
    note: payload.note,
    status: "confirmed",
  };
}
