// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";
import { requestLang } from "@/lib/request-lang.server";
import {
  LEGAL_KINDS,
  LEGAL_LABELS,
  LEGAL_PATHS,
  LEGAL_UPDATED,
  legalDoc,
} from "@/lib/legal";

const LANGS = ["uz", "kaa", "ru", "en"] as const;
const LEGAL_PAGE = "src/components/landing/legal-page.tsx";
const LEGAL_ROUTES = ["src/routes/privacy.tsx", "src/routes/terms.tsx", "src/routes/cookies.tsx"];

function doc(kind: (typeof LEGAL_KINDS)[number], lang: string) {
  return legalDoc(kind, lang);
}

describe("huquqiy hujjatlar — to'rt tilli katalog", () => {
  test("har bir hujjatning to'rt tili ham bor va bandlari to'liq", () => {
    for (const kind of LEGAL_KINDS) {
      for (const lang of LANGS) {
        const text = doc(kind, lang);
        expect(text.title.length).toBeGreaterThan(8);
        expect(text.description.length).toBeGreaterThan(20);
        expect(text.intro.length).toBeGreaterThan(60);
        expect(text.sections.length).toBeGreaterThanOrEqual(6);
        expect(text.updated).toBe(LEGAL_UPDATED);
        for (const section of text.sections) {
          expect(section.heading.length).toBeGreaterThan(3);
          expect(section.body.length).toBeGreaterThan(0);
          for (const paragraph of section.body) expect(paragraph.length).toBeGreaterThan(30);
        }
      }
    }
  });

  test("bandlar soni va tarti tillar bo'yicha bir xil — bir tilda band unutilmaydi", () => {
    for (const kind of LEGAL_KINDS) {
      const counts = LANGS.map((lang) => doc(kind, lang).sections.length);
      expect(new Set(counts).size).toBe(1);
    }
  });

  test("qoraqalpoqsha matn o'zbekcha nusxa emas", () => {
    for (const kind of LEGAL_KINDS) {
      for (const lang of ["kaa", "ru", "en"]) {
        expect(doc(kind, lang).title).not.toBe(doc(kind, "uz").title);
        const same = doc(kind, lang).sections.filter(
          (section, index) => section.heading === doc(kind, "uz").sections[index].heading,
        );
        expect(same.length).toBe(0);
      }
    }
    expect(doc("privacy", "kaa").title).toContain("qúpiyalıǵı");
    expect(doc("terms", "kaa").title).toContain("shártleri");
  });

  test("qoraqalpoqsha lotin yozuvida — kirill yoki CJK qoldig'i yo'q", () => {
    for (const kind of LEGAL_KINDS) {
      const text = JSON.stringify(doc(kind, "kaa"));
      expect(text).toMatch(/[ǵńáúóı]/);
      expect(text).not.toMatch(/[\u0400-\u04FF]/);
      expect(text).not.toMatch(/[\u3040-\u9fff]/);
    }
  });

  test("kalit til bo'yicha tanlanadi va noma'lum tilda o'zbekcha qoladi", () => {
    expect(doc("privacy", "ru").title).toContain("конфиденциальности");
    expect(doc("cookies", "en").title).toContain("Cookie policy");
    expect(doc("cookies", "de")).toBe(doc("cookies", "uz"));
  });

  test("manzillar ochiq va bir xil nomlar bilan turadi", () => {
    expect(LEGAL_PATHS).toEqual({ privacy: "/privacy", terms: "/terms", cookies: "/cookies" });
    expect(LEGAL_LABELS.privacy).toBe("Maxfiylik siyosati");
    expect(LEGAL_LABELS.terms).toBe("Foydalanish shartlari");
    expect(LEGAL_LABELS.cookies).toBe("Cookie siyosati");
  });
});

describe("huquqiy sahifalar — yangi matnlar 3 luğatda ham bor", () => {
  const NEW_KEYS = [
    LEGAL_LABELS.privacy,
    LEGAL_LABELS.terms,
    LEGAL_LABELS.cookies,
    "Amaldagi sana",
    "Huquqiy ma'lumot",
    "Huquqiy sahifalar",
    "Boshqa huquqiy sahifalar",
    "Savollar bo‘yicha:",
    "Ro‘yxatdan o‘tish orqali quyidagi hujjatlar shartlarini qabul qilasiz:",
    "Shu bilan siz KetaOne’ga shaxsiy ma’lumotlaringizni ushbu siyosatlarga muvofiq qayta ishlashga ruxsat berasiz.",
    "Yozilish orqali ko‘rsatilgan ma’lumotlaringizni ushbu biznesga qabulga yozilish uchun berishga rozilik berasiz.",
  ];

  test("qo'shilgan har bir kalit en/ru/kaa'da tarjima bilan turadi", () => {
    const missing = NEW_KEYS.filter(
      (key) => en[key] === undefined || ru[key] === undefined || kaa[key] === undefined,
    );
    expect(missing).toEqual([]);
    for (const key of NEW_KEYS) expect([en[key], ru[key], kaa[key]].every(Boolean)).toBe(true);
  });

  test("legal-page komponentidagi t(\"…\") kalitlarining o'zi ham luğatlarda", () => {
    const source = readFileSync(LEGAL_PAGE, "utf8");
    const keys = [...source.matchAll(/t\(\s*"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]);
    expect(keys.length).toBeGreaterThan(3);
    const missing = keys.filter(
      (key) => en[key] === undefined || ru[key] === undefined || kaa[key] === undefined,
    );
    expect(missing).toEqual([]);
  });
});

describe("sahifalar, footer va sitemap bog'lanishi", () => {
  test("uchta route ham yaratilgan va routeTree'ga kirgan", () => {
    const tree = readFileSync("src/routeTree.gen.ts", "utf8");
    for (const path of ["/privacy", "/terms", "/cookies"]) {
      expect(tree).toContain(path);
    }
    for (const file of LEGAL_ROUTES) {
      expect(readFileSync(file, "utf8")).toContain("seoTags");
    }
  });

  test("landing footer'da huquqiy havolalar ro'yxatdan o'tgan sahifalarga boradi", () => {
    const landing = readFileSync("src/routes/index.tsx", "utf8");
    expect(landing).toContain("LEGAL_KINDS.map");
    expect(landing).toContain("href={LEGAL_PATHS[kind]}");
  });

  test("ro'yxatdan o'tish va bron shaklarida rozilik qatori bor", () => {
    const auth = readFileSync("src/routes/auth.tsx", "utf8");
    const booking = readFileSync("src/routes/b.$slug.tsx", "utf8");
    expect(auth).toContain("Ro‘yxatdan o‘tish orqali quyidagi hujjatlar shartlarini qabul qilasiz:");
    expect(booking).toContain(
      "Yozilish orqali ko‘rsatilgan ma’lumotlaringizni ushbu biznesga qabulga yozilish uchun berishga rozilik berasiz.",
    );
    expect(booking).toContain("href={LEGAL_PATHS.privacy}");
  });

  test("sitemap huquqiy sahifalarni ham oladi", () => {
    const sitemap = readFileSync("src/routes/sitemap[.]xml.ts", "utf8");
    expect(sitemap).toContain("LEGAL_KINDS.map");
    expect(sitemap).toContain("LEGAL_UPDATED");
  });
});

describe("huquqiy sahifalarning SSR tili", () => {
  const req = (path: string, cookie?: string) =>
    new Request(`https://keta.one${path}`, cookie ? { headers: { cookie } } : undefined);

  test("Googlebot uchun qoraqalpoqcha quriladi (landing va bron bilan bir xil)", () => {
    for (const kind of LEGAL_KINDS) expect(requestLang(req(LEGAL_PATHS[kind]))).toBe("kaa");
    expect(requestLang(req("/"))).toBe("kaa");
    expect(requestLang(req("/b/nur-salon"))).toBe("kaa");
  });

  test("kabinet va API avvalgidek o'zbekcha qoladi", () => {
    expect(requestLang(req("/dashboard"))).toBe("uz");
    expect(requestLang(req("/auth?mode=register"))).toBe("uz");
    expect(requestLang(req("/api/public/telegram/webhook"))).toBe("uz");
  });

  test("foydalanuvchining tanlagan tili defaultdan ustun", () => {
    expect(requestLang(req("/privacy", "ketaone-lang=ru"))).toBe("ru");
    expect(requestLang(req("/terms", "ketaone-lang=uz"))).toBe("uz");
  });
});
