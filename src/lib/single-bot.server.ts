/**
 * Single-bot mode. The platform serves ONE Telegram bot whose token lives in the
 * TELEGRAM_BOT_TOKEN server secret. No token is ever stored in the database or
 * exposed to the browser.
 */
import { createHmac } from "node:crypto";

import { readEnv } from "./runtime-env";
import { getMe, getWebhookInfo, webhookBaseUrl } from "./telegram.server";

export const SINGLE_WEBHOOK_PATH = "/api/public/telegram/webhook";

/**
 * Secret Telegram has to echo back in `x-telegram-bot-api-secret-token`.
 * TELEGRAM_WEBHOOK_SECRET wins when it is set, so the secret can be rotated
 * without touching the bot token; otherwise it is derived from the token by
 * HMAC, which needs no extra configuration and never leaves the server.
 * scripts/telegram-setup.mjs repeats this exact formula — keep both in step.
 */
export function singleBotHeaderSecret(token: string): string {
  const explicit = readEnv("TELEGRAM_WEBHOOK_SECRET");
  if (explicit) return explicit;
  return createHmac("sha256", token).update("telegram-webhook").digest("base64url");
}

export function singleWebhookUrl(): string {
  return `${webhookBaseUrl()}${SINGLE_WEBHOOK_PATH}`;
}

export function singleBotToken(): string {
  // Javobdan keyin ishlaydigan ishlarda (cron hisobot, webhook foni) `process.env`
  // bo'sh qoladi — kalit bitta nuqtadan o'qiladi.
  const token = readEnv("TELEGRAM_BOT_TOKEN");
  if (!token) {
    console.error("[telegram] TELEGRAM_BOT_TOKEN is not configured");
    throw new Error("Telegram boti vaqtincha sozlanmagan — administratorga murojaat qiling.");
  }
  return token.trim();
}

let businessIdCache: { at: number; value: string } | null = null;
const BUSINESS_TTL_MS = 300_000;

/** The single workspace that owns every conversation. Cached to keep the webhook fast. */
export async function singleBusinessId(): Promise<string> {
  if (businessIdCache && Date.now() - businessIdCache.at < BUSINESS_TTL_MS)
    return businessIdCache.value;
  const { supabaseAdmin } = await import("@/lib/platform.server");
  const { data, error } = await supabaseAdmin
    .from("businesses")
    .select("id")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("No business workspace exists yet");
  businessIdCache = { at: Date.now(), value: data.id };
  return data.id;
}

/**
 * Telegram bir xil `update_id`ni javob kechiksa yoki xato qaytsa qayta yuboradi.
 * Qayta kelgan update'ni qayta ishlash mijozga ikkinchi (uchinchi) xabar degani.
 * `telegram_updates` jadvali shuning uchun bor: PK `(business_id, update_id)`.
 *
 * Yutumli da'vo: qator bizniki bo'lsa `true`, allaqachon yozilgan bo'lsa `false`.
 * Dedup o'zi ishlamay qolsa (DB xatosi) xabarni yo'qotmaymiz — davom etamiz, chunki
 * takrorlangan xabar yo'qolgan xabardan yengilroq xato.
 */
export async function claimTelegramUpdate(update: {
  update_id?: number;
  callback_query?: unknown;
  message?: unknown;
}): Promise<boolean> {
  const updateId = update.update_id;
  if (typeof updateId !== "number" || !Number.isInteger(updateId)) return true;
  try {
    const { supabaseAdmin } = await import("@/lib/platform.server");
    const businessId = await singleBusinessId();
    const kind = update.callback_query ? "callback" : update.message ? "message" : "other";
    // Payload ustuni NOT NULL, lekin mijoz matnini yozmaymiz — jadval o'sib, hech
    // kim o'qimaydigan holat yomon.
    const { data, error } = await supabaseAdmin
      .from("telegram_updates")
      .upsert(
        { business_id: businessId, update_id: updateId, payload: { kind } },
        { onConflict: "business_id,update_id", ignoreDuplicates: true },
      )
      .select("update_id")
      .maybeSingle();
    if (error) {
      console.error("[telegram-dedup] da'vo yozuv xatosi", error.message);
      return true;
    }
    return Boolean(data);
  } catch (error) {
    console.error("[telegram-dedup] o'tkazib yuborildi", error);
    return true;
  }
}

export type BotWebhookState = "not_configured" | "ok" | "missing" | "wrong_url" | "unreachable";

export type BotWebhookStatus = {
  /** TELEGRAM_BOT_TOKEN mavjud va Telegram uni qabul qilyapti. */
  configured: boolean;
  username: string | null;
  webhook: BotWebhookState;
  pendingUpdates: number;
  /** Telegramning oxirgi yetkazish xatosi — maxfiy ma'lumot yo'q, faqat sabab. */
  lastError: string | null;
};

const NOT_CONFIGURED: BotWebhookStatus = {
  configured: false,
  username: null,
  webhook: "not_configured",
  pendingUpdates: 0,
  lastError: null,
};

let statusCache: { at: number; value: BotWebhookStatus } | null = null;
const STATUS_TTL_MS = 60_000;

/**
 * Read-only bot health for the CRM status card. setWebhook is deliberately NOT
 * called from a request: pointing the production webhook is an admin action that
 * runs through scripts/telegram-setup.mjs with explicit approval.
 */
export async function inspectSingleBotWebhook(): Promise<BotWebhookStatus> {
  if (statusCache && Date.now() - statusCache.at < STATUS_TTL_MS) return statusCache.value;
  if (!readEnv("TELEGRAM_BOT_TOKEN")) {
    return NOT_CONFIGURED;
  }
  const token = singleBotToken();
  try {
    const [me, info] = await Promise.all([getMe(token), getWebhookInfo(token)]);
    const expected = singleWebhookUrl();
    const status: BotWebhookStatus = {
      configured: true,
      username: me.username ?? null,
      webhook: !info.url ? "missing" : info.url === expected ? "ok" : "wrong_url",
      pendingUpdates: info.pending_update_count ?? 0,
      lastError: info.last_error_message ?? null,
    };
    statusCache = { at: Date.now(), value: status };
    return status;
  } catch (error) {
    console.error("[telegram] bot status check failed", error);
    return { ...NOT_CONFIGURED, lastError: "unreachable" };
  }
}
