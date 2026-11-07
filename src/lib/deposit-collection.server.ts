/**
 * Avans yig'ish — mijoz pulni o'zi o'tkazadi, skrinshotni yuklaydi, u rasm
 * biznes egasining Telegram'iga foto bo'lib boradi, egasi esa oldingi «Tasdiq /
 * Bekor» tugmalari bilan javob beradi.
 *
 * Hammasi `business_settings.deposit_enabled` bayrog'i ostida: ustun bazada
 * paydo bo'lgunga yoki egasi tugmani yoqgunga qadar bu qatlam «o'chiq» qaytadi,
 * shuning uchun SQL bilan kodning qaysi biri oldin tushishi farq qilmaydi va
 * hozirgi foydalanuvchilar uchun hech narsa o'zgarmaydi.
 *
 * Bu fayl ataylab faqat sof funksiyalardan iborat: server funksiyalarini test
 * chaqira olmaydi, tekshirish esa shu qoidalarga tegishli.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export type DepositCollection = {
  enabled: boolean;
  card: string;
  link: string;
  /** Xizmatda qoida bo'lmasa so'raladigan avans (so'm). 0 — qoida bo'yicha emas. */
  amount: number;
};

/** Bayroq o'chiq — sahifa avans qadamini umuman ko'rsatmaydi. */
const DEPOSIT_OFF: DepositCollection = { enabled: false, card: "", link: "", amount: 0 };

/** Karta raqami bilan to'lov havolasining uzunligi — fayllar shu chegarada qoladi. */
const CARD_MAX = 40;
const LINK_MAX = 300;

/**
 * Umumiy avans summasi: faqat musbut butun son va aqlli chegarada. Chetdan
 * kelgan qiymat (satr, kasr, manfiy, `NaN`) 0 bo'ladi — xato yozilgan
 * summa mijozdan tasavvurga sig'maydigan pul so'rashiga olib kelmasligi kerak.
 */
export function normalizeAvansAmount(value: unknown): number {
  const amount = Math.round(Number(value));
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.min(amount, 1_000_000_000_000);
}

/**
 * Sozlamani bazadagi xom qatordan tozalaydi. Ustunlar hali qo'shilmagan bo'lsa
 * (`undefined`) yoki xato yozilgan bo'lsa ham natija «o'chiq» — eski bizneslarda
 * avans qadami paydo bo'lmaydi.
 */
export function normalizeDepositCollection(row: Record<string, unknown> | null | undefined): DepositCollection {
  if (!row || row["deposit_enabled"] !== true) return DEPOSIT_OFF;
  const card = String(row["deposit_card"] ?? "").trim().slice(0, CARD_MAX);
  const link = cleanDepositLink(String(row["deposit_link"] ?? "").trim());
  return { enabled: true, card, link, amount: normalizeAvansAmount(row["deposit_amount"]) };
}

/** Faqat http(s) havolasi — `javascript:` kabi sxemalar mijoz brauzeriga bormaydi. */
export function cleanDepositLink(value: string): string {
  if (!value || value.length > LINK_MAX) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

/** Biznes bayrog'ini ommaviy tomon o'qiydi (sessiya yo'q — service roli). */
export async function readDepositCollection(businessId: string): Promise<DepositCollection> {
  try {
    const { supabaseAdmin } = await import("@/lib/platform.server");
    const { data } = await supabaseAdmin
      .from("business_settings")
      .select("*")
      .eq("business_id", businessId)
      .limit(1)
      .maybeSingle();
    return normalizeDepositCollection(data as Record<string, unknown> | null);
  } catch {
    return DEPOSIT_OFF;
  }
}

/**
 * Ega tomonidagi ko'rinish: saqlangan karta, havola va suma bayroq O'CHIQQ
 * bo'lsa ham ko'rsatiladi. Aks holda tugmani o'chirib turib «Saqlash»'ni bosish
 * bazadagi karta raqamini jimina tozalab qo'yardi.
 */
export function readStoredDepositCollection(row: Record<string, unknown> | null | undefined): DepositCollection {
  if (!row) return DEPOSIT_OFF;
  return {
    enabled: row["deposit_enabled"] === true,
    card: String(row["deposit_card"] ?? "").trim().slice(0, CARD_MAX),
    link: cleanDepositLink(String(row["deposit_link"] ?? "").trim()),
    amount: normalizeAvansAmount(row["deposit_amount"]),
  };
}

/* ------------------------------ chek tokeni ------------------------------ */

/**
 * Yuklagan fayl shu bronga haqiqatan tegishli ekanini tekshirish uchun bitta
 * ko'rinmas kalit. Bron yaratilganda yoziladigan qism (`token_hash`) bazada
 * qoladi, ochiq qiymati faqat mijozning sahifasiga beriladi.
 */
export type ReceiptToken = { token: string; tokenHash: string; issuedAt: string };

export function issueReceiptToken(now = new Date()): ReceiptToken {
  const token = randomBytes(18).toString("base64url");
  return { token, tokenHash: hashReceiptToken(token), issuedAt: now.toISOString() };
}

export function hashReceiptToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Solishish vaqti bir xil bo'lsin — token o'g'irlashga urinish shu bilan sekinlashadi. */
export function receiptTokenMatches(token: string, tokenHash: string): boolean {
  if (!token || !tokenHash) return false;
  const expected = Buffer.from(hashReceiptToken(token), "utf8");
  const actual = Buffer.from(String(tokenHash).toLowerCase(), "utf8");
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/* ------------------------------ rasm tekshiruvi ------------------------------ */

/** Skrinshotlar kichik: 2 MB — telefon rasmi uchun yetarli, spam uchun emas. */
export const RECEIPT_MAX_BYTES = 2 * 1024 * 1024;

export type ReceiptImageKind = "png" | "jpg" | "webp";

const IMAGE_SUFFIX: Record<string, ReceiptImageKind> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
};

/** Content-type bo'yicha ruxsat etilgan format; nomidan tashqaridagilar rad etiladi. */
export function receiptKindForContentType(contentType: string | null | undefined): ReceiptImageKind | null {
  const [head = ""] = String(contentType ?? "").split(";");
  return IMAGE_SUFFIX[head.trim().toLowerCase()] ?? null;
}

/**
 * Faylning birinchi baytlari — brauzer `image/png` deb yozsa ham haqiqiy
 * rasmni shu bilan tasdiqlaymiz (egasi skrinshot o'rniga boshqa fayl
 * yuborilmasligi uchun).
 */
export function sniffReceiptImage(bytes: Uint8Array): ReceiptImageKind | null {
  const hex = Array.from(bytes.subarray(0, 12), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const ascii = (from: number, to: number) =>
    Array.from(bytes.subarray(from, to), (byte) => String.fromCharCode(byte)).join("");
  if (hex.startsWith("89504e470d0a1a0a")) return "png";
  if (hex.startsWith("ffd8ff")) return "jpg";
  if (hex.startsWith("52494646") && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

/** Yuklangan faylning to'liq tekshiruvi: format, hajm va magic baytlar mosligi. */
export function checkReceiptFile(bytes: Uint8Array, contentType: string): { kind: ReceiptImageKind } | { error: string } {
  const declared = receiptKindForContentType(contentType);
  if (!declared) return { error: "Faqat PNG, JPG yoki WEBP rasm yuklang." };
  if (!bytes.length || bytes.length > RECEIPT_MAX_BYTES) return { error: "Rasm hajmi 2 MB dan oshmasin." };
  const actual = sniffReceiptImage(bytes);
  if (!actual) return { error: "Yuklangan fayl rasm emas." };
  if (actual !== declared) return { error: "Rasm formati bilan fayl nomi mos kelmadi." };
  return { kind: actual };
}

/** Skrinshot `crm_attachments` bucket'ida — yo'l biznes UUID'i bilan boshlanadi. */
export function receiptPath(businessId: string, appointmentId: string, kind: ReceiptImageKind): string {
  return `${businessId}/deposits/${appointmentId}.${kind}`;
}

/* ------------------------------ appointments.data ------------------------------ */

export type DepositReceipt = {
  tokenHash: string;
  issuedAt: string;
  path: string;
  contentType: string;
  bytes: number;
  uploadedAt: string;
};

const EMPTY_RECEIPT: DepositReceipt = { tokenHash: "", issuedAt: "", path: "", contentType: "", bytes: 0, uploadedAt: "" };

/**
 * `appointments.data` — jsonb. Bron yaratilganda faqat token qo'shiladi,
 * yuklangandan keyin esa yo'l va hajm. Eski qatorlar (`data` bo'sh yoki
 * turlicha) xato berib tashlamaydi: bu yerda ham «hech narsa yo'q» deb o'qiladi.
 */
export function readDepositReceipt(data: unknown): DepositReceipt {
  const raw = (data as { deposit_receipt?: unknown } | null)?.deposit_receipt;
  if (!raw || typeof raw !== "object") return EMPTY_RECEIPT;
  const row = raw as Record<string, unknown>;
  return {
    tokenHash: String(row["token_hash"] ?? ""),
    issuedAt: String(row["issued_at"] ?? ""),
    path: String(row["path"] ?? ""),
    contentType: String(row["content_type"] ?? ""),
    bytes: Number(row["bytes"] ?? 0) || 0,
    uploadedAt: String(row["uploaded_at"] ?? ""),
  };
}

export function withReceiptToken(data: unknown, token: ReceiptToken): Record<string, unknown> {
  return {
    ...(data && typeof data === "object" ? (data as Record<string, unknown>) : {}),
    deposit_receipt: { token_hash: token.tokenHash, issued_at: token.issuedAt },
  };
}

/**
 * Yuklashdan keyingi qator: token va sana o'zarmaydi (ular bron yaratilganda
 * yozilgan), faqat fayl ma'lumoti qo'shiladi.
 */
export function withReceiptUpload(
  data: unknown,
  file: Omit<DepositReceipt, "tokenHash" | "issuedAt">,
): Record<string, unknown> {
  const existing = readDepositReceipt(data);
  return {
    ...(data && typeof data === "object" ? (data as Record<string, unknown>) : {}),
    deposit_receipt: {
      token_hash: existing.tokenHash,
      issued_at: existing.issuedAt,
      path: file.path,
      content_type: file.contentType,
      bytes: file.bytes,
      uploaded_at: file.uploadedAt,
    },
  };
}

/** Mijozga ko'rsatiladigan to'lov ma'lumoti — bron yaratish javobi shu obyektni qaytaradi. */
export type DepositPaymentInfo = {
  amount: number;
  card: string;
  link: string;
  appointment_id: string;
  token: string;
};

/**
 * Avans qadami faqat bayroq YOQILGANDA va summa so'ralganda paydo bo'ladi.
 * `null` — eski xatti-harakat: bron oddiy «tasdiqlanishini kutmoqda» hisoblanadi.
 */
export function depositPaymentInfo(
  settings: DepositCollection,
  amount: number,
  appointmentId: string | null,
  token: ReceiptToken,
): DepositPaymentInfo | null {
  if (!settings.enabled || !appointmentId || amount <= 0) return null;
  if (!settings.card && !settings.link) return null;
  return {
    amount,
    card: settings.card,
    link: settings.link,
    appointment_id: appointmentId,
    token: token.token,
  };
}
