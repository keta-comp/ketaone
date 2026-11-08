// Ijtimoiy (Telegram/Google) hisoblar uchun parol qadami.
//
// Muammo: bunday hisoblar `/sign-up/email` orqali ochiladi, lekin paroli
// tasodifiy mashina paroli va hech kimga ko'rsatilmaydi. Parol so'raydigan
// yo'llar — avvalari Telegram bot ichidagi kirish — bunday hisob uchun yopiq
// qoladi.
//
// Yechim: mashina paroli bizning serverda shifrlangan holda mavjud
// (`telegram_identities.auth_secret` / `google_identities.auth_secret`),
// shuning uchun Better Auth'ning `/change-password` so'roviga joriy parolni
// o'zimiz bera olamiz. Foydalanuvchi faqat yangi parolni yozadi; keyin shu
// parol identifikator yozuvlariga qayta shifrlanadi — aks holda keyingi
// Telegram/Google kirishi eski mashina parolini qidirib qolardi.
//
// Xavfsizlik modeli eski holatdan yomonlashmaydi: qatorni o'qiy oladigan server
// parolni allaqachon bilar edi. Qadam foydalanuvchiga shu parolni o'z
// ixtiyoriga beradi.
import { ownerSql } from "./db";
import { openStoredPassword, sealStoredPassword } from "./external-login.server";

export type LoginProvider = "google" | "telegram";

export type IdentityRow = { provider: LoginProvider; identityId: string; secret: string };

export type AccountPasswordStatus = {
  /** Hisob ijtimoiy identifikatorga bog'langan — ya'ni parolini biz belgilaganmiz. */
  linked: boolean;
  /** Parolni foydalanuvchining o'zi bergan — qadam talab qilinmaydi. */
  humanPassword: boolean;
  /** `/change-password`ga beriladigan joriy parol; ochib bo'lmasa `null`. */
  currentPassword: string | null;
  /** Kaliti bor va shifri ochilgan yozuvlar. */
  readable: number;
  /** Kaliti yo'q yoki shifri ochilmagan yozuvlar — qayta yozib bo'lmaydi. */
  unreadable: number;
};

const NOT_LINKED: AccountPasswordStatus = {
  linked: false,
  humanPassword: false,
  currentPassword: null,
  readable: 0,
  unreadable: 0,
};

export type ProviderKeys = Partial<Record<LoginProvider, Buffer>>;

/** Bitta identifikator qatorini yangi parol bilan qayta yozish buyrug'i. */
export type ResealUpdate = { provider: LoginProvider; identityId: string; sealed: string };

/**
 * Yozuvlarni ochib xulosani chiqaradi — sof funksiya, testlar shu yerda.
 *
 * Bitta hisobning paroli ikki jadvalda ham turishi mumkin, shuning uchun
 * joriy parol sifatida odam bergan parol (bo'lsa), aks holda ochilgan birinchi
 * mashina paroli olinadi.
 */
export function resolvePasswords(rows: IdentityRow[], keys: ProviderKeys): AccountPasswordStatus {
  if (rows.length === 0) return NOT_LINKED;

  let human: string | null = null;
  let machine: string | null = null;
  let readable = 0;
  let unreadable = 0;

  for (const row of rows) {
    const opened = openStoredPassword(keys[row.provider], row.secret);
    if (!opened) {
      unreadable += 1;
      continue;
    }
    readable += 1;
    if (opened.source === "human") human ??= opened.password;
    else machine ??= opened.password;
  }

  return {
    linked: true,
    humanPassword: human !== null,
    currentPassword: human ?? machine,
    readable,
    unreadable,
  };
}

export type SetPasswordResult =
  /** Parol o'rnatildi. `stale` — yangi parol yozib bo'lmagan identifikator qatorlari. */
  | { status: "set"; resealed: number; stale: number }
  /** Hisob ijtimoiy yo'l bilan ochilmagan: unda parolni odamning o'zi biladi. */
  | { status: "not-social" }
  /** Mashina parolini ochib bo'lmadi — kalit aylantirilgan yoki env sozlanmagan. */
  | { status: "unreadable" };

/** Qayta yozishga yaroqli qatorlar — kaliti bor qatorlar, shular yangilanadi. */
export function passwordResealUpdates(
  rows: IdentityRow[],
  keys: ProviderKeys,
  password: string,
): ResealUpdate[] {
  const updates: ResealUpdate[] = [];
  for (const row of rows) {
    const sealed = sealStoredPassword(keys[row.provider], password, "human");
    if (sealed) updates.push({ provider: row.provider, identityId: row.identityId, sealed });
  }
  return updates;
}

export type SocialPasswordDeps = {
  read?: (userId: string) => Promise<IdentityRow[]>;
  keys?: () => Promise<ProviderKeys>;
  change?: (currentPassword: string, newPassword: string) => Promise<void>;
  write?: (userId: string, updates: ResealUpdate[]) => Promise<number>;
};

/**
 * Hisob parolini odamnikiga almashtiradi.
 *
 * `deps.change` — Better Auth chaqiruvi; testlarda almashtiriladi. U sessiya
 * cookie'siga tayanadi, shuning uchun haqiqiy chaqiruv foydalanuvchining o'z
 * so'rovi ichidan kelishi shart.
 */
export async function setSocialPassword(
  input: { userId: string; password: string },
  deps: SocialPasswordDeps = {},
): Promise<SetPasswordResult> {
  const rows = await (deps.read ?? readIdentityRows)(input.userId);
  if (rows.length === 0) return { status: "not-social" };

  const keys = await (deps.keys ?? providerKeys)();
  const state = resolvePasswords(rows, keys);
  const current = state.currentPassword;
  if (!current) return { status: "unreadable" };

  if (deps.change) await deps.change(current, input.password);
  else {
    const { changePassword } = await import("./auth.server");
    await changePassword(current, input.password);
  }

  const updates = passwordResealUpdates(rows, keys, input.password);
  const resealed = await (deps.write ?? writeResealUpdates)(input.userId, updates);
  return { status: "set", resealed, stale: rows.length - resealed };
}

export async function accountPasswordStatus(userId: string): Promise<AccountPasswordStatus> {
  const rows = await readIdentityRows(userId);
  return resolvePasswords(rows, await providerKeys());
}

/**
 * Provider kalitlari — alohida env'lardan chiqadi. Modul yuklanmasa yoki
 * sozlanmasa shu provider hisobga olinmaydi (xato butun qadamni buzmasin).
 */
export async function providerKeys(): Promise<ProviderKeys> {
  const keys: ProviderKeys = {};
  try {
    const { telegramLoginSecrets } = await import("./telegram-login.server");
    const linkKey = telegramLoginSecrets()?.linkKey;
    if (linkKey) keys.telegram = linkKey;
  } catch {
    // TELEGRAM_BOT_TOKEN sozlanmagan muhit — Telegram qadami ko'rinmaydi.
  }
  try {
    const { googleSecrets } = await import("./google-oauth.server");
    const linkKey = googleSecrets()?.linkKey;
    if (linkKey) keys.google = linkKey;
  } catch {
    // GOOGLE_CLIENT_ID/SECRET yo'q — Google hissasi barqaror holatda emas.
  }
  return keys;
}

/**
 * Ikkita jadvalni alohida o'qiydi: jadval migratsiyasi hali qo'llanilmagan
 * bo'lsa xato butun qadamni buzmasin — shu provider shunchaki hisobga
 * kirmaydi.
 */
export async function readIdentityRows(userId: string): Promise<IdentityRow[]> {
  const telegram = await ownerSql()<{ identity_id: string; secret: string }[]>`
    select telegram_id as identity_id, auth_secret as secret
    from public.telegram_identities
    where user_id = ${userId}
  `.catch(() => []);
  const google = await ownerSql()<{ identity_id: string; secret: string }[]>`
    select google_sub as identity_id, auth_secret as secret
    from public.google_identities
    where user_id = ${userId}
  `.catch(() => []);
  return [
    ...telegram.map((row) => ({
      provider: "telegram" as const,
      identityId: String(row.identity_id),
      secret: String(row.secret),
    })),
    ...google.map((row) => ({
      provider: "google" as const,
      identityId: String(row.identity_id),
      secret: String(row.secret),
    })),
  ];
}

/** Yangi parolni har bir identifikator qatoriga qayta shifrlab yozadi. */
async function writeResealUpdates(userId: string, updates: ResealUpdate[]): Promise<number> {
  const sql = ownerSql();
  let done = 0;
  for (const update of updates) {
    try {
      // Identifikator + user_id: begona qatorga tegmaslikka ikki to'siq.
      if (update.provider === "telegram") {
        await sql`
          update public.telegram_identities set auth_secret = ${update.sealed}
          where telegram_id = ${update.identityId} and user_id = ${userId}
        `;
      } else {
        await sql`
          update public.google_identities set auth_secret = ${update.sealed}
          where google_sub = ${update.identityId} and user_id = ${userId}
        `;
      }
      done += 1;
    } catch (error) {
      console.error("[account-password] identifikator qatorini qayta yozib bo'lmadi", error);
    }
  }
  return done;
}
