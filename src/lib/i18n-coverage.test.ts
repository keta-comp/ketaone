// @ts-nocheck
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";

const TABLES = { en, ru, kaa };
const LIB = join(import.meta.dir);
const ROUTES = join(import.meta.dir, "..", "routes", "_authenticated");
const COMPONENTS = join(import.meta.dir, "..", "components", "app");

function source(path) {
  return readFileSync(path, "utf8");
}

/** t("...") chaqiruvlaridagi aniq kalitlar; o'zgaruvchili t(key) bu yerda yo'q. */
function translationKeys(text) {
  const keys = new Set();
  const re = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
  let match;
  while ((match = re.exec(text))) keys.add(JSON.parse(`"${match[1]}"`));
  return [...keys];
}

describe("lug'atlar bir xil kalit to'plamiga ega", () => {
  test("en/ru/kaa kalitlari teng — bir tilga qo'shilib, boshqasida qolib ketmaydi", () => {
    const base = Object.keys(en).sort();
    expect(Object.keys(ru).sort()).toEqual(base);
    expect(Object.keys(kaa).sort()).toEqual(base);
  });

  test("har bir kalitning qiymati satr — bo'sh satr ham tarjima (masalan en «ta»)", () => {
    for (const [lang, table] of Object.entries(TABLES)) {
      for (const [key, value] of Object.entries(table)) {
        expect(typeof value, `${lang}: ${key}`).toBe("string");
      }
    }
  });
});

describe("import va guruhlar sahifasi to'liq tarjima qilingan", () => {
  const files = [
    join(COMPONENTS, "StudentImportDialog.tsx"),
    join(ROUTES, "dashboard.groups.tsx"),
    join(ROUTES, "dashboard.customers.index.tsx"),
    // AI Operator SMS sahifasi: menyudagi tugma ham, xabarlar ham uch tilda bo'lishi kerak.
    join(ROUTES, "dashboard.ai-operator.tsx"),
    // Ega ekrani: bitta betdagi har bir matn uch tilda ham bo'lishi shart.
    join(COMPONENTS, "OwnerCockpit.tsx"),
  ];

  test("har bir t() kaliti uchta lug'atda ham bor", () => {
    for (const file of files) {
      for (const key of translationKeys(source(file))) {
        for (const [lang, table] of Object.entries(TABLES)) {
          expect(Object.prototype.hasOwnProperty.call(table, key), `${lang} yetishmaydi: ${key}`).toBe(true);
        }
      }
    }
  });

  test("import xabarlari ham tarjima qilinadi (server matni emas, kalit)", () => {
    const messages = new Set();
    for (const [file, re] of [
      [join(LIB, "student-import.ts"), /errors\.push\(\s*"((?:[^"\\]|\\.)*)"/g],
      [join(LIB, "student-import.server.ts"), /emptySheet\(\s*"((?:[^"\\]|\\.)*)"/g],
      [join(LIB, "student-import.functions.ts"), /noteIssue\([^,]+,[^,]+,\s*"((?:[^"\\]|\\.)*)"/g],
    ]) {
      let match;
      while ((match = re.exec(source(file)))) messages.add(JSON.parse(`"${match[1]}"`));
    }
    expect(messages.size).toBeGreaterThan(5);
    for (const message of messages) {
      for (const [lang, table] of Object.entries(TABLES)) {
        expect(Object.prototype.hasOwnProperty.call(table, message), `${lang} yetishmaydi: ${message}`).toBe(true);
      }
    }
  });

  test("dinamik xabarlar {param} bilan keladi — matn serverda yig'ilmaydi", () => {
    const text = source(join(LIB, "student-import.functions.ts"));
    expect(text).toContain('"Guruh topilmadi: {group}"');
    expect(text).toContain('"“{group}” guruhida joy qolmadi"');
    expect(text).toContain('"Guruhga biriktirilmadi: {reason}"');
    expect(text).not.toMatch(/noteIssue\([^)]*`/);
  });
});

describe("avans atamasi qoraqalpoqcha eganing so'zi bilan", () => {
  test("«alshaq» va «mıyzer» butun lug'atda yo'q", () => {
    for (const value of Object.values(kaa)) {
      const lower = value.toLowerCase();
      expect(lower).not.toContain("alshaq");
      expect(lower).not.toContain("mıyzer");
    }
  });

  test("bron avansi «avans», mijoz «klient» deb yoziladi", () => {
    expect(kaa["1-qadam: Avansni to'lang"]).toBe("1-qadem: Avanstı tóleń");
    expect(kaa["Avans: {sum}"]).toBe("Avans: {sum}");
    expect(kaa["Avans summasi (har bron uchun)"]).toBe("Avans soması (hár bir bronǵa)");
    expect(kaa["Mijoz avansni o'zi to'lab, skrinshotini yuborsin"]).toBe(
      "Klient avanstı ózi tólep, skrinshotin jibersin",
    );
  });
});