/**
 * Telephony adapter — bitta interfeys, ortida Plivo yoki Twilio.
 *
 * Nega alohida fayl: qoidalar (`ai-operator.ts`) providerga bog'liq bo'lmasligi
 * kerak — keyingi bosqichda ovozli AI platformaga (Vapi/Retell) o'tsak, bu fayl
 * almasxadadi, CRM tomoni o'zgarmaydi.
 *
 * Fail-closed: kalitlar to'liq bo'lmasa hech qanday so'rov ketmaydi va
 * `reason`da qaysi o'zgaruvchi yetishmagani yoziladi. Soxta "qo'ng'iroq
 * qilindi" holati yo'q.
 */
import { TELEPHONY_CAPABILITIES } from "./ai-operator.providers";
import type { CallResult, CallStatus } from "./ai-operator";

export type TelephonyProvider = "plivo" | "twilio";

export interface TelephonyConfig {
  provider: TelephonyProvider;
  /** Ko'rinadigan chiqish raqami — provider raqami (mahalliy UZ raqami sotilmaydi). */
  from: string;
  authId?: string;
  authToken?: string;
  accountSid?: string;
}

export type TelephonyResolution =
  | ({ configured: true } & TelephonyConfig)
  | { configured: false; provider: null; reason: string };

const ENV_LABEL: Record<string, string> = {
  PLIVO_AUTH_ID: "Plivo Auth ID",
  PLIVO_AUTH_TOKEN: "Plivo Auth Token",
  PLIVO_FROM_NUMBER: "Plivo raqami (+…)",
  TWILIO_ACCOUNT_SID: "Twilio Account SID",
  TWILIO_AUTH_TOKEN: "Twilio Auth Token",
  TWILIO_FROM_NUMBER: "Twilio raqami (+…)",
};

/**
 * Qaysi provider ishlatilishi: `AI_OPERATOR_TELEPHONY` to'g'ridan-to'g'ri
 * ko'rsatilsa — o'sha, bo'lmasa ikkalasi ham to'liq bo'lsa arzonroq Plivo.
 */
export function resolveTelephony(env: Record<string, string | undefined> = process.env): TelephonyResolution {
  const wanted = (env["AI_OPERATOR_TELEPHONY"] ?? "").trim().toLowerCase();
  const candidates: TelephonyProvider[] = wanted === "twilio" ? ["twilio"] : wanted === "plivo" ? ["plivo"] : ["plivo", "twilio"];

  for (const provider of candidates) {
    const capability = TELEPHONY_CAPABILITIES.find((c) => c.id === provider);
    if (!capability) continue;
    const missing = capability.envKeys.filter((key) => !(env[key] ?? "").trim());
    if (!missing.length) {
      if (provider === "plivo") {
        return {
          configured: true,
          provider: "plivo",
          authId: (env["PLIVO_AUTH_ID"] ?? "").trim(),
          authToken: (env["PLIVO_AUTH_TOKEN"] ?? "").trim(),
          from: (env["PLIVO_FROM_NUMBER"] ?? "").trim(),
        };
      }
      return {
        configured: true,
        provider: "twilio",
        accountSid: (env["TWILIO_ACCOUNT_SID"] ?? "").trim(),
        authToken: (env["TWILIO_AUTH_TOKEN"] ?? "").trim(),
        from: (env["TWILIO_FROM_NUMBER"] ?? "").trim(),
      };
    }
    if (wanted === provider) {
      return { configured: false, provider: null, reason: `Kalitlar to'liq emas: ${missing.map((k) => ENV_LABEL[k] ?? k).join(", ")}` };
    }
  }

  return {
    configured: false,
    provider: null,
    reason: "Telefon provider kalitlari sozlanmagan — Plivo yoki Twilio hisobi kerak",
  };
}

/* ------------------------------- qo'ng'iroq ------------------------------- */

export interface PlaceCallInput {
  to: string;
  /** Provider bu URL'dan XML oladi (ovoz + tugmalar). */
  answerUrl: string;
  statusCallbackUrl: string;
  config: TelephonyConfig;
}

export interface PlaceCallResult {
  ok: boolean;
  callId: string;
  error: string;
}

function basicAuth(user: string, secret: string): string {
  return Buffer.from(`${user}:${secret}`, "utf8").toString("base64");
}

/** Chiqish qo'ng'irog'ini boshlaydi. Provider javobidagi ID saqlanadi — keyingi
 * webhook shu ID orqali qatorni topadi. Bu funksiya faqat kalitlar to'liq
 * bo'lgan chaqiruvda ishlaydi: sozlanmagan muhitda so'rov ketmaydi.
 */
export async function placeCall(input: PlaceCallInput): Promise<PlaceCallResult> {
  if (input.config.provider === "plivo") return placePlivoCall(input);
  return placeTwilioCall(input);
}

async function placePlivoCall({ to, answerUrl, statusCallbackUrl, config }: PlaceCallInput): Promise<PlaceCallResult> {
  const body = new URLSearchParams({
    from_: config.from,
    to,
    answer_url: answerUrl,
    answer_method: "POST",
    status_code_url: statusCallbackUrl,
    hangup_url: statusCallbackUrl,
  });
  try {
    const response = await fetch(`https://api.plivo.com/v1/Account/${config.authId}/Call/`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth(config.authId ?? "", config.authToken ?? "")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });
    const text = await response.text();
    const json = parseJson(text);
    if (!response.ok) {
      return { ok: false, callId: "", error: `${response.status}: ${field(json, "error") || truncate(text)}` };
    }
    return { ok: true, callId: field(json, "request_id") || field(json, "message_id"), error: "" };
  } catch (error) {
    return { ok: false, callId: "", error: errorMessage(error) };
  }
}

async function placeTwilioCall({ to, answerUrl, statusCallbackUrl, config }: PlaceCallInput): Promise<PlaceCallResult> {
  const body = new URLSearchParams({
    To: to,
    From: config.from,
    Url: answerUrl,
    Method: "POST",
    StatusCallback: statusCallbackUrl,
    StatusCallbackEvent: "completed",
  });
  try {
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Calls.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth(config.accountSid ?? "", config.authToken ?? "")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      },
    );
    const text = await response.text();
    const json = parseJson(text);
    if (!response.ok) {
      return { ok: false, callId: "", error: `${response.status}: ${field(json, "message") || truncate(text)}` };
    }
    return { ok: true, callId: field(json, "sid"), error: "" };
  } catch (error) {
    return { ok: false, callId: "", error: errorMessage(error) };
  }
}

/* --------------------------------- XML ----------------------------------- */

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Javob XML'i: audio bizning endpoint'dan (provider TTS'ida uz/kaa yo'q),
 * tugma bosish `GetDigits`/`Gather` orqali — STT talab qilmaydi, shuning
 * uchun MVP'ning natijalari haqiqiy va tekshiriladigan.
 */
export function buildAnswerXml(
  provider: TelephonyProvider,
  input: { audioUrl: string; digitsActionUrl: string; timeoutSeconds?: number },
): string {
  const audio = escapeXml(input.audioUrl);
  const action = escapeXml(input.digitsActionUrl);
  const timeout = String(Math.min(Math.max(input.timeoutSeconds ?? 8, 2), 15));
  if (provider === "plivo") {
    return `<Response><GetDigits numDigits="1" timeout="${timeout}" action="${action}" method="POST"><Play>${audio}</Play></GetDigits></Response>`;
  }
  return `<Response><Gather numDigits="1" timeout="${timeout}" action="${action}" method="POST"><Play>${audio}</Play></Gather><Hangup/></Response>`;
}

/* ------------------------------ webhook'lard ------------------------------ */

type Params = Record<string, string>;

/** Provider xisobotini umumiy holatga keltiradi (status, davomiqlik, narx). */
export function normalizeStatusCallback(provider: TelephonyProvider, params: Params): {
  callId: string;
  status: CallStatus;
  result: CallResult;
  durationSeconds: number;
  /** Provider o'zi hisoblagan narx yo'q bo'lsa — 0; chaqiruvchi minut narxidan hisoblaydi. */
  costUsd: number;
  reason: string;
} {
  const callId = pick(params, provider === "plivo" ? ["CallUUID", "call_uuid", "RequestID"] : ["CallSid", "call_sid"]);
  const raw = (pick(params, ["CallStatus", "call_status", "HangupCause", "hangup_cause"]) || "").toLowerCase();
  const durationRaw = Number(pick(params, ["CallDuration", "call_duration", "Duration", "duration", "BillDuration"]) || "0");
  const durationSeconds = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : 0;
  const priceRaw = pick(params, ["Price", "price"]);
  const priceUnit = pick(params, ["PriceUnit", "price_unit"]).toLowerCase();
  const price = Number(priceRaw);
  const costUsd = Number.isFinite(price) && price > 0 && (!priceUnit || priceUnit.includes("usd")) ? price : 0;

  const failed = ["failed", "canceled", "busy", "no_answer", "not_reachable", "rejected", "cancelled"];
  const status: CallStatus = failed.includes(raw) ? "failed" : raw === "ringing" || raw === "in_progress" || raw === "inprogress" ? "answered" : raw === "completed" ? "completed" : "placed";
  const result: CallResult = raw === "busy" || raw === "no_answer" || raw === "not_reachable" ? "not_reachable" : "unknown";

  return { callId, status, result, durationSeconds, costUsd, reason: raw || "provider status bermadi" };
}

/**
 * Mijoz bosgan tugma → natija.
 * 1 = tasdiqladi/to'laydi, 2 = boshqa vaqt so'radi, 0 = xodim bilan gaplashish,
 * 9 = endi qo'ng'iroq qilmang (rad etish), 3 = raqam noto'g'ri.
 */
export function digitsToResult(digits: string | null | undefined): CallResult {
  switch ((digits ?? "").trim()) {
    case "1":
      return "paid_promise";
    case "2":
      return "reschedule";
    case "0":
      return "human_requested";
    case "9":
      return "opt_out";
    case "3":
      return "wrong_number";
    default:
      return "not_reachable";
  }
}

/* -------------------------------- yordamchilar ---------------------------- */

function pick(params: Params, keys: string[]): string {
  for (const key of keys) {
    const value = params[key];
    if (value) return String(value);
  }
  return "";
}

function parseJson(text: string): Record<string, unknown> | null {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Javobdagi maydonni satrga aylantiradi (index imzosi bilan xato chiqmasin). */
function field(json: Record<string, unknown> | null, key: string): string {
  const value = json?.[key];
  return value === undefined || value === null ? "" : String(value);
}

function truncate(value: string): string {
  return value.length > 240 ? `${value.slice(0, 240)}…` : value;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
