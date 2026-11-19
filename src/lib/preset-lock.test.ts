// @ts-nocheck
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { PRESET_LOCK_MESSAGE, presetChangeAllowed } from "@/lib/crm-config.functions";

const LIB = join(import.meta.dir);
const ROUTES = join(import.meta.dir, "..", "routes", "_authenticated");

function source(path: string) {
  return readFileSync(path, "utf8");
}

/** Bir server funksiyasining matni — keyingi `export const` gacha. */
function handlerBody(text: string, name: string) {
  const start = text.indexOf(`export const ${name} =`);
  expect(start, `Bu funksiya yo‘q: ${name}`).toBeGreaterThan(-1);
  const next = text.indexOf("export const ", start + 1);
  return next === -1 ? text.slice(start) : text.slice(start, next);
}

describe("biznes turi qulfi", () => {
  test("birinchi tanlov va turni almashtirmaslik qulfdan tashqarida", () => {
    expect(presetChangeAllowed({ hasStoredPreset: false, isSamePreset: false, isSuperAdmin: false })).toBe(true);
    expect(presetChangeAllowed({ hasStoredPreset: true, isSamePreset: true, isSuperAdmin: false })).toBe(true);
  });

  test("saqlangan turni o‘zgartirish faqat Super Admin qo‘lida", () => {
    expect(presetChangeAllowed({ hasStoredPreset: true, isSamePreset: false, isSuperAdmin: false })).toBe(false);
    expect(presetChangeAllowed({ hasStoredPreset: true, isSamePreset: false, isSuperAdmin: true })).toBe(true);
  });

  test("preset yozadigan to‘rt yo‘l ham qulfdan o‘tadi", () => {
    const text = source(join(LIB, "crm-config.functions.ts"));
    for (const name of ["generateCrmConfig", "updateCrmConfig", "switchCrmPreset", "syncPresetModules"]) {
      expect(handlerBody(text, name), `${name} qulfni chaqirmaydi`).toContain("assertPresetUnlocked(");
    }
  });

  test("qo‘shimcha sinxron faqat preset almashtirsa qulflanadi", () => {
    const body = handlerBody(source(join(LIB, "crm-config.functions.ts")), "syncPresetModules");
    expect(body).toContain("if (data.presetId) await assertPresetUnlocked(");
  });

  test("ega plitkalarni ko‘rmaydi — faqat qulflangan yozuv", () => {
    const ui = source(join(ROUTES, "dashboard.settings.tsx"));
    expect(ui).toContain("isSuperAdmin ? (");
    expect(ui).toContain("{isSuperAdmin && target && target.id !== currentId ? (");
    expect(ui).toContain(PRESET_LOCK_MESSAGE);
  });

  test("getSettings Super Admin belgisini beradi", () => {
    expect(source(join(LIB, "settings.functions.ts"))).toContain("isSuperAdmin: superFlag.data === true");
  });
});
