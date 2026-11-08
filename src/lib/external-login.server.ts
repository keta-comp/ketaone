// Tashqi (ijtimoiy) kirish oqimlarining umumiy bo'laklari.
//
// Google va Telegram bir xil sxemada ishlaydi: tashqi identifikator tekshiriladi,
// hisob ESA MAVJUD parol oqimi orqali ochiladi (`/sign-up/email` — mashina paroli
// bilan), shu parol qayta kirish uchun shifrlangan holda saqlanadi. Bu fayl o'sha
// umumiy qisimni saqlaydi — bitta oqimning moduli ikkinchisiga bog'lanmasligi uchun.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const FALLBACK_NEXT = "/dashboard";

export function base64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

/** Hech kimga ko'rsatilmaydigan, qayta ishlatilmaydigan mashina paroli. */
export function machinePassword(): string {
  return base64url(randomBytes(32));
}

/**
 * `auth_secret` ustunida shifrlanadigan matn formati.
 *
 * Ijtimoiy hisob paroli odamning o'zi belgilagan-parolni-mi yoki mashina
 * paroli-mi — buni alohida ustonsiz bilish kerak (qayta kirish parolni shu
 * yozuvdan o'qiydi), shuning uchun yangi yozuvlar JSON ko'rinishida saqlanadi.
 * Eski yozuvlar — to'liq mashina paroli, ya'ni JSON bo'lmagan satr; ularni
 * ochishda belgi avtomatik `machine` bo'ladi.
 */
const PASSWORD_ENVELOPE = "ketaone.account-password.v1";

export type PasswordSource = "machine" | "human";

export function sealAccountPassword(password: string, source: PasswordSource): string {
  return JSON.stringify({ envelope: PASSWORD_ENVELOPE, source, password });
}

/** Shifridan ochilgan matnni parolga va manbasiga ajratadi. */
export function openAccountPassword(plain: string): { password: string; source: PasswordSource } {
  try {
    const parsed = JSON.parse(plain) as { envelope?: unknown; source?: unknown; password?: unknown };
    if (
      parsed.envelope === PASSWORD_ENVELOPE &&
      typeof parsed.password === "string" &&
      (parsed.source === "human" || parsed.source === "machine")
    ) {
      return { password: parsed.password, source: parsed.source };
    }
  } catch {
    // Eski yozuv — parolning o'zi.
  }
  return { password: plain, source: "machine" };
}

export function encryptSecret(linkKey: Buffer, plain: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", linkKey, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return base64url(Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
}

/** Kalit yoki matn buzilgan bo'lsa `null` — GCM tegi tekshiriladi. */
export function decryptSecret(linkKey: Buffer, sealed: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    if (raw.length <= IV_LENGTH + TAG_LENGTH) return null;
    const decipher = createDecipheriv("aes-256-gcm", linkKey, raw.subarray(0, IV_LENGTH), {
      authTagLength: TAG_LENGTH,
    });
    decipher.setAuthTag(raw.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH));
    return Buffer.concat([
      decipher.update(raw.subarray(IV_LENGTH + TAG_LENGTH)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * `auth_secret` qatorini parolga ochishning bitta yo'li: shifr + format.
 * Kalit yoki matn buzilgan bo'lsa `null` — qayta kirish shu holda hisobni
 * OCHMAYDI, chunki noto'g'ri parol bilan sessiya urinishi hisoblanadi.
 */
export function openStoredPassword(
  linkKey: Buffer | undefined,
  sealed: string | null | undefined,
): { password: string; source: PasswordSource } | null {
  if (!linkKey || !sealed) return null;
  const plain = decryptSecret(linkKey, sealed);
  return plain === null ? null : openAccountPassword(plain);
}

/** Yangi parolni `auth_secret`ga yozish uchun bir xil format + shifr. */
export function sealStoredPassword(
  linkKey: Buffer | undefined,
  password: string,
  source: PasswordSource,
): string | null {
  if (!linkKey) return null;
  return encryptSecret(linkKey, sealAccountPassword(password, source));
}

/** `?next=` faqat shu sayt ichidagi nisbiy manzil bo'lishi mumkin (open redirect emas). */
export function safeNext(value: string | null | undefined): string {
  if (!value) return FALLBACK_NEXT;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/")) return FALLBACK_NEXT;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("://"))
    return FALLBACK_NEXT;
  // Boshqa belgi (backslash) yoki boshqaruv belgisi — manzilni buzishi mumkin.
  if (trimmed.includes("\\") || [...trimmed].some((char) => (char.codePointAt(0) ?? 0) < 0x20))
    return FALLBACK_NEXT;
  return trimmed;
}
