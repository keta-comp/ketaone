// @ts-nocheck
/**
 * Sessiya keshining kafolatlari (statik tekshiruv).
 *
 * Nega kesh: har bir autlangan so'rov sessiyani bazada tekshiradi. So'rovning
 * o'zi 0,1 ms, lekin Worker bilan Neon orasidagi bir round-trip ~600 ms — bitta
 * sahifa ochilishida bir nechta shunday so'rov yig'iladi. Kesh shu narxni
 * oladi, evaziga sessiya buzilgandan keyin qisqa vaqt ichida kirish mumkin
 * bo'ladi, shuning uchun TTL chegarasi va tozalash nuqtalari test qilinadi.
 */
import { expect, test, describe } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const LIB_DIR = fileURLToPath(new URL("./", import.meta.url));
const source = readFileSync(`${LIB_DIR}auth.server.ts`, "utf8");

function fnBody(name) {
  const start = source.indexOf(`export async function ${name}(`);
  if (start < 0) return "";
  const next = source.indexOf("\nexport ", start + 1);
  return source.slice(start, next < 0 ? source.length : next);
}

describe("sessiya keshi", () => {
  test("kesh urilganda bazaga so'rov ketmaydi", () => {
    const body = fnBody("currentSession");
    expect(body.includes("const token = cookie.split")).toBe(true);
    expect(body.indexOf("cachedSession(token)")).toBeGreaterThan(-1);
    expect(body.indexOf("cachedSession(token)")).toBeLessThan(body.indexOf("ownerSql()"));
  });

  test("faqat muvaffaqiyatli sessiya saqlanadi", () => {
    const body = fnBody("currentSession");
    // Bloklangan foydalanuvchi keshga tushmasligi kerak: tekshiruv avval keladi.
    expect(body.indexOf("row.banned")).toBeLessThan(body.indexOf("rememberSession("));
    expect(body.indexOf("return null")).toBeLessThan(body.indexOf("rememberSession("));
  });

  test("TTL chegaralangan — sessiya buzilishi uzoq vaqrga qolmaydi", () => {
    const match = /const SESSION_CACHE_TTL_MS = ([\d_]+)/.exec(source);
    expect(match).toBeTruthy();
    const ttl = Number(match[1].replace(/_/g, ""));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60_000);
  });

  test("kesh hajmi cheklangan (isolate xotirasi o'sib ketmasligi uchun)", () => {
    expect(/const SESSION_CACHE_MAX = (\d+)/.test(source)).toBe(true);
    expect(source.includes("sessionCache.size >= SESSION_CACHE_MAX")).toBe(true);
    expect(source.includes("sessionCache.delete(oldest)")).toBe(true);
  });

  test("chiqish va parol almashtirish keshni tozalaydi", () => {
    for (const name of ["signOut", "changePassword", "resetPassword"]) {
      expect(fnBody(name).includes("dropSessionCache()")).toBe(true);
    }
  });

  test("kesh yozuvi faqat bitta joyda — boshqa modul sessiyani uymaydi", () => {
    const writes = source.split("\n").filter((line) => line.includes("sessionCache.set("));
    expect(writes.length).toBe(1);
  });
});
