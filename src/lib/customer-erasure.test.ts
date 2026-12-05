// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { erasureProblem, paymentsToCancel } from "./customer-erasure";

describe("mijoz ma'lumotlarini o'chirish yon ta'sirlari", () => {
  test("faqat biznes egasi ruxsat etiladi", () => {
    expect(erasureProblem("owner")).toBe("");
    expect(erasureProblem("admin")).toContain("egasi");
    expect(erasureProblem("teacher")).toContain("egasi");
    expect(erasureProblem("manager")).toContain("egasi");
    expect(erasureProblem(null)).toContain("egasi");
  });

  test("to'lanmagan to'lovlar bekor qilinadi, to'langanlari tegilmaydi", () => {
    const rows = [
      { id: "p1", status: "pending" },
      { id: "p2", status: "paid" },
      { id: "p3", status: "refunded" },
      { id: "p4", status: "pending" },
    ];
    expect(paymentsToCancel(rows)).toEqual(["p1", "p4"]);
  });

  test("buyurtmaga bog'langan qarzga tegilmaydi — uni buyurtma oqimi yopadi", () => {
    expect(
      paymentsToCancel([
        { id: "p1", status: "pending", order_id: "o1" },
        { id: "p2", status: "pending", order_id: null },
        { id: "p3", status: "pending", order_id: "" },
      ]),
    ).toEqual(["p2", "p3"]);
  });

  test("bo'sh ro'yxat xato bermaydi", () => {
    expect(paymentsToCancel([])).toEqual([]);
  });
});
