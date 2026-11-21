/**
 * AI Operator — dashboard boshqaruvi (SMS eslatmalar).
 *
 * Interfeys tugmani yashirishi yetarli emas: har amaldan oldin server
 * `settings.manage` ruxsatini tekshiradi va yozuvni shu biznesga bog'laydi.
 * Yuborishning o'zi bu yerda emas — cron (`/api/public/ai-operator/scan`)
 * ishlaydi, shunda bir tekshirilgan kampaniya qo'lda bosib yuborilganda ham
 * qonuniy deraza va rozilik tekshiruvlaridan o'tadi.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { requirePermission } from "./guards.server";
import {
  CAMPAIGN_KINDS,
  CALL_RESULTS,
  LEGAL_WINDOW,
  OPERATOR_CHANNELS,
  OPERATOR_LANGUAGES,
  SMS_PRICE_PER_PART_UZS,
  localDayStart,
  windowWithinLegalHours,
  type CampaignKind,
  type CallResult,
  type OperatorChannel,
  type OperatorLanguage,
} from "./ai-operator";
import { buildCampaignPlan, type CampaignPlan, type CampaignRow } from "./ai-operator.server";
import { MAX_SMS_PARTS, resolveSmsProvider, smsCallbackUrl, fetchSmsBalance } from "./ai-operator.sms.server";
import { DEFAULT_BUSINESS_TZ } from "./booking";

const ID = z.string().uuid();
const HHMM = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/);

/** Kampaniya ro'yxati va rejasi bir xil ustunlardan o'qiydi. */
const CAMPAIGN_COLUMNS =
  "id, business_id, name, kind, language, channel, status, window_start, window_end, lead_minutes, days_inactive, max_calls_per_day, last_run_at, approved_at, created_at";

const DENIED = "AI Operatorni faqat biznes egasi yoki administrator boshqaradi.";

/** Mijozga ketadigan xabarlar ro'yxati — eng ko'pi shuncha qator ko'rsatiladi. */
const HISTORY_LIMIT = 200;
/** Preview'da ko'rsatiladigan namunalar soni (ro'yxat yuzlab bo'lishi mumkin). */
const PREVIEW_SAMPLES = 12;

export interface CampaignView {
  id: string;
  name: string;
  kind: CampaignKind;
  language: OperatorLanguage;
  channel: OperatorChannel;
  status: string;
  window_start: string;
  window_end: string;
  lead_minutes: number;
  days_inactive: number;
  max_calls_per_day: number;
  last_run_at: string | null;
  created_at: string;
}

export interface TodayStats {
  sent: number;
  delivered: number;
  failed: number;
  queued: number;
  parts: number;
  costUzs: number;
}

export interface OperatorOverview {
  campaigns: CampaignView[];
  today: TodayStats;
  legal: { start: string; end: string };
  pricePerPartUzs: number;
  maxPartsPerMessage: number;
  provider: {
    /** Kalit sozlanmagan — hech qanday SMS ketmaydi (fail-closed). */
    ready: boolean;
    reason: string;
    /** Webhook manzili sozlanganmi; yo'q bo'lsa holat 10 daqiqadan keyin so'raladi. */
    webhook: boolean;
  };
}

export interface PreviewRow {
  customerId: string;
  name: string;
  phone: string;
  text: string;
  parts: number;
  costUzs: number;
}

export interface SkippedRow {
  customerId: string;
  name: string;
  phone: string;
  reason: string;
}

export interface OperatorPreview {
  campaignId: string;
  audience: number;
  window: { ok: boolean; reason: string };
  parts: number;
  costUzs: number;
  samples: PreviewRow[];
  blocked: SkippedRow[];
}

export interface MessageRow {
  id: string;
  created_at: string;
  campaign_name: string;
  customer_name: string;
  phone: string;
  channel: OperatorChannel;
  status: string;
  result: CallResult;
  provider_status: string;
  parts: number;
  costUzs: number;
  message: string;
  reason: string;
}

function asRows<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/**
 * Rejadagi va rejaga kirmagan qatorlarni mijoz nomi/raqami bilan birga
 * qaytaradi — shunda administrator "kimga nima uchun bormadi"ni ko'radi.
 */
function shapePreview(plan: CampaignPlan): OperatorPreview {
  const byCustomer = new Map(plan.targets.map((target) => [target.customerId, target]));
  const samples: PreviewRow[] = plan.calls.slice(0, PREVIEW_SAMPLES).map((call) => ({
    customerId: call.customerId,
    name: byCustomer.get(call.customerId)?.name ?? "",
    phone: call.phone,
    text: call.text,
    parts: call.parts,
    costUzs: call.costUzs,
  }));
  const blocked: SkippedRow[] = plan.skipped
    .filter((item) => item.customerId)
    .slice(0, PREVIEW_SAMPLES)
    .map((item) => {
      const target = byCustomer.get(item.customerId);
      return {
        customerId: item.customerId,
        name: target?.name ?? "",
        phone: target?.phone ?? "",
        reason: item.reason,
      };
    });
  return {
    campaignId: plan.campaignId,
    audience: plan.audience,
    window: plan.window,
    parts: plan.parts,
    costUzs: plan.costUzs,
    samples,
    blocked,
  };
}

/* ------------------------------- so'rovlar -------------------------------- */

export const getOperatorOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<OperatorOverview> => {
    const businessId = await requirePermission(context.supabase, "settings.manage", DENIED);

    const [campaignsResult, todayResult] = await Promise.all([
      context.supabase
        .from("ai_operator_campaigns")
        .select(CAMPAIGN_COLUMNS)
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(50),
      context.supabase
        .from("ai_operator_calls")
        .select("status, parts, cost_uzs")
        .eq("business_id", businessId)
        .gte("created_at", localDayStart(new Date(), DEFAULT_BUSINESS_TZ).toISOString())
        .limit(2000),
    ]);
    if (campaignsResult.error) throw new Error(campaignsResult.error.message);

    const today: TodayStats = { sent: 0, delivered: 0, failed: 0, queued: 0, parts: 0, costUzs: 0 };
    for (const row of asRows<{ status: string; parts: number | null; cost_uzs: string | number | null }>(
      todayResult.data,
    )) {
      today.sent += 1;
      today.parts += Number(row.parts ?? 0);
      today.costUzs += Number(row.cost_uzs ?? 0);
      if (row.status === "completed") today.delivered += 1;
      else if (row.status === "failed" || row.status === "skipped") today.failed += 1;
      else today.queued += 1;
    }

    const provider = resolveSmsProvider();
    return {
      campaigns: asRows<CampaignView>(campaignsResult.data),
      today: { ...today, costUzs: Math.round(today.costUzs * 10000) / 10000 },
      legal: { start: LEGAL_WINDOW.start, end: LEGAL_WINDOW.end },
      pricePerPartUzs: SMS_PRICE_PER_PART_UZS,
      maxPartsPerMessage: MAX_SMS_PARTS,
      provider: {
        ready: provider.ok,
        reason: provider.reason,
        webhook: Boolean(smsCallbackUrl()),
      },
    };
  });

/**
 * Balans shlyuzdan so'raladi — interfeysda faqat tugma bosilganda chaqiriladi,
 * sahifa har ochilganda tarmoqqa chiqmaslik uchun.
 */
export const checkOperatorBalance = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requirePermission(context.supabase, "settings.manage", DENIED);
    return fetchSmsBalance();
  });

/* -------------------------------- kampaniya -------------------------------- */

const campaignInput = z.object({
  id: ID.optional(),
  name: z.string().trim().min(2).max(120),
  kind: z.enum(CAMPAIGN_KINDS),
  language: z.enum(OPERATOR_LANGUAGES).default("kaa"),
  channel: z.enum(OPERATOR_CHANNELS).default("sms"),
  window_start: HHMM.default(LEGAL_WINDOW.start),
  window_end: HHMM.default(LEGAL_WINDOW.end),
  lead_minutes: z.number().int().min(15).max(2880).default(120),
  days_inactive: z.number().int().min(7).max(365).default(60),
  max_calls_per_day: z.number().int().min(1).max(10).default(3),
});

/** Saqlangan konfiguratsiya SMS yuborishga yaramlimi — javob aniq bo'lsin. */
function campaignProblem(input: z.infer<typeof campaignInput>): string {
  if (input.channel !== "sms") {
    return "Ovozli qo'ng'iroq hali yoqilmagan: qoraqalpoqcha TTS topilmadi va kirish raqami sotilmaydi. SMS tanlang.";
  }
  if (!windowWithinLegalHours(input.window_start, input.window_end)) {
    return `Ish vaqti faqat ${LEGAL_WINDOW.start}–${LEGAL_WINDOW.end} oralig'ida bo'lishi mumkin.`;
  }
  return "";
}

export const saveOperatorCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => campaignInput.parse(input))
  .handler(async ({ data, context }): Promise<CampaignView> => {
    const businessId = await requirePermission(context.supabase, "settings.manage", DENIED);
    const problem = campaignProblem(data);
    if (problem) throw new Error(problem);

    const patch = {
      name: data.name,
      kind: data.kind,
      language: data.language,
      channel: data.channel,
      window_start: data.window_start,
      window_end: data.window_end,
      lead_minutes: data.lead_minutes,
      days_inactive: data.days_inactive,
      max_calls_per_day: data.max_calls_per_day,
      updated_at: new Date().toISOString(),
    };

    if (data.id) {
      // Faqat shu biznesning kampaniyasi: RLS'dan tashqari biz ham filtrlaymiz.
      const { data: existing } = await context.supabase
        .from("ai_operator_campaigns")
        .select("id")
        .eq("id", data.id)
        .eq("business_id", businessId)
        .maybeSingle();
      if (!existing) throw new Error("Kampaniya topilmadi.");
      const updated = await context.supabase
        .from("ai_operator_campaigns")
        .update(patch)
        .eq("id", data.id)
        .eq("business_id", businessId)
        .select(CAMPAIGN_COLUMNS);
      if (updated.error) throw new Error(updated.error.message);
      return savedRow(updated.data, "Kampaniya saqlanmadi.");
    }

    const inserted = await context.supabase
      .from("ai_operator_campaigns")
      .insert({ ...patch, business_id: businessId, status: "draft", created_by: context.userId })
      .select(CAMPAIGN_COLUMNS);
    if (inserted.error) throw new Error(inserted.error.message);
    return savedRow(inserted.data, "Kampaniya yaratilmadi.");
  });

function savedRow(data: unknown, message: string): CampaignView {
  const row = asRows<CampaignView>(data)[0];
  if (!row) throw new Error(message);
  return row;
}

const statusInput = z.object({ id: ID, status: z.enum(["approved", "paused", "finished"]) });

/**
 * Holat o'tishlari: draft/paused → approved → paused → ... → finished.
 * `finished` — oxirgi holat, orqaga qaytarilmaydi (tarix saqlanadi).
 */
export const setOperatorCampaignStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => statusInput.parse(input))
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(context.supabase, "settings.manage", DENIED);
    const { data: current } = await context.supabase
      .from("ai_operator_campaigns")
      .select("id, status, window_start, window_end, channel")
      .eq("id", data.id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (!current) throw new Error("Kampaniya topilmadi.");
    const row = current as { id: string; status: string; window_start: string; window_end: string; channel: string };
    if (row.status === "finished") throw new Error("Tugallangan kampaniyani qayta bo'lib bo'lmaydi — yangisini yarating.");

    if (data.status === "approved") {
      if (!windowWithinLegalHours(row.window_start, row.window_end)) {
        throw new Error(`Ish vaqti faqat ${LEGAL_WINDOW.start}–${LEGAL_WINDOW.end} oralig'ida bo'lishi mumkin.`);
      }
      if (row.channel !== "sms") throw new Error("Ovozli kanal hali ishlatilmaydi — SMSga o'tkazing.");
    }

    // Tasdiq sanasi faqat "approved"ga o'tishda yoziladi — keyin o'chirilmaydi.
    const nowIso = new Date().toISOString();
    const patch = {
      status: data.status,
      updated_at: nowIso,
      ...(data.status === "approved" ? { approved_by: context.userId, approved_at: nowIso } : {}),
    };
    const { error } = await context.supabase
      .from("ai_operator_campaigns")
      .update(patch)
      .eq("id", data.id)
      .eq("business_id", businessId);
    if (error) throw new Error(error.message);
    return { ok: true as const, status: data.status };
  });

/**
 * Kimlarga nima ketishini ko'rsatadi, HECH NARSA yubormaydi. Shu yerda
 * administrator roziliksiz mijozlarni ko'radi va ularni tanlay oladi.
 */
export const previewOperatorCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: ID }).parse(input))
  .handler(async ({ data, context }): Promise<OperatorPreview> => {
    const businessId = await requirePermission(context.supabase, "settings.manage", DENIED);
    const { data: row } = await context.supabase
      .from("ai_operator_campaigns")
      .select(CAMPAIGN_COLUMNS)
      .eq("id", data.id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (!row) throw new Error("Kampaniya topilmadi.");
    const campaign = row as CampaignRow;

    const { data: business } = await context.supabase
      .from("businesses")
      .select("name")
      .eq("id", businessId)
      .maybeSingle();
    const name = textOf((business as { name?: unknown } | null)?.name) || "KetaOne";

    // `now` — hozir: deraza yopiq bo'lsa sababi ko'rinadi, reja bo'sh qaytadi.
    const plan = await buildCampaignPlan(context.supabase, campaign, name, new Date());
    return shapePreview(plan);
  });

/** Yuborilgan xabarlar tarixi: matn, holat, qism va narx bilan (huquqiy iz). */
export const listOperatorMessages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ campaignId: ID.optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<MessageRow[]> => {
    const businessId = await requirePermission(context.supabase, "settings.manage", DENIED);
    const base = context.supabase
      .from("ai_operator_calls")
      .select(
        "id, created_at, customer_id, campaign_id, channel, phone, status, result, provider_status, parts, cost_uzs, message, reason",
      )
      .eq("business_id", businessId);
    const { data: rows, error } = await (data.campaignId ? base.eq("campaign_id", data.campaignId) : base)
      .order("created_at", { ascending: false })
      .limit(HISTORY_LIMIT);
    if (error) throw new Error(error.message);

    const calls = asRows<{
      id: string;
      created_at: string;
      customer_id: string | null;
      campaign_id: string;
      channel: OperatorChannel;
      phone: string;
      status: string;
      result: CallResult;
      provider_status: string;
      parts: number | null;
      cost_uzs: string | number | null;
      message: string | null;
      reason: string | null;
    }>(rows);
    if (!calls.length) return [];

    const customerIds = [...new Set(calls.map((call) => call.customer_id).filter((id): id is string => Boolean(id)))];
    const campaignIds = [...new Set(calls.map((call) => call.campaign_id))];
    const [customersResult, campaignsResult] = await Promise.all([
      customerIds.length
        ? context.supabase
            .from("customers")
            .select("id, full_name")
            .in("id", customerIds)
            .limit(customerIds.length)
        : Promise.resolve({ data: [] as unknown[], error: null }),
      context.supabase
        .from("ai_operator_campaigns")
        .select("id, name")
        .eq("business_id", businessId)
        .in("id", campaignIds)
        .limit(campaignIds.length),
    ]);
    const customerName = new Map(
      asRows<{ id: string; full_name: string | null }>(customersResult.data).map((row) => [
        row.id,
        row.full_name ?? "",
      ]),
    );
    const campaignName = new Map(
      asRows<{ id: string; name: string }>(campaignsResult.data).map((row) => [row.id, row.name]),
    );

    return calls.map((call) => ({
      id: call.id,
      created_at: call.created_at,
      campaign_name: campaignName.get(call.campaign_id) ?? "",
      customer_name: call.customer_id ? (customerName.get(call.customer_id) ?? "") : "",
      phone: call.phone,
      channel: call.channel,
      status: call.status,
      result: call.result,
      provider_status: call.provider_status ?? "",
      parts: Number(call.parts ?? 0),
      costUzs: Number(call.cost_uzs ?? 0),
      message: call.message ?? "",
      reason: call.reason ?? "",
    }));
  });

/* --------------------------------- rozilik -------------------------------- */

const consentInput = z.object({
  customerId: ID,
  granted: z.boolean(),
  /**
   * PQ-265: rozilik oldindan olingan bo'lishi shart. Administrator shu belgini
   * qo'ymasa rozilik yozilmaydi — interfeys "mijoz roziligini olganman"
   * tasdig'ini talab qiladi.
   */
  confirmedByOwner: z.boolean().default(false),
});

export const setOperatorConsent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => consentInput.parse(input))
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(context.supabase, "settings.manage", DENIED);
    if (data.granted && !data.confirmedByOwner) {
      throw new Error("Rozilikni faqat mijozning yozma/telmofon roziligini tasdiqlagan holda belgilash mumkin.");
    }

    // Mijoz shu biznesniki bo'lishi shart (FK'dan tashqari aniq xabar beramiz).
    const { data: customer } = await context.supabase
      .from("customers")
      .select("id")
      .eq("id", data.customerId)
      .eq("business_id", businessId)
      .maybeSingle();
    if (!customer) throw new Error("Mijoz topilmadi.");

    const nowIso = new Date().toISOString();
    const { error } = await context.supabase
      .from("ai_operator_consents")
      .upsert(
        {
          business_id: businessId,
          customer_id: data.customerId,
          channel: "sms",
          granted: data.granted,
          source: "manual",
          text_version: "v1",
          revoked_at: data.granted ? null : nowIso,
          updated_at: nowIso,
        },
        { onConflict: "business_id, customer_id, channel" },
      )
      .select("customer_id");
    if (error) throw new Error(error.message);
    return { ok: true as const, granted: data.granted };
  });

const resultInput = z.object({ id: ID, result: z.enum(CALL_RESULTS) });

/**
 * Mijoz javobini xodim belgilaydi (shlyuzda kiradigan SMS yo'q).
 * `opt_out` / `wrong_number` — rad etish: rozilik ham o'chiriladi, shunda
 * keyingi skaner bu mijozga hech narsa yubormaydi.
 */
export const markOperatorMessageResult = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => resultInput.parse(input))
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(context.supabase, "settings.manage", DENIED);
    const { data: row } = await context.supabase
      .from("ai_operator_calls")
      .select("id, customer_id")
      .eq("id", data.id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (!row) throw new Error("Yozuv topilmadi.");
    const call = row as { id: string; customer_id: string | null };

    const { error } = await context.supabase
      .from("ai_operator_calls")
      .update({ result: data.result, updated_at: new Date().toISOString() })
      .eq("id", call.id)
      .eq("business_id", businessId);
    if (error) throw new Error(error.message);

    const refuses = data.result === "opt_out" || data.result === "wrong_number";
    if (refuses && call.customer_id) {
      const nowIso = new Date().toISOString();
      const { error: consentError } = await context.supabase
        .from("ai_operator_consents")
        .upsert(
          {
            business_id: businessId,
            customer_id: call.customer_id,
            channel: "sms",
            granted: false,
            source: "call",
            text_version: "v1",
            revoked_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: "business_id, customer_id, channel" },
        )
        .select("customer_id");
      if (consentError) throw new Error(consentError.message);
    }
    return { ok: true as const, result: data.result, consentRevoked: refuses };
  });
