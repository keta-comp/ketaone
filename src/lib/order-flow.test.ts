// @ts-nocheck
import { expect, test } from "bun:test";

import {
  allowedNextStatuses,
  canMoveOrderStatus,
  collectedForOrder,
  orderDebt,
  orderPaymentStatus,
  refundedForOrder,
  stockShouldApply,
  stockShouldRevert,
} from "./order-flow";

test("daraja oldinga siljiydi, orqaga faqat bir qadam", () => {
  expect(canMoveOrderStatus("new", "delivered")).toBe(true);
  expect(canMoveOrderStatus("confirmed", "preparing")).toBe(true);
  expect(canMoveOrderStatus("preparing", "confirmed")).toBe(true);
  expect(canMoveOrderStatus("preparing", "new")).toBe(false);
  expect(canMoveOrderStatus("delivered", "preparing")).toBe(false);
});

test("bekor qilish istalgan holatdan, qayta ochish faqat «yangi»ga", () => {
  for (const status of ["new", "confirming", "confirmed", "preparing", "delivered"]) {
    expect(canMoveOrderStatus(status, "cancelled")).toBe(true);
  }
  expect(canMoveOrderStatus("cancelled", "new")).toBe(true);
  expect(canMoveOrderStatus("cancelled", "delivered")).toBe(false);
  expect(allowedNextStatuses("cancelled")).toEqual(["new"]);
  // Yetkazilgan buyurtma faqat bekor qilinishi (qaytarilishi) mumkin.
  expect(allowedNextStatuses("delivered")).toEqual(["cancelled"]);
  expect(allowedNextStatuses("new")).toEqual(["confirming", "confirmed", "preparing", "delivered", "cancelled"]);
});

test("ombor bir marta yechiladi va bekor qilishda bir marta qaytadi", () => {
  expect(stockShouldApply("confirmed", false)).toBe(true);
  // `stock_applied` true bo‘lsa RPC o‘zi hech narsa qilmaydi — bu yerda ham takrorlamaymiz.
  expect(stockShouldApply("delivered", true)).toBe(false);
  expect(stockShouldApply("new", false)).toBe(false);
  expect(stockShouldRevert("cancelled", true)).toBe(true);
  expect(stockShouldRevert("cancelled", false)).toBe(false);
});

test("qabul qilingan pulga qaytarilgan yozuvlar kirmaydi", () => {
  const rows = [
    { amount: "150000", status: "paid" },
    { amount: 50000, status: "partial" },
    { amount: 100000, status: "refunded" },
    { amount: 20000, status: "pending" },
  ];
  expect(collectedForOrder(rows)).toBe(200000);
  expect(refundedForOrder(rows)).toBe(100000);
});

test("to'lov holati pul yozuvidan hisoblanadi, qo'ldan terilmaydi", () => {
  expect(orderPaymentStatus(0, 0, 300000)).toBe("unpaid");
  expect(orderPaymentStatus(100000, 0, 300000)).toBe("partial");
  expect(orderPaymentStatus(300000, 0, 300000)).toBe("paid");
  // Hamma pul qaytarilgan: qo‘ldagi summa 0, lekin bu «to‘lanmagan» emas — «qaytarilgan».
  expect(orderPaymentStatus(0, 300000, 300000)).toBe("refunded");
  // Qisman qaytarilganda qolgan pul miqdoriga qarab holat.
  expect(orderPaymentStatus(200000, 100000, 300000)).toBe("partial");
});

test("qarz manfiy bo‘lmaydi", () => {
  expect(orderDebt(300000, 100000)).toBe(200000);
  expect(orderDebt(300000, 300000)).toBe(0);
  expect(orderDebt(300000, 400000)).toBe(0);
});
