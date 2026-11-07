// @ts-nocheck
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import table from "./i18n/kaa";

const BOOKING_PAGE = "src/routes/b.$slug.tsx";
const BOOKING_LINK_CARD = "src/components/app/booking-link-card.tsx";
const DASHBOARD = "src/routes/_authenticated/dashboard.appointments.tsx";
const PUBLIC_FNS = "src/lib/public-booking.functions.ts";
const APPT_FNS = "src/lib/appointments.functions.ts";
const TG_APPTS = "src/lib/telegram-appointments.server.ts";
const TG_REPORT = "src/lib/telegram-report.server.ts";
const TG_SERVER = "src/lib/telegram.server.ts";

function source(path: string): string {
  return readFileSync(path, "utf8");
}

/** Ikki marker orasidagi matn — tekshirilayotgan qadam shu oraliqda qolishi uchun. */
function sliceBetween(text: string, from: string, to: string): string {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + from.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
}

describe("avans qadami faqat tugma yoqilganda ko'rinadi", () => {
  test("sozlamalar kartochkasi ustunlar paydo bo'lguniga qadar yashirin", () => {
    const card = source(BOOKING_LINK_CARD);
    expect(card).toContain("{link.data.depositReady ? (");
    // `depositReady` serverda ustunlarning o'zidan olinadi — ikkitasi ham bo'lishi shart,
    // aks holda yarim migratsiya saqlashda xato beradi.
    const fn = source(PUBLIC_FNS);
    expect(fn).toContain('Object.hasOwn(settingsRow as object, "deposit_enabled")');
    expect(fn).toContain('Object.hasOwn(settingsRow as object, "deposit_amount")');
    // Umumiy avans summasi sozlanadigan maydon ham shu blok ichida.
    expect(card).toContain('id="deposit-amount"');
  });

  test("mijoz sahifasi avans qadamini faqat bron javobi token qaytarsa ochadi", () => {
    const page = source(BOOKING_PAGE);
    expect(page).toContain("{done.deposit ? (");
    expect(page).toContain("<DepositStep slug={slug} info={done.deposit} />");
    // Token bo'lmasa eski xatti-harakat saqlanadi: oddiy depozit satri.
    expect(page).toContain(") : done.deposit_amount > 0 ? (");
  });

  test("sahifa server modulidan faqat tur oladi — import himoyasi buzilmaydi", () => {
    const page = source(BOOKING_PAGE);
    expect(page).toContain('import type { DepositPaymentInfo } from "@/lib/deposit-collection.server"');
    expect(page).not.toContain('import { DepositPaymentInfo } from "@/lib/deposit-collection.server"');
    // Dashboard ham skrinshotni tekshirish uchun server yordamchisini yuklamaydi.
    expect(source(DASHBOARD)).not.toContain("@/lib/deposit-collection.server");
  });

  test("token sozlamani o'chiq holatda ham hisoblamaydi", () => {
    const fn = source(PUBLIC_FNS);
    const attach = sliceBetween(fn, "async function attachDepositToken(", "/* ---------------------------- avans skrinshoti");
    expect(attach).toContain("if (!appointmentId || amount <= 0) return null;");
    expect(attach).toContain("if (!avans.enabled) return null;");
    // Bron avans yuzasidan buzilmaydi: har qanday xato `null`ga aylanadi.
    expect(attach).toContain("if (error) return null;");
    expect(attach).toContain("} catch {");
    expect(fn).toContain(
      "const depositPayment = await attachDepositToken(business.id, appointmentId, depositAmount, avans);",
    );
    expect(fn.indexOf("const depositPayment = await attachDepositToken")).toBeGreaterThan(
      fn.indexOf(".insert("),
    );
  });

  test("avans summasi bir marta o'qilgan sozlamadan hisoblanadi va sahifaga ham shu beriladi", () => {
    const fn = source(PUBLIC_FNS);
    const create = sliceBetween(fn, "export const createPublicBooking", "async function attachDepositToken");
    // Ikkinchi marta o'qib bir-biriga mos kelmaydigan summa chiqmasligi kerak.
    expect(create).toContain("const avans = await readDepositCollection(business.id);");
    expect(create).toContain("const depositAmount = avansFor(service, Number(service.price), avans);");
    expect(create.match(/readDepositCollection\(/g)).toHaveLength(1);
    // Mijoz tanlash paytidagi sariq ogohlantirish to'lanadigan summa bilan ayrilmasin.
    expect(fn).toContain("depositEnabled: avans.enabled");
    expect(fn).toContain("depositAmount: avans.amount");
    const page = source(BOOKING_PAGE);
    expect(page).toContain(
      "? avansFor(activeService, Number(activeService.price), {",
    );
  });
});

describe("skrinshot yuklash xavfsizligi", () => {
  test("kalit holatdan oldin tekshiriladi va so'rovlar sanaladi", () => {
    const upload = sliceBetween(source(PUBLIC_FNS), "export const uploadDepositReceipt", "export type PublicBookingStatus");
    expect(upload).toContain('rateLimited(bookingKey, RECEIPT_LIMIT_PER_BOOKING, RECEIPT_WINDOW_MS)');
    expect(upload).toContain('rateLimited(callerKey("deposit-receipt"), RECEIPT_LIMIT_PER_CALLER');
    const gate = sliceBetween(upload, "const row = (rowResult ?? null)", "Buffer.from(data.image");
    expect(gate.indexOf("receiptTokenMatches(data.token, receipt.tokenHash)")).toBeLessThan(
      gate.indexOf('row.status === "cancelled"'),
    );
    expect(gate.indexOf('receiptTokenMatches(data.token, receipt.tokenHash)')).toBeLessThan(
      gate.indexOf('depositState(row) !== "pending"'),
    );
    // Begona `id` ham oddiy kalit xatosi bilan javob oladi — bron sanashning iloji yo'q.
    expect(gate).toContain("if (!row || !receiptTokenMatches(data.token, receipt.tokenHash))");
  });

  test("fayl saqlanishi biznes chegarasi ichida va qayta tekshiriladi", () => {
    const upload = sliceBetween(source(PUBLIC_FNS), "export const uploadDepositReceipt", "export type PublicBookingStatus");
    expect(upload).toContain("const check = checkReceiptFile(bytes, data.contentType);");
    expect(upload).toContain('if ("error" in check) throw new Error(check.error);');
    expect(upload).toContain("const path = receiptPath(business.id, row.id, check.kind);");
    expect(upload).toContain('bucket: "crm_attachments"');
    expect(upload).toContain("resetHits(bookingKey);");
    // Rasm Telegram'ga bormasa ham yuklash muvaffaqiyatli hisoblanadi.
    const notify = sliceBetween(upload, "await import(\"./telegram-appointments.server\")", "return { ok: true };");
    expect(notify).toContain("sendDepositReceiptPhoto(business.id, {");
    expect(upload).toContain("} catch {");
  });

  test("dashboard chekni faqat ruxsat berilgan rol ochadi, URL imzoLangan va qisqa muddatli", () => {
    const fn = source(APPT_FNS);
    const receiptFn = sliceBetween(fn, "export const getDepositReceiptUrl", "export const recordDeposit");
    expect(receiptFn).toContain("requirePermission(");
    expect(receiptFn).toContain('"appointments.manage"');
    expect(receiptFn).toContain('.eq("business_id", businessId)');
    expect(receiptFn).toContain('signedDownloadUrl("crm_attachments", receipt.path, 600)');
    const dashboard = source(DASHBOARD);
    expect(dashboard).toContain("{hasDepositReceipt(row) ? (");
    expect(dashboard).toContain("getDepositReceiptUrl({ data: { id } })");
  });

  test("skrinshot Telegram'ga foto bo'lib, eski Tasdiq/Bekor tugmalari bilan boradi", () => {
    const tg = source(TG_APPTS);
    const receiptPhoto = sliceBetween(tg, "export async function sendDepositReceiptPhoto", "const PHOTO_SUFFIX");
    expect(receiptPhoto).toContain("await bookingTargets(businessId, supabaseAdmin)");
    expect(receiptPhoto).toContain('storage.readObject("crm_attachments", receipt.path)');
    expect(receiptPhoto).toContain("const markup = appointmentButtons(receipt.appointmentId);");
    expect(receiptPhoto).toContain(
      ".sendPhoto(token, row.telegram_chat_id, file.data, filename, caption, file.contentType, markup)",
    );
    // Xato yutiladi: bildirishnoma bronni orqaga qaytarmasligi kerak.
    expect(receiptPhoto).toContain('.catch((error: unknown) => console.error("[telegram-booking] receipt photo failed", error))');

    const report = source(TG_REPORT);
    expect(report).toContain("/sendPhoto");
    expect(report).toContain("form.append(\"photo\", new Blob([payload], { type: contentType }), filename)");
  });
});

describe("avans sozlamalarini saqlash", () => {
  test("tugmani faqat egasi yoki admin yoqadi va manzilsiz yoqib bo'lmaydi", () => {
    const fn = source(PUBLIC_FNS);
    const save = sliceBetween(fn, "export const saveDepositCollection", "export const setBookingLeadMinutes");
    expect(save).toContain('can(role as MemberRole | null, "members.manage")');
    expect(save).toContain('if (data.enabled && !card && !link)');
    expect(save).toContain("const link = cleanDepositLink(data.link.trim());");
    // Summa butun son bo'lib yoziladi va ustun nomi bilan birga saqlanadi.
    expect(save).toContain("const amount = Math.round(data.amount);");
    expect(save).toContain("deposit_amount: amount,");
    expect(save).toContain(".eq(\"business_id\", businessId)");
  });

  test("ega ko'ra oladigan sozlama xom qatordan o'qiladi — tugma o'chiq ham bo'lsa", () => {
    const fn = source(PUBLIC_FNS);
    expect(fn).toContain(
      "deposit: readStoredDepositCollection(settingsRow as Record<string, unknown> | null),",
    );
    // Ommaviy tomon karta raqamini bron yaratilgunga qadar olmaydi.
    const pageData = sliceBetween(fn, "export const getPublicBookingPage", "export const createPublicBooking");
    expect(pageData).not.toContain("depositCard");
    expect(pageData).toContain("depositEnabled: avans.enabled");
  });
});

describe("Tasdiq tugmasi skrinshot fotosida ham ishlaydi", () => {
  test("foto xabarda matn emas caption tahrirlanadi va ko'rinish xatosi yutiladi", () => {
    const tg = source(TG_SERVER);
    const headline = sliceBetween(tg, "export async function replaceMessageHeadline(", "/** Xabar ostidagi tugmalarni");
    expect(headline).toContain("await editMessageText(token, chatId, messageId, text);");
    expect(headline).toContain("await editMessageCaption(token, chatId, messageId, text);");
    expect(headline).toContain('console.error("[telegram] replaceMessageHeadline failed"');
    // Caption so'rovi Telegram'ning `editMessageCaption` metodiga boradi.
    expect(tg).toContain('telegramCall(token, "editMessageCaption"');
    expect(tg).toContain("caption: text,");
    // Qabul kartochkasi endi shu yordamchi orqali yangilanadi: 400 xato egasiga
    // «Hisobotni yaratishda xatolik» bo'lib chiqmasligi uchun.
    const appt = source(TG_APPTS);
    expect(appt).toContain("await replaceMessageHeadline(");
    expect(appt).not.toContain("await editMessageText(");
    // Baza yozuvi tahrirdan oldin: tugma ishlasa status almashgan bo'ladi.
    const confirm = sliceBetween(appt, "await setStatus(link, id, status);", "tez qabul yaratish");
    expect(confirm).toContain("await replaceMessageHeadline(");
    expect(confirm).toContain("await removeInlineButtons(");
  });
});

describe("Tasdiq va Bekor avansni To'lovlar daftariga yozadi", () => {
  const appt = source(TG_APPTS);
  const confirm = sliceBetween(appt, "async function confirmAvansLine(", "async function cancelAvansLine(");
  const cancel = sliceBetween(appt, "async function cancelAvansLine(", "/** Bronning avans holati");
  const load = sliceBetween(appt, "async function loadAvans(", "async function sendCustomerCard(");

  test("faqat skrinshoty bor va avansi kutilayotgan bron kirim bo'ladi", () => {
    expect(confirm).toContain('if (!row || depositState(row) !== "pending") return "";');
    expect(confirm).toContain('if (!readDepositReceipt(row.data).path) return "";');
    expect(confirm).toContain("await recordDepositPayment({");
    // Botda pul o'tkazma bo'lib yoziladi va xodim o'zi (link.user_id) saqlanadi.
    expect(confirm).toContain('method: "transfer",');
    expect(confirm).toContain("actorUserId: link.user_id,");
  });

  test("avans puli daftariga tushgan bo'lsa, Bekor uni «qaytarildi» qiladi", () => {
    expect(cancel).toContain('if (depositState(row) === "paid") {');
    expect(cancel).toContain("await refundDepositPayment({");
  });

  test("skrinshot bor lekin pul qabul qilinmagan — faqat ogohlantiradi, yozmaydi", () => {
    expect(cancel).toContain('if (depositState(row) === "pending" && readDepositReceipt(row.data).path)');
    expect(cancel).toContain("⚠️ <b>Avans skrinshoti bor:</b>");
    expect(cancel).toContain("mijozga qaytaring");
    // Ogohlantirish shoxi hech qanday yozuv qilmaydi: chaqiruv undan oldin tugaydi.
    expect(cancel.indexOf("refundDepositPayment(")).toBeLessThan(
      cancel.indexOf('depositState(row) === "pending"'),
    );
  });

  test("pul yozuvi xatosi tugmani buzmaydi — jim log'ga yoziladi", () => {
    expect(confirm).toContain('console.error("[telegram] avans settlement failed"');
    expect(cancel).toContain('console.error("[telegram] avans refund failed"');
  });

  test("avans holati faqat shu biznes qatoridan o'qiladi", () => {
    expect(load).toContain('if (error) throw new Error(error.message);');
    expect(load).toContain('.eq("business_id", link.business_id)');
    expect(load).toContain('"data, deposit_amount, deposit_paid_at, deposit_refunded_at"');
  });

  test("har ikkala tugma o'z avans setrini oladi va salavaga qo'shadi", () => {
    const wired = sliceBetween(appt, "await setStatus(link, id, status);", "tez qabul yaratish");
    expect(wired).toContain('action === "confirm" ? await confirmAvansLine(link, id) : await cancelAvansLine(link, id)');
    expect(wired).toContain("${avansLine}");
    expect(confirm).toContain("💰 <b>Avans qabul qilingan deb yozildi:</b>");
    expect(cancel).toContain("↩️ <b>Avans qaytarilgan deb yozildi:</b>");
  });

  test("daftarga yozish bitta joyda — bot pul yozuvini nusxa qilmaydi", () => {
    expect(appt).not.toContain('from("payments")');
    expect(appt).toContain('from "./deposit-settlement.server"');
  });
});

describe("qoraqalpoqcha matn", () => {
  test("avans yozuvlari qoraqalpoqcha tarjimaga ega, o'zbekcha kalitga qaytmaydi", () => {
    const kaaKeys = [
      "1-qadam: Avansni to'lang",
      "2-qadam: To'langan skrinshotni yuboring",
      "Karta raqami",
      "To'lov havolasi",
      "Skrinshotni yuborish",
      "Rasm tanlash (PNG, JPG, WEBP)",
    ];
    for (const key of kaaKeys) {
      expect(table[key]).toBeTruthy();
      expect(table[key]).not.toBe(key);
    }
    expect(table["To'lov havolasi"]).toContain("silteme");
    expect(table["Karta raqami"]).toBe("Karta nomeri");
  });
});
