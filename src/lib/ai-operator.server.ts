/**
 * AI Operator — server qatlami.
 *
 * Bir marta ishga tushganda (`runOperatorScan`): tasdiqlangan SMS kampaniyalarini
 * oladi, auditoriyani CRM javallaridan yig'adi, sof modulga (`ai-operator.ts`)
 * beradi, natijani `ai_operator_calls`ga yozadi va shlyuzga yuboradi.
 *
 * Ikki qavatli himoya:
 *   1) yozuv avval `queued` holatida yaratiladi — SMS ketmasa ham tarix qoladi;
 *   2) holat webhook'dan kelmasa, 10 daqiqadan keyin `GET /sms/:id` bilan
 *      tekshiriladi — qator abadiy "navbatda" bo'lib qolmaydi.
 * Mavjud eslatma skaneriga (Telegram) tegilmaydi: bu — alohida yo'l, takrorlanish
 * `ai_operator_calls.dedup_key` + UNIQUE orqali ushlanadi.
 */
import { DEFAULT_BUSINESS_TZ } from "./booking";
import { localDateKey, localTime } from "./reminders";
import { sumUzsLabel } from "./ai-operator";
import {
  localDayStart,
  localKey,
  planCampaignCalls,
  type CampaignKind,
  type OperatorChannel,
  type OperatorLanguage,
  type PlannedCall,
  type SkippedTarget,
  type TargetRow,
} from "./ai-operator";
import type { DbClient } from "./pg-rest.server";
import {
  fetchSmsStatus,
  resolveSmsProvider,
  sendSms,
  smsStatusToCallStatus,
  smsStatusToResult,
  type SmsStatusEvent,
} from "./ai-operator.sms.server";

const SMS_PROVIDER = "smsxabarnoma";
/** Bitta skanerda bitta kampaniyadan eng ko'p bo'lganda shuncha SMS ketadi. */
const TICK_SEND_LIMIT = 50;
/** Auditoriya manbasi bir so'rovda o'qiladigan eng ko'p yozuv. */
const TARGET_LIMIT = 500;
/** Webhook kelmasa, shuncha daqiqadan eski yuborilgan xabar holati so'raladi. */
const RECONCILE_AFTER_MS = 10 * 60_000;
const RECONCILE_LIMIT = 40;

export interface CampaignRow {
  id: string;
  business_id: string;
  kind: CampaignKind;
  language: OperatorLanguage;
  channel: OperatorChannel;
  window_start: string;
  window_end: string;
  lead_minutes: number;
  days_inactive: number;
  max_calls_per_day: number;
}

interface CustomerRow {
  id: string;
  full_name: string | null;
  phone: string | null;
  erased_at: string | null;
  last_interaction_at?: string | null;
}

export interface CampaignPlan {
  campaignId: string;
  businessId: string;
  audience: number;
  calls: PlannedCall[];
  skipped: SkippedTarget[];
  window: { ok: boolean; reason: string };
  parts: number;
  costUzs: number;
  /**
   * Manba ro'yxati (reyjaga kirmaganlar bilan) — interfeys "kimlar e'tiborsiz
   * qoldi"ni ismi va raqami bilan ko'rsatishi uchun.
   */
  targets: TargetRow[];
}

export interface CampaignRunResult {
  sent: number;
  failed: number;
  deduped: number;
}

export interface OperatorScanResult {
  campaigns: number;
  sent: number;
  failed: number;
  deduped: number;
  reconciled: number;
  error?: string;
}

function asRows<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

/* ------------------------------ auditoriya ------------------------------- */

/**
 * Mijoz ma'lumotlarini alohida so'rov bilan oladi: `customers(full_name)`
 * embed'iga tayanmaymiz, chunki telefon va o'chirilgan belgisi ham kerak.
 */
async function loadCustomers(client: DbClient, ids: string[]): Promise<Map<string, CustomerRow>> {
  const map = new Map<string, CustomerRow>();
  if (!ids.length) return map;
  const { data } = await client
    .from("customers")
    .select("id, full_name, phone, erased_at")
    .in("id", ids)
    .limit(ids.length);
  for (const row of asRows<CustomerRow>(data)) map.set(row.id, row);
  return map;
}

/**
 * Qarzdorlik yozuvlarini bitta mijozga bitta xabarga yig'adi: ikki ta muddati
 * o'tgan to'lov uchun mijoz ikki SMS olmasligi kerak.
 */
function collapseDebtByCustomer(
  rows: { id: string; customer_id: string | null; amount: string | number | null; due_date: string | null }[],
): Map<string, { amount: number; dueDate: string; sourceId: string }> {
  const byCustomer = new Map<string, { amount: number; dueDate: string; sourceId: string }>();
  for (const row of rows) {
    const customerId = row.customer_id;
    if (!customerId) continue;
    const dueDate = String(row.due_date ?? "");
    const current = byCustomer.get(customerId);
    const amount = Number(row.amount ?? 0);
    if (!current) {
      byCustomer.set(customerId, { amount, dueDate, sourceId: row.id });
      continue;
    }
    current.amount += amount;
    // Eng eski muddat ko'rsatiladi — u huquqiy jihatdan eng muhimi.
    if (dueDate && (!current.dueDate || dueDate < current.dueDate)) current.dueDate = dueDate;
  }
  return byCustomer;
}

async function loadTargets(client: DbClient, campaign: CampaignRow, now: Date): Promise<TargetRow[]> {
  const todayKey = localDateKey(now, DEFAULT_BUSINESS_TZ);

  if (campaign.kind === "debt") {
    const { data } = await client
      .from("payments")
      .select("id, customer_id, amount, due_date")
      .eq("business_id", campaign.business_id)
      .eq("status", "pending")
      .lte("due_date", todayKey)
      .not("customer_id", "is", null)
      .limit(TARGET_LIMIT);
    const rows = asRows<{ id: string; customer_id: string | null; amount: string | number | null; due_date: string | null }>(data);
    const grouped = collapseDebtByCustomer(rows);
    const customers = await loadCustomers(client, [...grouped.keys()]);
    const targets: TargetRow[] = [];
    for (const [customerId, debt] of grouped) {
      const customer = customers.get(customerId);
      if (!customer) continue;
      targets.push({
        customerId,
        sourceId: debt.sourceId,
        phone: customer.phone,
        name: customer.full_name ?? "",
        erased: Boolean(customer.erased_at),
        dueDate: debt.dueDate,
        amountLabel: sumUzsLabel(debt.amount),
      });
    }
    return targets;
  }

  if (campaign.kind === "appointment") {
    const from = now.toISOString();
    const to = new Date(now.getTime() + campaign.lead_minutes * 60_000).toISOString();
    const { data } = await client
      .from("appointments")
      .select("id, customer_id, starts_at, service_name")
      .eq("business_id", campaign.business_id)
      .in("status", ["new", "confirmed"])
      .gte("starts_at", from)
      .lte("starts_at", to)
      .not("customer_id", "is", null)
      .limit(TARGET_LIMIT);
    const rows = asRows<{ id: string; customer_id: string | null; starts_at: string; service_name: string | null }>(data);
    const customers = await loadCustomers(client, rows.map((row) => row.customer_id ?? "").filter(Boolean));
    const targets: TargetRow[] = [];
    for (const row of rows) {
      const customerId = row.customer_id;
      if (!customerId) continue;
      const customer = customers.get(customerId);
      if (!customer) continue;
      targets.push({
        customerId,
        sourceId: row.id,
        phone: customer.phone,
        name: customer.full_name ?? "",
        erased: Boolean(customer.erased_at),
        startsAt: row.starts_at,
        dateLabel: localDateKey(new Date(row.starts_at), DEFAULT_BUSINESS_TZ),
        timeLabel: localTime(row.starts_at, DEFAULT_BUSINESS_TZ),
        serviceLabel: row.service_name ?? "",
      });
    }
    return targets;
  }

  // recontact: oxirgi aloqadan beri `days_inactive` kun o'tgan faol mijozlar.
  const cutoff = new Date(now.getTime() - campaign.days_inactive * 86_400_000).toISOString();
  const { data } = await client
    .from("customers")
    .select("id, full_name, phone, erased_at, last_interaction_at")
    .eq("business_id", campaign.business_id)
    .eq("status", "active")
    .lt("last_interaction_at", cutoff)
    .limit(TARGET_LIMIT);
  const rows = asRows<CustomerRow>(data);
  const todayKeyForDedup = localKey(now, DEFAULT_BUSINESS_TZ);
  return rows.map((row) => ({
    customerId: row.id,
    // Manba — mijozning o'zi; dedup kaliti kun bilan cheklangan.
    sourceId: row.id,
    phone: row.phone,
    name: row.full_name ?? "",
    erased: Boolean(row.erased_at),
    dueDate: `recontact-${todayKeyForDedup}`,
  }));
}

/* --------------------------------- reja ---------------------------------- */

export async function buildCampaignPlan(
  client: DbClient,
  campaign: CampaignRow,
  businessName: string,
  now: Date = new Date(),
): Promise<CampaignPlan> {
  const targets = await loadTargets(client, campaign, now);
  const customerIds = targets.map((target) => target.customerId);

  const [consentResult, placedResult, todayResult] = await Promise.all([
    customerIds.length
      ? client
          .from("ai_operator_consents")
          .select("customer_id, granted, revoked_at")
          .eq("business_id", campaign.business_id)
          .eq("channel", "sms")
          .in("customer_id", customerIds)
          .limit(customerIds.length)
      : Promise.resolve({ data: [] as unknown[], error: null }),
    client
      .from("ai_operator_calls")
      .select("dedup_key, attempt")
      .eq("campaign_id", campaign.id)
      .limit(1000),
    client
      .from("ai_operator_calls")
      .select("customer_id, created_at")
      .eq("campaign_id", campaign.id)
      .gte("created_at", localDayStart(now, DEFAULT_BUSINESS_TZ).toISOString())
      .limit(1000),
  ]);

  const consentByCustomer: Record<string, { granted?: boolean | null; revoked_at?: string | null }> = {};
  for (const row of asRows<{ customer_id: string; granted: boolean; revoked_at: string | null }>(consentResult.data)) {
    consentByCustomer[row.customer_id] = { granted: row.granted, revoked_at: row.revoked_at };
  }

  const placed = new Set<string>();
  for (const row of asRows<{ dedup_key: string; attempt: number }>(placedResult.data)) {
    placed.add(`${row.dedup_key}|${row.attempt}`);
  }

  const placedTodayByCustomer: Record<string, number> = {};
  for (const row of asRows<{ customer_id: string | null }>(todayResult.data)) {
    if (!row.customer_id) continue;
    placedTodayByCustomer[row.customer_id] = (placedTodayByCustomer[row.customer_id] ?? 0) + 1;
  }

  const plan = planCampaignCalls({
    campaign,
    targets,
    businessName,
    now,
    timeZone: DEFAULT_BUSINESS_TZ,
    consentByCustomer,
    placedTodayByCustomer,
    alreadyPlaced: (dedupKey, attempt) => placed.has(`${dedupKey}|${attempt}`),
  });

  const parts = plan.calls.reduce((acc, call) => acc + call.parts, 0);
  const costUzs = plan.calls.reduce((acc, call) => acc + call.costUzs, 0);
  return {
    campaignId: campaign.id,
    businessId: campaign.business_id,
    audience: targets.length,
    calls: plan.calls,
    skipped: plan.skipped,
    window: plan.window,
    parts,
    costUzs,
    targets,
  };
}

/* ------------------------------- yuborish -------------------------------- */

/**
 * Rejadagi har bir xabarni avval yozuvga, keyin shlyuzga beradi. Yozuv
 * bo'lmasa hisob-kitob yo'qoladi, shuning uchun tartib shu: insert → send → update.
 */
export async function sendCampaignPlan(
  client: DbClient,
  campaign: CampaignRow,
  plan: CampaignPlan,
): Promise<CampaignRunResult> {
  const result: CampaignRunResult = { sent: 0, failed: 0, deduped: 0 };
  for (const call of plan.calls.slice(0, TICK_SEND_LIMIT)) {
    const { data, error } = await client
      .from("ai_operator_calls")
      .insert({
        business_id: campaign.business_id,
        campaign_id: campaign.id,
        customer_id: call.customerId,
        source_id: call.sourceId,
        dedup_key: call.dedupKey.slice(0, 200),
        channel: "sms",
        phone: call.phone,
        status: "queued",
        attempt: call.attempt,
        scheduled_for: call.scheduledFor,
        provider: SMS_PROVIDER,
        message: call.text,
        parts: call.parts,
        cost_uzs: call.costUzs,
      })
      .select("id");
    const rowId = asRows<{ id: string }>(data)[0]?.id;
    if (error || !rowId) {
      // UNIQUE (campaign_id, dedup_key, attempt) — demak bu sabab yuborilgan.
      result.deduped += 1;
      continue;
    }

    const send = await sendSms({
      phone: call.phone,
      text: call.text,
      externalId: rowId,
      idempotencyKey: `${campaign.id}|${call.dedupKey}|${call.attempt}`,
    });

    if (!send.ok) {
      await client
        .from("ai_operator_calls")
        .update({ status: "failed", reason: send.error.slice(0, 500), parts: 0, cost_uzs: 0 })
        .eq("id", rowId);
      result.failed += 1;
      continue;
    }

    await client
      .from("ai_operator_calls")
      .update({
        status: smsStatusToCallStatus(send.status),
        provider_status: send.status.slice(0, 60),
        provider_call_id: send.id.slice(0, 200),
        parts: send.parts || call.parts,
        cost_uzs: send.costUzs || call.costUzs,
        reason: send.duplicate ? "Takroriy so'rov — shlyuz mavjud SMSni qaytardi" : "",
      })
      .eq("id", rowId);
    result.sent += 1;
  }
  return result;
}

/* --------------------------------- skaner -------------------------------- */

async function loadApprovedSmsCampaigns(client: DbClient): Promise<CampaignRow[]> {
  const { data } = await client
    .from("ai_operator_campaigns")
    .select("id, business_id, kind, language, channel, window_start, window_end, lead_minutes, days_inactive, max_calls_per_day")
    .eq("status", "approved")
    .eq("channel", "sms")
    .limit(200);
  return asRows<CampaignRow>(data);
}

async function loadBusinessNames(client: DbClient, ids: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!ids.length) return map;
  const { data } = await client.from("businesses").select("id, name").in("id", ids).limit(ids.length);
  for (const row of asRows<{ id: string; name: string | null }>(data)) map.set(row.id, row.name ?? "");
  return map;
}

/**
 * Yetkazib berilmagan holatlarni to'ldiradi: webhook ishlamasa yoki kalit
 * sozlanmagan bo'lsa shlyuzdan so'rab bilamiz.
 */
export async function reconcileSmsStatuses(client: DbClient, now: Date = new Date()): Promise<number> {
  const { data } = await client
    .from("ai_operator_calls")
    .select("id, provider_call_id, status")
    .eq("channel", "sms")
    .in("status", ["queued", "placed"])
    .not("provider_call_id", "is", null)
    .lte("created_at", new Date(now.getTime() - RECONCILE_AFTER_MS).toISOString())
    .limit(RECONCILE_LIMIT);
  let updated = 0;
  for (const row of asRows<{ id: string; provider_call_id: string | null }>(data)) {
    if (!row.provider_call_id) continue;
    const event = await fetchSmsStatus(row.provider_call_id);
    if (!event) continue;
    if (await applySmsStatusEvent(client, { ...event, externalId: row.id })) updated += 1;
  }
  return updated;
}

export async function runOperatorScan(client: DbClient, now: Date = new Date()): Promise<OperatorScanResult> {
  const provider = resolveSmsProvider();
  if (!provider.ok) return { campaigns: 0, sent: 0, failed: 0, deduped: 0, reconciled: 0, error: provider.reason };

  const campaigns = await loadApprovedSmsCampaigns(client);
  const names = await loadBusinessNames(client, campaigns.map((campaign) => campaign.business_id));

  let sent = 0;
  let failed = 0;
  let deduped = 0;
  for (const campaign of campaigns) {
    const plan = await buildCampaignPlan(client, campaign, names.get(campaign.business_id) ?? "", now);
    if (!plan.calls.length) continue;
    const run = await sendCampaignPlan(client, campaign, plan);
    sent += run.sent;
    failed += run.failed;
    deduped += run.deduped;
    await client.from("ai_operator_campaigns").update({ last_run_at: now.toISOString() }).eq("id", campaign.id);
  }

  const reconciled = await reconcileSmsStatuses(client, now);
  return { campaigns: campaigns.length, sent, failed, deduped, reconciled };
}

/* -------------------------------- webhook -------------------------------- */

/**
 * Shlyuz xabarini bizning yozuviga qo'yadi. `externalId` — bizning qator ID'si;
 * u bo'lmasa `provider_call_id` bo'yicha izlaymiz. Begona/yo'q IDga hech narsa
 * yozilmaydi (bu endpoint tashqaridan chaqiriladi).
 */
export async function applySmsStatusEvent(client: DbClient, event: SmsStatusEvent): Promise<boolean> {
  const status = smsStatusToCallStatus(event.status);
  const patch = {
    status,
    provider_status: event.status.slice(0, 60),
    parts: event.parts || 0,
    cost_uzs: event.costUzs || 0,
    result: status === "failed" ? smsStatusToResult(event.status) : undefined,
    reason: event.error ? event.error.slice(0, 500) : undefined,
  };

  if (event.externalId) {
    const { data } = await client
      .from("ai_operator_calls")
      .select("id")
      .eq("id", event.externalId)
      .eq("channel", "sms")
      .maybeSingle();
    if (!data) return false;
    const { error } = await client.from("ai_operator_calls").update(patch).eq("id", event.externalId);
    return !error;
  }

  if (!event.id) return false;
  const { data } = await client
    .from("ai_operator_calls")
    .select("id")
    .eq("provider_call_id", event.id)
    .eq("provider", SMS_PROVIDER)
    .maybeSingle();
  if (!data) return false;
  const { error } = await client.from("ai_operator_calls").update(patch).eq("id", (data as { id: string }).id);
  return !error;
}
