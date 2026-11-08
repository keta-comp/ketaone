// Telegram akkaunt bilan kirish — `oauth.telegram.org/auth` ruxat oqimi.
//
// Arxitektura Google oqimi bilan bir xil, chunki muammo bir xil: sessiya
// cookie'sini faqat bizning serverimiz o'z domenida yaza oladi. Shuning uchun
// Telegramning javobini (authData) o'zimiz tekshiramiz va hisobni MAVJUD parol
// oqimi orqali ochamiz — `/sign-up/email`, mashina paroli bilan. Eski
// foydalanuvchilarning parol yo'liga tegilmaydi.
//
// Tekshiruv (https://core.telegram.org/api/widgets):
//   secret_key        = SHA256(bot_token)
//   data_check_string = barcha qabul qilingan maydonlar (`hash`, `next`,
//                       `return_url`, `state` tashqarida), "ko'rinishi saqlangan holda"
//                       `key=value`, alifbo tartibida, "\n" bilan ulangan
//   hash              = HEX(HMAC_SHA256(secret_key, data_check_string))
//
// Mashina paroli `public.telegram_identities.auth_secret`da AES-256-GCM bilan
// turadi; kalit TELEGRAM_BOT_TOKEN'dan HKDF bilan chiqariladi — alohida env
// o'zgaruvchisi yo'q. MUHIM: bot tokeni almashtirilsa eski shifrlar ochilmaydi va
// Telegram orqali ochilgan hisobga shu usulda kirib bo'lmaydi.
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

import { ownerSql } from "./db";
import { getMe } from "./telegram.server";
import {
  decryptSecret,
  encryptSecret,
  machinePassword,
  normalizeEmail,
  openStoredPassword,
  sealStoredPassword,
} from "./external-login.server";

const PENDING_COOKIE = "keta_telegram_pending";
const PENDING_MAX_AGE = 10 * 60;
const STATE_COOKIE = "keta_telegram_state";
const STATE_MAX_AGE = 10 * 60;
const MAX_AUTH_AGE = 15 * 60;
const CLOCK_SKEW = 60;

export type TelegramNotice = "failed" | "email_taken";

export type TelegramIdentity = {
  telegramId: string;
  name: string | null;
  username: string | null;
};

type TelegramSecrets = { botToken: string; linkKey: Buffer };

/**
 * Bot tokenini shifr kalitiga aylantiradi. Token'ning o'zi kalit bo'lmaydi:
 * HKDF bilan uzluksiz 32 bayt olinadi, `info` esa Google oqimining kalitidan
 * ajratib turadi (bitta token ikki xil ishlatilmasin).
 */
function deriveLinkKey(botToken: string): Buffer {
  return Buffer.from(
    hkdfSync(
      "sha256",
      createHash("sha256").update(botToken, "utf8").digest(),
      Buffer.from("ketaone.telegram", "utf8"),
      "telegram.machine-password",
      32,
    ),
  );
}

/** TELEGRAM_BOT_TOKEN bo'lmasa `null` — Telegram tugmasi ko'rsatilmaydi. */
export function telegramLoginSecrets(): TelegramSecrets | null {
  const botToken = process.env["TELEGRAM_BOT_TOKEN"]?.trim();
  if (!botToken) return null;
  return { botToken, linkKey: deriveLinkKey(botToken) };
}

let botCache: { at: number; value: TelegramLoginBot | null } | null = null;
const BOT_TTL_MS = 10 * 60_000;

export type TelegramLoginBot = {
  username: string;
  /** `oauth.telegram.org/auth?bot_id=` — ruxat sahifasi raqamli ID bilan ishlaydi. */
  botId: number;
};

/**
 * Tugma ikki narsani so'raydi: botning ochiq foydalanuvchi nomi va raqamli ID'si.
 * Ikkalasi ham env'da saqlanmaydi — `getMe`dan olinadi va 10 daqiqaga kerak
 * bo'lmasligi uchun xatolikda ham javob saqlanadi (har sahifa ochishda Telegram
 * urilmaydi).
 */
export async function telegramLoginBot(secrets: TelegramSecrets | null): Promise<TelegramLoginBot | null> {
  if (!secrets) return null;
  if (botCache && Date.now() - botCache.at < BOT_TTL_MS) return botCache.value;
  try {
    const me = await getMe(secrets.botToken);
    const username = typeof me.username === "string" && me.username ? me.username : null;
    const botId = Number.isInteger(me.id) && me.id > 0 ? me.id : null;
    const value = username && botId ? { username, botId } : null;
    botCache = { at: Date.now(), value };
    return value;
  } catch {
    botCache = { at: Date.now(), value: null };
    return null;
  }
}

/**
 * Ruxat javobidagi maydonlar ro'yxati (faqat `hash` va yordamchi `next` /
 * `return_url` / `state` tashqarida).
 *
 * Telegram `hash`ni javobda kelgan BUTUN to'plam ustidan hisoblaydi, lekin
 * `next`, `return_url` va `state` — qaytish manziliga biz/qadamlar qo'shadigan
 * yordamchi maydonlar, ular imzoga kirmaydi (https://core.telegram.org/api/widgets).
 * Shuning uchun ularni tushirib qolishimiz kerak: aks holda biz hisoblagan hash
 * Telegramniki bilan hech qachon teng bo'lmaydi va kirish «tugamagan» bo'ladi.
 */
const NON_DATA_FIELDS = new Set(["hash", "next", "return_url", "state"]);

export function dataCheckString(fields: Record<string, string>): string {
  return Object.keys(fields)
    .filter((key) => !NON_DATA_FIELDS.has(key) && key && !/[\s=]/.test(key))
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
}

function hexHash(botToken: string, dataCheckString: string): string {
  const secretKey = createHash("sha256").update(botToken, "utf8").digest();
  return createHmac("sha256", secretKey).update(dataCheckString, "utf8").digest("hex");
}

function constantTimeHexEqual(a: string, b: string): boolean {
  if (!/^[0-9a-f]*$/i.test(a) || !/^[0-9a-f]*$/i.test(b) || a.length !== b.length || !a.length)
    return false;
  return timingSafeEqual(Buffer.from(a.toLowerCase(), "hex"), Buffer.from(b.toLowerCase(), "hex"));
}

/** `auth_date` — widget basqilangan vaqt. Eski payload qayta ishlatilmasin. */
export function authDateIsFresh(authDate: string, nowSeconds = Math.floor(Date.now() / 1000)): boolean {
  const issued = Number(authDate);
  if (!Number.isFinite(issued) || !Number.isInteger(issued)) return false;
  const age = nowSeconds - issued;
  return age <= MAX_AUTH_AGE && -age <= CLOCK_SKEW;
}

/**
 * Widget javobini tekshiradi. `id` va `first_name` Telegram kafolatlaydigan
 * maydonlar — ular bo'lmasa javob qabul qilinmaydi.
 */
export function verifyTelegramAuthData(
  fields: Record<string, string>,
  botToken: string,
): TelegramIdentity | null {
  return verifyTelegramAuthDataDetailed(fields, botToken).identity;
}

/** Rad etish sababi — jonli xatolikni topish uchun (qiymatlar loglanmaydi). */
export type TelegramRejection = "no_hash" | "bad_id" | "stale" | "hash_mismatch";

export function verifyTelegramAuthDataDetailed(
  fields: Record<string, string>,
  botToken: string,
): { identity: TelegramIdentity | null; rejection: TelegramRejection | null } {
  const hash = fields["hash"] ?? "";
  const telegramId = (fields["id"] ?? "").trim();
  if (!hash) return { identity: null, rejection: "no_hash" };
  if (!/^[0-9]{1,20}$/.test(telegramId)) return { identity: null, rejection: "bad_id" };
  if (!authDateIsFresh(fields["auth_date"] ?? "")) return { identity: null, rejection: "stale" };
  if (!constantTimeHexEqual(hash, hexHash(botToken, dataCheckString(fields))))
    return { identity: null, rejection: "hash_mismatch" };

  const firstName = (fields["first_name"] ?? "").trim().slice(0, 80);
  const lastName = (fields["last_name"] ?? "").trim().slice(0, 80);
  const name = [firstName, lastName].filter(Boolean).join(" ") || null;
  const rawUsername = (fields["username"] ?? "").trim();
  const username = /^[A-Za-z][A-Za-z0-9_]{2,31}$/.test(rawUsername) ? rawUsername : null;
  return { identity: { telegramId, name, username }, rejection: null };
}

/**
 * Rad etilsa — Vercel logiga yoziladigan xulosa.
 *
 * Vercel runtime loglarida faqat `console.error` ko'rinadi. Bu xulosa «nima
 * yondi»ni aytadi, lekin HECH NIMANI: qiymatlar, `hash` va foydalanuvchi
 * identifikatori chiqmaydi — faqat maydon NOMLARI (log sha'basi bilan),
 * uzunliklar va soniyalar.
 */
export function describeRejection(
  fields: Record<string, string>,
  rejection: TelegramRejection,
): string {
  const issued = Number(fields["auth_date"]);
  const ageSeconds = Number.isInteger(issued) ? Math.floor(Date.now() / 1000) - issued : NaN;
  return JSON.stringify({
    rejection,
    keys: Object.keys(fields)
      .map((key) => key.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24))
      .sort()
      .slice(0, 24),
    hashLength: (fields["hash"] ?? "").length,
    authDateAge: Number.isFinite(ageSeconds) ? ageSeconds : null,
    dataCheckLength: dataCheckString(fields).length,
  });
}

export type TelegramPending = {
  telegramId: string;
  name: string | null;
  username: string | null;
  next: string;
  expiresAt: number;
};

/** Email soash bosqichi: tekshirilgan javob shifrlangan cookie'da qoladi. */
export function createPending(identity: TelegramIdentity, next: string): TelegramPending {
  return {
    telegramId: identity.telegramId,
    name: identity.name,
    username: identity.username,
    next,
    expiresAt: Date.now() + PENDING_MAX_AGE * 1000,
  };
}

export function sealPending(linkKey: Buffer, pending: TelegramPending): string {
  return encryptSecret(linkKey, JSON.stringify(pending));
}

export function openPending(linkKey: Buffer, sealed: string | undefined): TelegramPending | null {
  if (!sealed) return null;
  const json = decryptSecret(linkKey, sealed);
  if (!json) return null;
  try {
    const pending = JSON.parse(json) as TelegramPending;
    if (typeof pending.telegramId !== "string" || !/^[0-9]{1,20}$/.test(pending.telegramId))
      return null;
    if (typeof pending.next !== "string") return null;
    if (typeof pending.expiresAt !== "number" || pending.expiresAt < Date.now()) return null;
    return pending;
  } catch {
    return null;
  }
}

export function pendingCookieHeader(sealed: string, secure: boolean): string {
  return `${PENDING_COOKIE}=${sealed}; Path=/; Max-Age=${PENDING_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearPendingCookieHeader(secure: boolean): string {
  return `${PENDING_COOKIE}=: Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function readPendingCookie(request: Request): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === PENDING_COOKIE) return rest.join("=") || undefined;
  }
  return undefined;
}

/**
 * Kirish niyatining bog'lamasi (`state`).
 *
 * Imzolangan javobni (`authData`) oldindan o'g'irlab, jabrlovchining havolasi
 * orqali jabrlanuvchiga yetkazish mumkin: `hash` `next`/`state` kabi yordamchi
 * maydonlarni qamrab olmaydi va javob 15 daqiqa davomida yaroqli. Shuning
 * uchun Telegram tugmasi bosilganda — YA'NI jabrlovchi bera olmaydigan bir
 * brauzer amali paytida — tasodifiy qiymat chiqaramiz: u HttpOnly cookiega
 * yoziladi va ruxat sahifasiga `return_to` ichida uzatiladi. `/verify` javobni
 * faqat shu ikki nusxa teng bo'lsa qabul qiladi, keyin cookie o'chiriladi.
 */
export function newLoginState(): string {
  return randomBytes(24).toString("base64url");
}

export function loginStateCookieHeader(state: string, secure: boolean): string {
  return `${STATE_COOKIE}=${state}; Path=/; Max-Age=${STATE_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearLoginStateCookieHeader(secure: boolean): string {
  return `${STATE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function readLoginStateCookie(request: Request): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === STATE_COOKIE) return rest.join("=") || undefined;
  }
  return undefined;
}

/** Jismdagi `state` cookie'dagiga tengmi — qiymatlar hech qayerda yozilmaydi. */
export function loginStateMatches(request: Request, state: string | undefined): boolean {
  const cookie = readLoginStateCookie(request);
  if (!cookie || !state || state.length < 16 || cookie.length < 16) return false;
  const expected = Buffer.from(cookie, "utf8");
  const actual = Buffer.from(state, "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Brauzer qaytargan POST maydonlarini tekshiruv uchun oddiy xaritaga aylantiradi. */
export async function readAuthFields(request: Request): Promise<Record<string, string>> {
  const form = await request.formData().catch(() => null);
  const fields: Record<string, string> = {};
  if (!form) return fields;
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && value.length <= 512) fields[key] = value;
  }
  return fields;
}

type StoredIdentity = { userId: string; email: string; secret: string };

async function findIdentityByTelegramId(telegramId: string): Promise<StoredIdentity | null> {
  const rows = await ownerSql()<StoredIdentity[]>`
    select user_id as "userId", email, auth_secret as secret
    from public.telegram_identities
    where telegram_id = ${telegramId}
    limit 1
  `;
  return rows[0] ?? null;
}

async function identityExistsByEmail(email: string): Promise<boolean> {
  const rows = await ownerSql()<{ one: number }[]>`
    select 1 as one
    from neon_auth."user"
    where lower(email) = ${email}
    limit 1
  `;
  return rows.length > 0;
}

async function touchLastLogin(telegramId: string): Promise<void> {
  try {
    await ownerSql()`
      update public.telegram_identities set last_login_at = now() where telegram_id = ${telegramId}
    `;
  } catch {
    // Kirish natijasiga ta'sir qilmaydi.
  }
}

export type TelegramSignedIn = { status: "signed_in"; userId: string; cookie: string };
/** Jonli xatolikni farqlash uchun: baza o'qilmadi / shifr ochilmadi / sessiya yonildi. */
export type TelegramSignInReason = "db_read" | "secret" | "session";
export type TelegramResult =
  | TelegramSignedIn
  | { status: "needs_email" }
  | { status: "failed"; notice: TelegramNotice; reason: TelegramSignInReason };

/**
 * Tanish Telegram akkaunt: mashina parolini shifrdan chiqaramiz va mavjud parol
 * oqimi orqali sessiya ochamiz. Noma'lum akkaunt — email qadamiga (unda hisob
 * ochiladi). Baza o'qilmagan holda hisob OCHMAYDI: aks holda dublikat paydo
 * bo'lardi.
 */
export async function completeTelegramSignIn(
  secrets: TelegramSecrets,
  identity: TelegramIdentity,
): Promise<TelegramResult> {
  const { resolveSessionByPassword } = await import("./auth.server");

  let stored: StoredIdentity | null;
  try {
    stored = await findIdentityByTelegramId(identity.telegramId);
  } catch {
    return { status: "failed", notice: "failed", reason: "db_read" };
  }
  if (!stored) return { status: "needs_email" };

  const current = openStoredPassword(secrets.linkKey, stored.secret);
  if (!current) return { status: "failed", notice: "failed", reason: "secret" };
  try {
    const session = await resolveSessionByPassword({ email: stored.email, password: current.password });
    void touchLastLogin(identity.telegramId);
    return { status: "signed_in", userId: session.userId, cookie: session.cookie };
  } catch {
    return { status: "failed", notice: "failed", reason: "session" };
  }
}

export type TelegramSignUpResult =
  | { status: "signed_in"; userId: string; cookie: string }
  | { status: "failed"; notice: TelegramNotice };

/**
 * Telegram uchun bir martalik email qadami: foydalanuvchi ko'rsatgan email
 * parol bilan ochilgan bo'lsa IKKINCHI HISOB OCHILMAYDI (`email_taken`) — uning
 * biznesi eski hisobda. Bo'sh email bo'lsa hisob ochiladi va Telegramga bog'lanadi.
 */
export async function finishTelegramSignUp(
  secrets: TelegramSecrets,
  pending: TelegramPending,
  email: string,
): Promise<TelegramSignUpResult> {
  const normalized = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized) || normalized.length > 200) {
    return { status: "failed", notice: "failed" };
  }
  const { createSessionBySignUp } = await import("./auth.server");

  let taken: boolean;
  try {
    taken = await identityExistsByEmail(normalized);
  } catch {
    return { status: "failed", notice: "failed" };
  }
  if (taken) return { status: "failed", notice: "email_taken" };

  const password = machinePassword();
  let created: { userId: string; cookie: string };
  try {
    created = await createSessionBySignUp({
      email: normalized,
      password,
      name: pending.name ?? normalized,
    });
  } catch {
    return { status: "failed", notice: "failed" };
  }

  try {
    await ownerSql()`
      insert into public.telegram_identities
        (telegram_id, user_id, email, auth_secret, telegram_username)
      values
        (${pending.telegramId}, ${created.userId}, ${normalized},
         ${sealStoredPassword(secrets.linkKey, password, "machine")}, ${pending.username})
    `;
  } catch {
    // Ikkinchi urinish bir vaqtda hisob ochgan bo'lishi mumkin — qatorni qayta o'qiymiz.
    const raced = await findIdentityByTelegramId(pending.telegramId).catch(() => null);
    if (!raced) return { status: "failed", notice: "failed" };
  }

  return { status: "signed_in", userId: created.userId, cookie: created.cookie };
}
