const TELEGRAM_API = "https://api.telegram.org";

/** Production host. PUBLIC_APP_URL overrides it per environment (preview, self-hosting). */
export const DEFAULT_PUBLIC_URL = "https://keta.one";

/** Public base URL Telegram must call. */
export function webhookBaseUrl(): string {
  return (process.env["PUBLIC_APP_URL"]?.trim() || DEFAULT_PUBLIC_URL).replace(/\/$/, "");
}

/**
 * Bot so'rov URL'ida token turadi, shuning uchun xatolik matni logga yoki
 * foydalanuvchiga chiqarib yuborilmasligi oldin undan token o'chiriladi.
 */
export function scrubTelegramToken(value: string, token: string): string {
  return token ? value.split(token).join("[token]") : value;
}

export class TelegramError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Calls the Telegram Bot API with a specific business bot token. */
export async function telegramCall<T = unknown>(
  token: string,
  method: string,
  body: Record<string, unknown> = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${TELEGRAM_API}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error(`[telegram] ${method} network failure`, scrubTelegramToken(reason, token));
    throw new TelegramError("Telegram could not be reached. Please try again.", 0);
  }

  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    result?: T;
    description?: string;
  };
  if (!response.ok || !payload.ok) {
    const description = scrubTelegramToken(
      payload.description ?? `Telegram ${method} failed`,
      token,
    );
    console.error(`[telegram] ${method} rejected (${response.status})`, description);
    throw new TelegramError(description, response.status);
  }
  return payload.result as T;
}

export type TelegramBotInfo = {
  id: number;
  username: string;
  first_name: string;
};

export type TelegramWebhookInfo = {
  url: string;
  pending_update_count: number;
  last_error_message?: string;
  last_error_date?: number;
};

export async function getMe(token: string) {
  return telegramCall<TelegramBotInfo>(token, "getMe");
}

export async function getWebhookInfo(token: string) {
  return telegramCall<TelegramWebhookInfo>(token, "getWebhookInfo");
}

export async function sendTelegramMessage(token: string, chatId: string | number, text: string) {
  return telegramCall<{ message_id: number }>(token, "sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
}

/** Xabarni chatdan o'chiradi. Muvaffaqiyatsizlikni jim o'tkazamiz: xabar allaqachon
 *  yo'q bo'lishi yoki botning o'chirish huquqi bo'lmasligi mumkin. */
export async function deleteMessage(
  token: string,
  chatId: string | number,
  messageId: string | number,
) {
  try {
    await telegramCall(token, "deleteMessage", { chat_id: chatId, message_id: Number(messageId) });
  } catch (error) {
    console.error("[telegram] deleteMessage failed", error);
  }
}

export async function editMessageText(
  token: string,
  chatId: string | number,
  messageId: string | number,
  text: string,
) {
  return telegramCall(token, "editMessageText", {
    chat_id: chatId,
    message_id: Number(messageId),
    text,
    parse_mode: "HTML",
  });
}

/** Foto xabarlarda `editMessageText` ishlamaydi — Telegram 400 «there is no text in the
 *  message to edit» deydi. Ular uchun tagdagi yozuv (caption) almashtiriladi. */
export async function editMessageCaption(
  token: string,
  chatId: string | number,
  messageId: string | number,
  text: string,
) {
  return telegramCall(token, "editMessageCaption", {
    chat_id: chatId,
    message_id: Number(messageId),
    caption: text,
    parse_mode: "HTML",
  });
}

/**
 * Kartochkaning sarlavhasini yangilaydi — oddiy xabar bo'lsa matn, skrinshot
 * foto bo'lsa caption. Xato yutiladi: baza yozuvi allaqachon bo'lgan, ko'rinish
 * bo'lmasa egasi «amal bajarilmadi» deb qayta bosmasligi kerak.
 */
export async function replaceMessageHeadline(
  token: string,
  chatId: string | number,
  messageId: string | number,
  text: string,
): Promise<void> {
  try {
    await editMessageText(token, chatId, messageId, text);
    return;
  } catch {
    // Foto kartochka — caption'ga o'tamiz.
  }
  try {
    await editMessageCaption(token, chatId, messageId, text);
  } catch (error) {
    console.error("[telegram] replaceMessageHeadline failed", error);
  }
}

/** Xabar ostidagi tugmalarni o'chiradi (amallar bajarilgandan keyin qayta bosilmasligi uchun). */
export async function removeInlineButtons(
  token: string,
  chatId: string | number,
  messageId: string | number,
) {
  try {
    await telegramCall(token, "editMessageReplyMarkup", {
      chat_id: chatId,
      message_id: Number(messageId),
      reply_markup: { inline_keyboard: [] },
    });
  } catch (error) {
    console.error("[telegram] editMessageReplyMarkup failed", error);
  }
}

/**
 * «… yozmoqda» indikatori. Uzoq ish (savolga javob, ovozni tanib olish)
 * boshlanishida yuboriladi — Telegram uni ~5 sekund ushlaydi, shundan keyin
 * odam javob kelishini kutib turishini biladi. Xato bo'lsa jim o'tamiz:
 * indikator yo'qligi javobni bildirmaydi.
 */
export async function sendChatAction(
  token: string,
  chatId: string | number,
  action: "typing" | "record_audio" = "typing",
): Promise<void> {
  try {
    await telegramCall(token, "sendChatAction", { chat_id: chatId, action });
  } catch (error) {
    console.error("[telegram] sendChatAction failed", scrubTelegramToken(String(error), token));
  }
}

/** parse_mode=HTML xabarlarga foydalanuvchi matnini joylashtirishda bu majburiy. */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* --------------------------------- fayllar --------------------------------- */

/** Ovoz yozuvi uchun yetarli chegara: 60 sekundlik opus ~480 KB. */
export const TELEGRAM_FILE_MAX_BYTES = 2 * 1024 * 1024;

export type TelegramFileInfo = {
  file_id?: string;
  file_unique_id?: string;
  file_size?: number;
  file_path?: string;
};

/**
 * Yuklab olish URL'i. `file_path` Telegram javobidan keladi, lekin unga ham
 * ishonmaymiz: `..` va boshlang'ich slash qatnashsa — manzil rad etiladi.
 */
export function telegramFileUrl(token: string, filePath: string): string {
  const clean = filePath.replace(/^\/+/, "");
  if (!clean || clean.split("/").includes("..")) {
    throw new TelegramError("Telegram file path is not usable", 400);
  }
  return `${TELEGRAM_API}/file/bot${token}/${clean}`;
}

/**
 * Botga yuborilgan faylni (ovoz, hujjat) yuklab oladi. `getFile` vaqtincha
 * manzil beradi — shu sababli natija darhol xotiraga olinadi, saqlanmaydi.
 */
export async function downloadTelegramFile(
  token: string,
  fileId: string,
  maxBytes: number = TELEGRAM_FILE_MAX_BYTES,
): Promise<Uint8Array> {
  if (!fileId) throw new TelegramError("File id is empty", 400);
  const info = await telegramCall<TelegramFileInfo>(token, "getFile", { file_id: fileId });
  const filePath = info?.file_path;
  if (!filePath) throw new TelegramError("Telegram file is not available yet", 404);
  if ((info.file_size ?? 0) > maxBytes) throw new TelegramError("Telegram file is too large", 413);

  let response: Response;
  try {
    response = await fetch(telegramFileUrl(token, filePath), {
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    console.error("[telegram] getFile download failed", scrubTelegramToken(reason, token));
    throw new TelegramError("Telegram could not be reached. Please try again.", 0);
  }
  if (!response.ok) {
    throw new TelegramError(
      scrubTelegramToken(`download ${response.status}`, token),
      response.status,
    );
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length || bytes.length > maxBytes) {
    throw new TelegramError("Telegram file is too large", 413);
  }
  return bytes;
}
