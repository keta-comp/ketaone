// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { differenceSumOfRows, widgetTableOf } from "@/lib/crm-backed";
import { moneyValue } from "@/lib/types";

describe("widgetTableOf", () => {
  test("qabul moduli sahifaga bog'langan bo'lsa ham appointments jadvalidan sanaladi", () => {
    expect(
      widgetTableOf({ key: "qabul", label: "Qabul", table: "appointments", link: "/dashboard/appointments" }),
    ).toBe("appointments");
  });

  test("eski konfiguratsiyada table bo'lmasa link jadvalni belgilaydi", () => {
    expect(widgetTableOf({ key: "tolovlar", label: "To‘lovlar", link: "/dashboard/payments" })).toBe("payments");
  });

  test("yadro jadvaliga kirmagan modul vidjet sanoviga yaroqsiz", () => {
    expect(widgetTableOf({ key: "mijozlar", label: "Mijozlar", link: "/dashboard/customers" })).toBeNull();
    expect(widgetTableOf({ key: "xizmatlar", label: "Xizmatlar" })).toBeNull();
    expect(widgetTableOf(undefined)).toBeNull();
  });
});

describe("moneyValue", () => {
  test("CRM matnidan summa o'qiladi", () => {
    expect(moneyValue("1 200 000")).toBe(1200000);
    expect(moneyValue("250000")).toBe(250000);
    expect(moneyValue("")).toBe(0);
    expect(moneyValue("tekinga")).toBe(0);
    expect(moneyValue(-500)).toBe(0);
    expect(moneyValue(null)).toBe(0);
  });
});

describe("differenceSumOfRows", () => {
  const row = (data: Record<string, unknown> | null) => ({ data });

  test("narxdan to‘langan ayiriladi va bo‘sh qatorlar hisobga kiradi", () => {
    const rows = [
      row({ narx: "1 200 000", tolangan: "200000" }),
      row({ narx: "500000", tolangan: "" }),
      row({ narx: "300000", tolangan: "300000" }),
      row(null),
    ];
    expect(differenceSumOfRows(rows, "narx", "tolangan")).toBe(1500000);
  });

  test("ortiqcha to‘lov boshqa qarzni kamaytirmaydi", () => {
    const rows = [row({ narx: "100000", tolangan: "400000" }), row({ narx: "250000", tolangan: "100000" })];
    expect(differenceSumOfRows(rows, "narx", "tolangan")).toBe(150000);
  });

  test("maydon kaliti bo‘lmasa yig‘indi nol", () => {
    expect(differenceSumOfRows([row({ narx: "10" })], "narx", "narx")).toBe(0);
    expect(differenceSumOfRows([], "narx", "tolangan")).toBe(0);
  });
});
