/**
 * AI Operator — SMS shlyuzi (smsxabarnoma.uz) adapteri.
 *
 * Hammasi bitta joyda: agar kalit bo'lmasa funksiyalar tarmoqqa chiqmaydi va
 * aniq sabab qaytaradi (fail-closed). Shuning uchun sozlanmagan muhitda
 * "yuborildi" degan yozuv hech qachon paydo bo'lmaydi.
 *
 * Shlyuz shartlari (2026-11-21, https://smsxabarnoma.uz/docs):
 *   POST /sms/send  — body {phone, text, externalId, callbackUrl}, sarlavha X-API-Key
 *   GET  /sms/:id   — holat; GET /balance — qoldiq va narx
 *   Idempotency-Key — tarmoq uzilganda ikkinchi marta yuborilmaydi
 *   Narx: 1 qism = 60 so'm, FAILED bo'lsa pul qaytadi
 *   Keladigan SMS (mijoz javobi) yo'q — rad etish interfeysda belgilanadi.
 */
import { smsPartCount } from "./ai-operator";

export const SMSABARNOMA_BASE_URL = "https://smsxabarnoma.uz/api/v1";

/** Xabarcha eng ko'p bo'lganda nechta qismga bo'linsin (iqtisodiy shim). */
export const MAX_SMS_PARTS = 3;

/** Webhook kaliti — shlyuz uni `x-webhook-secret` sarlavhasida qaytaradi deb so'raladi. */
export const SMS_WEBHOOK_HEADER = "x-webhook-secret";

export interface SmsProviderStatus {
  ok: boolean;
  /** Sozlanmagan sababi — interfeysda ko'rsatiladi ("Kalit: SMSXABARNOMA_API_KEY yo'q"). */
  reason: string;
  apiKey: string;
  baseUrl: string;
  webhookSecret: string;
}

type Env = Record<string, string | undefined>;

export function resolveSmsProvider(env: Env = process.env): SmsProviderStatus {
  const apiKey = (env["SMSXABARNOMA_API_KEY"] ?? "").trim();
  const baseUrl = (env["SMSXABARNOMA_BASE_URL"] ?? "").trim() || SMSABARNOMA_BASE_URL;
  const webhookSecret = (env["AI_OPERATOR_WEBHOOK_SECRET"] ?? "").trim();
  if (!apiKey) {
    return { ok: false, reason: "SMSXABARNOMA_API_KEY sozlanmagan — SMS yuborilmaydi", apiKey: "", baseUrl, webhookSecret };
  }
  return { ok: true, reason: "", apiKey, baseUrl, webhookSecret };
}

/** Yuborishdan oldingi tekshiruvlar — xato so'rov shlyuzga yetib bormasin. */
export function smsSendGuard(text: string, phone: string): string {
  if (!phone) return "Raqam bo'sh";
  if (!text.trim()) return "Matn bo'sh";
  const parts = smsPartCount(text);
  if (parts === 0) return "Matn bo'sh";
  if (parts > MAX_SMS_PARTS) return `Xabar juda uzun (${parts} qism, chegarasi ${MAX_SMS_PARTS})`;
  return "";
}

export interface SmsSendInput {
  phone: string;
  text: string;
  /** Bizning yozuv ID'si — webhook shu kalit bilan qaytib keladi. */
  externalId: string;
  /** Ikki marta yuborishdan himoya kaliti (shlyuz hisobimizda noyob bo'lishi shart). */
  idempotencyKey: string;
}

export interface SmsSendResult {
  ok: boolean;
  /** Shlyuzdagi SMS ID'si (provider_call_id sifatida saqlanadi). */
  id: string;
  status: string;
  parts: number;
  /** Shlyuz hisoblagan narx, so'mda. */
  costUzs: number;
  /** Kalit allaqachon ishlatilgan — yangi SMS yaratilmadi, pul yechilmadi. */
  duplicate: boolean;
  error: string;
}

function failed(error: string): SmsSendResult {
  return { ok: false, id: "", status: "", parts: 0, costUzs: 0, duplicate: false, error };
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function numOf(value: unknown): number {
  const parsed = Number(textOf(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Bitta SMS yuboradi. Tarmoq xatoligi 500 qaytmasdan `ok:false` bo'ladi —
 * chaqiruvchi qatorni `failed` holatida qoldiradi va sababni yozadi.
 */
export async function sendSms(
  input: SmsSendInput,
  env: Env = process.env,
): Promise<SmsSendResult> {
  const provider = resolveSmsProvider(env);
  if (!provider.ok) return failed(provider.reason);

  const blocked = smsSendGuard(input.text, input.phone);
  if (blocked) return failed(blocked);

  const callbackUrl = smsCallbackUrl(env);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(`${provider.baseUrl}/sms/send`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "X-API-Key": provider.apiKey,
        "Content-Type": "application/json",
        "Idempotency-Key": input.idempotencyKey.slice(0, 200),
      },
      body: JSON.stringify({
        phone: input.phone,
        text: input.text,
        externalId: input.externalId,
        ...(callbackUrl ? { callbackUrl } : {}),
      }),
    });
    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok) {
      const code = textOf(payload?.["code"]) || textOf(payload?.["error"]);
      return failed(`Shlyuz javobi ${response.status}${code ? `: ${code}` : ""}`);
    }
    const status = textOf(payload?.["status"]);
    return {
      ok: true,
      id: textOf(payload?.["id"]),
      status,
      parts: numOf(payload?.["parts"]),
      costUzs: numOf(payload?.["cost"]),
      duplicate: payload?.["duplicate"] === true,
      error: "",
    };
  } catch (error) {
    return failed(error instanceof Error ? `Shlyuzga bo'lanmadi: ${error.message}` : "Shlyuzga bo'lanmadi");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Webhook manzili. Shlyuz imzo yubormaydi, shuning uchun tekshiruv kalitini
 * URL'ga biz qo'yamiz. Kalit yoki sayt manzili sozlanmagan bo'lsa `callbackUrl`
 * jo'natilmaydi — holat keyin `GET /sms/:id` orqali so'raladi.
 */
export function smsCallbackUrl(env: Env = process.env): string {
  const base = (env["PUBLIC_APP_URL"] ?? "").trim().replace(/\/+$/, "");
  const secret = (env["AI_OPERATOR_WEBHOOK_SECRET"] ?? "").trim();
  if (!base || !secret) return "";
  return `${base}/api/public/ai-operator/sms-status?t=${encodeURIComponent(secret)}`;
}

export interface SmsBalance {
  ok: boolean;
  balanceUzs: number;
  pricePerPartUzs: number;
  monthlyFeeUzs: number;
  error: string;
}

/** Balans va narx — sahifadagi "pul bor-yo'qligi" indikatori shu yerdan. */
export async function fetchSmsBalance(env: Env = process.env): Promise<SmsBalance> {
  const provider = resolveSmsProvider(env);
  if (!provider.ok) return { ok: false, balanceUzs: 0, pricePerPartUzs: 0, monthlyFeeUzs: 0, error: provider.reason };
  try {
    const response = await fetch(`${provider.baseUrl}/balance`, {
      headers: { "X-API-Key": provider.apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!response.ok) return { ok: false, balanceUzs: 0, pricePerPartUzs: 0, monthlyFeeUzs: 0, error: `Balans so'rovi ${response.status}` };
    return {
      ok: true,
      balanceUzs: numOf(payload?.["balance"]),
      pricePerPartUzs: numOf(payload?.["pricePerSms"]),
      monthlyFeeUzs: numOf(payload?.["monthlyFee"]),
      error: "",
    };
  } catch (error) {
    return {
      ok: false,
      balanceUzs: 0,
      pricePerPartUzs: 0,
      monthlyFeeUzs: 0,
      error: error instanceof Error ? error.message : "Balans so'rovi bajarilmadi",
    };
  }
}

/* -------------------------------- webhook --------------------------------- */

export interface SmsStatusEvent {
  id: string;
  externalId: string;
  phone: string;
  status: string;
  parts: number;
  costUzs: number;
  error: string;
}

/**
 * Webhook so'rovini tekshiradi. Shlyuz imzo yubormaydi, shuning uchun kalitni
 * biz qo'yamiz: `callbackUrl`ni yo'llaymiz, shlyuz uni `?t=` yoki
 * `x-webhook-secret` sarlavhasi bilan qaytaradi deb kutiladi. Kalit
 * sozlanmagan bo'lsa — istalgan POST rad etiladi (fail-closed).
 */
export async function smsWebhookAuthorized(request: Request, env: Env = process.env): Promise<boolean> {
  if (request.method !== "POST") return false;
  const expected = (env["AI_OPERATOR_WEBHOOK_SECRET"] ?? "").trim();
  if (!expected) return false;
  const provided =
    request.headers.get(SMS_WEBHOOK_HEADER) ??
    new URL(request.url).searchParams.get("t") ??
    "";
  const { matchesSecret } = await import("@/lib/secure-compare.server");
  return matchesSecret(provided, expected);
}

/** Webhook jismidan ishlatiladigan maydonlarni chiqarib oladi (noma'lum kalitlar e'tiborsiz). */
export function parseSmsWebhook(payload: unknown): SmsStatusEvent | null {
  if (!payload || typeof payload !== "object") return null;
  const body = payload as Record<string, unknown>;
  const id = textOf(body["id"]);
  const status = textOf(body["status"]);
  if (!id || !status) return null;
  return {
    id,
    externalId: textOf(body["externalId"]),
    phone: textOf(body["phone"]),
    status,
    parts: numOf(body["parts"]),
    costUzs: numOf(body["cost"]),
    error: textOf(body["error"]),
  };
}

/** Shlyuz holati → bizning `status`. UNDELIVERED yetkazilmagan, lekin pul yechilgan holat. */
export function smsStatusToCallStatus(status: string): "queued" | "placed" | "completed" | "failed" {
  const value = (status ?? "").toUpperCase();
  if (value === "DELIVERED") return "completed";
  if (value === "FAILED" || value === "UNDELIVERED") return "failed";
  if (value === "SENT" || value === "ASSIGNED") return "placed";
  return "queued";
}

/** Natija: yetkazilmasa mijozga hech narsa bormadi — CRM'da "bog'ib bo'lmadi". */
export function smsStatusToResult(status: string): "unknown" | "not_reachable" {
  const value = (status ?? "").toUpperCase();
  if (value === "FAILED" || value === "UNDELIVERED") return "not_reachable";
  return "unknown";
}

/**
 * Webhook kelmasa (kalit sozlanmagan yoki shlyuz urinishlari tugasa) holat
 * shu so'rov bilan to'ldiriladi — qator abadiy `queued` bo'lib qolmaydi.
 */
export async function fetchSmsStatus(
  smsId: string,
  env: Env = process.env,
): Promise<SmsStatusEvent | null> {
  const provider = resolveSmsProvider(env);
  if (!provider.ok || !smsId) return null;
  try {
    const response = await fetch(`${provider.baseUrl}/sms/${encodeURIComponent(smsId)}`, {
      headers: { "X-API-Key": provider.apiKey },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    return parseSmsWebhook(await response.json().catch(() => null));
  } catch {
    return null;
  }
}
