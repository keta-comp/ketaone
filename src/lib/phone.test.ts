// @ts-nocheck
import { expect, test } from "bun:test";

import { canonicalPhone, isSamePhone, phoneCore, phoneVariants } from "./phone";

test("raqamning har qanday yozilishi bitta yadroga keladi", () => {
  for (const raw of ["+998 90 123-45-67", "998901234567", "90 123 45 67", "(90)1234567", "+998901234567"]) {
    expect(phoneCore(raw)).toBe("901234567");
  }
  expect(phoneCore("")).toBe("");
  expect(phoneCore(null)).toBe("");
});

test("kanonik ko'rinish bazada bir xil saqlanadi", () => {
  expect(canonicalPhone("90 123 45 67")).toBe("+998901234567");
  expect(canonicalPhone("+998 90 123 45 67")).toBe("+998901234567");
  expect(canonicalPhone("998901234567")).toBe("+998901234567");
  // To'liq bo'lmagan yoki xorijiy raqam xom holicha qoladi — biz uyni ixtiro qilmaymiz.
  expect(canonicalPhone("+7 495 123")).toBe("+7 495 123");
  expect(canonicalPhone(null)).toBe("");
});

test("takror qidiruvi bitta raqamning barcha ko'rinishlarini qamraydi", () => {
  const variants = phoneVariants("+998 90 123-45-67");
  expect(variants).toContain("901234567");
  expect(variants).toContain("998901234567");
  expect(variants).toContain("+998901234567");
  expect(variants).toContain("+998 90 123-45-67");
  expect(phoneVariants("")).toEqual([]);
});

test("bir xil raqam — formatga qaramaydan", () => {
  expect(isSamePhone("+998901234567", "90 123 45 67")).toBe(true);
  expect(isSamePhone("901234567", "901234568")).toBe(false);
  // Qisqa raqamlashtirish tasodifiy moslik bermasin.
  expect(isSamePhone("", "")).toBe(false);
  expect(isSamePhone("12345", "12345")).toBe(true);
});
