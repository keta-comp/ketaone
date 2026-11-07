// @ts-nocheck
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import {
  DEPOSIT_METHODS,
  DEPOSIT_METHOD_LABELS,
  DEPOSIT_STATE_LABELS,
  DEPOSIT_STATES,
  DEPOSIT_TYPE_LABELS,
  DEPOSIT_TYPES,
  canRecordDeposit,
  canRefundDeposit,
  depositFor,
  depositOutstanding,
  depositState,
  pendingDepositTotal,
  avansFor,
} from "./deposit";
/** Ikki eksport orasidagi matn — statik tekshiruv handler bo'ylab yurishi uchun. */
function sliceBetween(source: string, from: string, to: string): string {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
}

describe("depositFor", () => {
  test("qoida yo‘q yoki qiymat nol — depozit olinmaydi", () => {
    expect(depositFor({ deposit_type: "none", deposit_value: 50 }, 100_000)).toBe(0);
    expect(depositFor({ deposit_type: "percent", deposit_value: 0 }, 100_000)).toBe(0);
    expect(depositFor(null, 100_000)).toBe(0);
  });

  test("foiz narxdan hisoblanadi va 100 so‘mga yuqoriga yaxlitlanadi", () => {
    expect(depositFor({ deposit_type: "percent", deposit_value: 30 }, 100_000)).toBe(30_000);
    expect(depositFor({ deposit_type: "percent", deposit_value: 15 }, 33_450)).toBe(5_100);
  });

  test("100% dan yuqori foiz talab qilingan summa narxdan oshmaydi", () => {
    expect(depositFor({ deposit_type: "percent", deposit_value: 150 }, 20_000)).toBe(20_000);
  });

  test("qat’iy summa narxdan oshmaydi, narx bo‘lmaganda o‘zi qoladi", () => {
    expect(depositFor({ deposit_type: "fixed", deposit_value: 20_000 }, 50_000)).toBe(20_000);
    expect(depositFor({ deposit_type: "fixed", deposit_value: 70_000 }, 50_000)).toBe(50_000);
    expect(depositFor({ deposit_type: "fixed", deposit_value: 10_000 }, 0)).toBe(10_000);
    expect(depositFor({ deposit_type: "percent", deposit_value: 20 }, 0)).toBe(0);
  });

  test("NUMERIC ustunlar matn bo‘lib qaytsa ham ishlaydi", () => {
    expect(depositFor({ deposit_type: "percent", deposit_value: "20" }, "50000")).toBe(10_000);
    expect(depositFor({ deposit_type: "fixed", deposit_value: "15000.00" }, "50000")).toBe(15_000);
  });
});

describe("avansFor", () => {
  test("xizmat qoidasi bo'lsa u birinchi — umumiy suma uni og'maydi", () => {
    expect(avansFor({ deposit_type: "fixed", deposit_value: 20_000 }, 50_000, { enabled: true, amount: 30_000 })).toBe(
      20_000,
    );
    expect(avansFor({ deposit_type: "percent", deposit_value: 10 }, 50_000, { enabled: true, amount: 100_000 })).toBe(
      5_000,
    );
  });

  test("qoida bo'lmasa tugma yoqilgan biznesning umumiy avans summasi so'raladi", () => {
    const on = { enabled: true, amount: 15_000 };
    expect(avansFor({ deposit_type: "none", deposit_value: 0 }, 50_000, on)).toBe(15_000);
    expect(avansFor(null, 50_000, on)).toBe(15_000);
  });

  test("tugma o'chiq yoki suma 0 bo'lsa avans umuman so'ralmaydi", () => {
    expect(avansFor(null, 50_000, { enabled: false, amount: 15_000 })).toBe(0);
    expect(avansFor(null, 50_000, { enabled: true, amount: 0 })).toBe(0);
  });

  test("umumiy avans narxdan oshmaydi, narx bo'lmaganda o'zi qoladi va matn/haqiqiy son bir xil ishlaydi", () => {
    expect(avansFor(null, 8_000, { enabled: true, amount: 50_000 })).toBe(8_000);
    expect(avansFor(null, 0, { enabled: true, amount: 10_000 })).toBe(10_000);
    expect(avansFor(null, "50000", { enabled: true, amount: "12500.5" })).toBe(12_501);
    expect(avansFor(undefined, 50_000, { enabled: true, amount: NaN })).toBe(0);
  });
});

describe("depositState", () => {
  test("depozit belgilanmagan qabul", () => {
    expect(depositState({ deposit_amount: null })).toBe("none");
    expect(depositState({ deposit_amount: 0, deposit_paid_at: "2026-10-31T10:00:00Z" })).toBe("none");
  });

  test("kutilapti → qabul qilindi → qaytarildi", () => {
    const pending = { deposit_amount: 50_000 };
    expect(depositState(pending)).toBe("pending");
    expect(canRecordDeposit(pending)).toBe(true);
    expect(canRefundDeposit(pending)).toBe(false);

    const paid = { ...pending, deposit_paid_at: "2026-10-31T10:00:00Z", deposit_paid_amount: 50_000 };
    expect(depositState(paid)).toBe("paid");
    expect(canRecordDeposit(paid)).toBe(false);
    expect(canRefundDeposit(paid)).toBe(true);

    const refunded = { ...paid, deposit_refunded_at: "2026-10-31T12:00:00Z" };
    expect(depositState(refunded)).toBe("refunded");
    expect(canRecordDeposit(refunded)).toBe(true);
    expect(canRefundDeposit(refunded)).toBe(false);
  });

  test("qaytarilgan depozit qabul qilingan deb hisoblanmaydi", () => {
    const refunded = { deposit_amount: 30_000, deposit_refunded_at: "2026-10-31T12:00:00Z" };
    expect(depositOutstanding(refunded)).toBe(0);
  });
});

describe("depozit jami", () => {
  test("faqat kutilayotganlar sonaladi va yig'iladi", () => {
    const rows = [
      { deposit_amount: 50_000 },
      { deposit_amount: 30_000, deposit_paid_at: "2026-10-31T09:00:00Z", deposit_paid_amount: 30_000 },
      { deposit_amount: null },
      { deposit_amount: 20_000 },
    ];
    expect(pendingDepositTotal(rows)).toEqual({ count: 2, sum: 70_000 });
    expect(depositOutstanding(rows[0])).toBe(50_000);
  });
});

describe("belgilar", () => {
  test("har bir tur, usul va holatning o‘zbekcha nomi bor", () => {
    expect(DEPOSIT_STATES).toHaveLength(4);
    for (const state of DEPOSIT_STATES) expect(DEPOSIT_STATE_LABELS[state]).toBeTruthy();
    for (const type of DEPOSIT_TYPES) expect(DEPOSIT_TYPE_LABELS[type]).toBeTruthy();
    for (const method of DEPOSIT_METHODS) expect(DEPOSIT_METHOD_LABELS[method]).toBeTruthy();
  });
});

describe("depozit holati bir marta o'zgaradi (poyga)", () => {
  const settle = readFileSync("src/lib/deposit-settlement.server.ts", "utf8");
  const functions = readFileSync("src/lib/appointments.functions.ts", "utf8");
  const record = sliceBetween(functions, "export const recordDeposit", "export const refundDeposit");
  const refund = sliceBetween(functions, "export const refundDeposit", "/* ------------------------------ kpi summary");

  test("qabul qilish holatni faqat «to'lanmagan» qatordan oladi", () => {
    expect(settle).toContain('.is("deposit_paid_at", null)');
    expect(settle).toContain('.is("deposit_refunded_at", null)');
    // Band qilish `payments` yozuvidan oldin bo'lsa — ikkinchi kirim yozilmaydi.
    expect(settle.indexOf('.is("deposit_paid_at", null)')).toBeLessThan(settle.indexOf('from("payments")'));
  });

  test("daftarga yozib bo'lmasa, band qilingan holat orqaga qaytariladi", () => {
    expect(settle).toContain("if (ledgerError)");
    const afterFailure = settle.slice(settle.indexOf("if (ledgerError)"));
    expect(afterFailure).toContain("deposit_paid_at: null");
    // Qaytarishda ham ikki xato yo'li holatni yechadi: daftardagi yozuv
    // yangilanmasa va daftarda «to'langan» yozuv topilmasa.
    expect(settle.split("revertRefundClaim(").length - 1).toBeGreaterThanOrEqual(2);
  });

  test("pul yozuvi bitta joyda — dashboardda nusxa qolinmaydi", () => {
    expect(record).toContain("recordDepositPayment(");
    expect(refund).toContain("refundDepositPayment(");
    expect(functions).not.toContain('from("payments")');
  });

  test("qaytarish faqat «to'langan» holatni bosadi", () => {
    expect(settle).toContain('.not("deposit_paid_at", "is", null)');
    expect(settle).toContain('if (!claimed) return { status: "race-lost" };');
    // Modul faqat holat qaytaradi, aniq o'zbekcha xabar dashboardda qoladi.
    expect(refund).toContain('result.status === "race-lost"');
    expect(refund).toContain("Depozit allaqachon qaytarilgan");
  });
});
