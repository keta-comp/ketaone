// @ts-nocheck
import { describe, expect, test } from "bun:test";

import {
  RECEIPT_MAX_BYTES,
  checkReceiptFile,
  cleanDepositLink,
  depositPaymentInfo,
  hashReceiptToken,
  issueReceiptToken,
  normalizeDepositCollection,
  normalizeAvansAmount,
  readDepositReceipt,
  readStoredDepositCollection,
  receiptKindForContentType,
  receiptPath,
  receiptTokenMatches,
  sniffReceiptImage,
  withReceiptToken,
  withReceiptUpload,
} from "./deposit-collection.server";

/** Magik baytlardan boshlang'ich fayl yasaydi — haqiqiy rasm shart emas. */
function fileOf(bytes: number[], fill = 0): Uint8Array {
  return Uint8Array.from([...bytes, ...Array.from({ length: fill }, () => 0)]);
}

const PNG = fileOf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 64);
const JPG = fileOf([0xff, 0xd8, 0xff, 0xe0], 64);
const WEBP = Uint8Array.from(
  [...[0x52, 0x49, 0x46, 0x46], ...[0, 0, 0, 0], ...[0x57, 0x45, 0x42, 0x50], ...Array.from({ length: 64 }, () => 0)],
);

describe("avans yig'ish bayrog'i", () => {
  test("ustunlar bo'lmagan eski qator o'chiq holatni beradi", () => {
    expect(normalizeDepositCollection({})).toEqual({ enabled: false, card: "", link: "", amount: 0 });
    expect(normalizeDepositCollection(null)).toEqual({ enabled: false, card: "", link: "", amount: 0 });
    expect(normalizeDepositCollection({ deposit_enabled: false, deposit_card: "8600 1111" }).enabled).toBe(false);
  });

  test("bayroq yoqilganda karta, havola va umumiy avans summasi tozalanadi", () => {
    const settings = normalizeDepositCollection({
      deposit_enabled: true,
      deposit_card: "  8600 1234 5678 9012  ",
      deposit_link: "https://pay.uz/abcd",
      deposit_amount: "25000.00",
    });
    expect(settings).toEqual({
      enabled: true,
      card: "8600 1234 5678 9012",
      link: "https://pay.uz/abcd",
      amount: 25_000,
    });
  });

  test("xizmat qoidasi bo'lmaganda ishlatiladigan umumiy avans summasi", () => {
    expect(normalizeAvansAmount("30000")).toBe(30_000);
    expect(normalizeAvansAmount(12_500.4)).toBe(12_500);
    // Xato yozilgan qiymat mijozdan pul so'ramaydi.
    for (const bad of [undefined, null, "", "matn", NaN, -5000, 0]) expect(normalizeAvansAmount(bad)).toBe(0);
    expect(normalizeAvansAmount(999_999_999_999_999)).toBe(1_000_000_000_000);
  });

  test("bayroq o'chiq bo'lsa ham saqlangan karta, havola va suma ko'rinadi", () => {
    const stored = readStoredDepositCollection({
      deposit_enabled: false,
      deposit_card: "8600 1234 5678 9012",
      deposit_link: "https://pay.uz/abcd",
      deposit_amount: "20000",
    });
    expect(stored).toEqual({ enabled: false, card: "8600 1234 5678 9012", link: "https://pay.uz/abcd", amount: 20_000 });
    // Ustunlar yo'q qator ham xato bermaydi — sozlama bloki yashirin qoladi.
    expect(readStoredDepositCollection({})).toEqual({ enabled: false, card: "", link: "", amount: 0 });
    expect(readStoredDepositCollection(null)).toEqual({ enabled: false, card: "", link: "", amount: 0 });
  });

  test("havola faqat http(s): boshqa sxema rad etiladi", () => {
    expect(cleanDepositLink("javascript:alert(1)")).toBe("");
    expect(cleanDepositLink("data:text/html,<script>alert(1)</script>")).toBe("");
    expect(cleanDepositLink("not a url")).toBe("");
    expect(cleanDepositLink("https://pay.uz/x")).toBe("https://pay.uz/x");
  });
});

describe("avans to'lov qadami", () => {
  test("bayroq o'chiq bo'lsa mijozga avans qadami ko'rsatilmaydi", () => {
    const token = issueReceiptToken();
    expect(depositPaymentInfo({ enabled: false, card: "8600", link: "" }, 50000, "appt-1", token)).toBeNull();
    expect(depositPaymentInfo({ enabled: true, card: "", link: "" }, 50000, "appt-1", token)).toBeNull();
    expect(depositPaymentInfo({ enabled: true, card: "8600", link: "" }, 0, "appt-1", token)).toBeNull();
    expect(depositPaymentInfo({ enabled: true, card: "8600", link: "" }, 50000, null, token)).toBeNull();
  });

  test("yoqilganda havola va token bilan to'lov ma'lumoti chiqadi", () => {
    const token = issueReceiptToken(new Date("2026-11-07T10:00:00Z"));
    const info = depositPaymentInfo({ enabled: true, card: "", link: "https://pay.uz/x" }, 30000, "appt-1", token);
    expect(info).toEqual({ amount: 30000, card: "", link: "https://pay.uz/x", appointment_id: "appt-1", token: token.token });
  });
});

describe("chek tokeni", () => {
  test("token ochiq holda saqlanmaydi, hash orqali solinadi", () => {
    const token = issueReceiptToken(new Date("2026-11-07T10:00:00Z"));
    expect(token.token).not.toBe(token.tokenHash);
    expect(token.tokenHash).toBe(hashReceiptToken(token.token));
    expect(receiptTokenMatches(token.token, token.tokenHash)).toBe(true);
    expect(receiptTokenMatches("boshqa-token", token.tokenHash)).toBe(false);
    expect(receiptTokenMatches("", token.tokenHash)).toBe(false);
    expect(receiptTokenMatches(token.token, "")).toBe(false);
  });

  test("token bron yaratilganda data'ga yoziladi va eski maydonlarni o'chirmaydi", () => {
    const token = issueReceiptToken(new Date("2026-11-07T10:00:00Z"));
    const data = withReceiptToken({ note: "eski izoh" }, token);
    expect(data.note).toBe("eski izoh");
    expect(readDepositReceipt(data).tokenHash).toBe(token.tokenHash);
    expect(readDepositReceipt(data).path).toBe("");
  });

  test("data jsonb xilma-xil bo'lsa ham o'qish xato bermaydi", () => {
    for (const value of [null, undefined, {}, "matn", [], 42]) {
      expect(readDepositReceipt(value)).toEqual({
        tokenHash: "",
        issuedAt: "",
        path: "",
        contentType: "",
        bytes: 0,
        uploadedAt: "",
      });
    }
  });
});

describe("skrinshot faylini tekshirish", () => {
  test("format bilan magik baytlar mos kelishi shart", () => {
    expect(checkReceiptFile(PNG, "image/png")).toEqual({ kind: "png" });
    expect(checkReceiptFile(JPG, "image/jpeg")).toEqual({ kind: "jpg" });
    expect(checkReceiptFile(WEBP, "image/webp; charset=binary")).toEqual({ kind: "webp" });
    expect(checkReceiptFile(PNG, "image/jpeg").error).toContain("mos kelmadi");
    expect(checkReceiptFile(Uint8Array.from([0x25, 0x50, 0x44, 0x46, 1, 2, 3, 4, 5, 6, 7, 8, 9]), "image/png").error).toContain(
      "rasm emas",
    );
    expect(checkReceiptFile(PNG, "application/pdf").error).toContain("PNG, JPG yoki WEBP");
  });

  test("bo'sh va 2 MB dan ortiq fayl rad etiladi", () => {
    expect(checkReceiptFile(new Uint8Array(0), "image/png").error).toContain("2 MB");
    const oversized = new Uint8Array(RECEIPT_MAX_BYTES + 1);
    oversized.set(PNG);
    expect(checkReceiptFile(oversized, "image/png").error).toContain("2 MB");
  });

  test("content-type variantlari tushuniladi, nomalangan formatlar yo'q", () => {
    expect(receiptKindForContentType("image/JPG")).toBe("jpg");
    expect(receiptKindForContentType("text/plain")).toBeNull();
    expect(receiptKindForContentType(null)).toBeNull();
  });

  test("skrinshot yo'li biznes UUID'i bilan boshlanadi — tenant chegarasi", () => {
    const path = receiptPath("6f6f6f6f-6f6f-6f6f-6f6f-6f6f6f6f6f6f", "appt-1", "png");
    expect(path).toBe("6f6f6f6f-6f6f-6f6f-6f6f-6f6f6f6f6f6f/deposits/appt-1.png");
    expect(path.startsWith("6f6f6f6f")).toBe(true);
  });

  test("yuklashdan keyin token saqlanadi, fayl ma'lumoti qo'shiladi", () => {
    const token = issueReceiptToken(new Date("2026-11-07T10:00:00Z"));
    const withFile = withReceiptUpload(withReceiptToken(null, token), {
      path: "biz/deposits/appt-1.png",
      contentType: "image/png",
      bytes: 1234,
      uploadedAt: "2026-11-07T10:05:00Z",
    });
    const receipt = readDepositReceipt(withFile);
    expect(receipt.tokenHash).toBe(token.tokenHash);
    expect(receipt.issuedAt).toBe(token.issuedAt);
    expect(receipt.path).toBe("biz/deposits/appt-1.png");
    expect(receipt.bytes).toBe(1234);
  });

  test("sniffReceiptImage noto'g'ri magik baytlarni tanamaydi", () => {
    expect(sniffReceiptImage(Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]))).toBeNull();
  });
});
