// @ts-nocheck
import { existsSync, readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import { INDUSTRIES } from "@/lib/presets";
import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";

const LANDING = "src/routes/index.tsx";
const DASHBOARD_PREVIEW = "src/components/landing/dashboard-preview.tsx";
const FEEDBACK_PANEL = "src/components/landing/feedback-panel.tsx";
const FEEDBACK_FN = "src/lib/feedback.functions.ts";
const SUPER_ADMIN_FN = "src/lib/super-admin.functions.ts";
const SUPER_ADMIN_PAGE = "src/routes/_authenticated/super-admin.feedback.tsx";
const SUPER_ADMIN_NAV = "src/routes/_authenticated/super-admin.tsx";
const MIGRATION = "supabase/migrations/20261105200000_platform_feedback.sql";
const GENERATED_SCHEMA = "neon/0001_neon_schema.sql";
const ORM_SCHEMA = "src/db/schema.ts";

function source(path: string): string {
  return readFileSync(path, "utf8");
}

/** Kod ichidagi tarjima kalitlarini yig'adi (t("…") va label/title/body/... literal lari). */
function translationKeys(...paths: string[]): string[] {
  const patterns = [
    /t\(\s*"((?:[^"\\]|\\.)*)"/g,
    /\b(?:label|title|body|group|unit|placeholder|description):\s*"((?:[^"\\]|\\.)*)"/g,
    /^\s+(?:new|reviewed|resolved|suggestion|complaint):\s*"((?:[^"\\]|\\.)*)",/gm,
    /t\(\s*\n\s*"((?:[^"\\]|\\.)*)",?\n/g,
  ];
  const keys = new Set<string>();
  for (const path of paths) {
    const text = source(path);
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern))
        keys.add(match[1].replace(/\\"/g, '"').replace(/\\n/g, "\n"));
    }
  }
  return [...keys];
}

describe("landing sohalari — faqat haqiqiy presetlar", () => {
  const cards = source(LANDING).match(
    /const INDUSTRY_CARDS[^=]*=\s*\{([\s\S]*?)\n\};/,
  )?.[1];

  test("har bir INDUSTRIES kaliti landing kartochkasiga ega", () => {
    expect(cards).toBeTruthy();
    for (const industry of INDUSTRIES) {
      expect(cards).toContain(`${industry.key}: {`);
    }
  });

  test("landing kartochkalari reestrdan tashqariga chiqmaydi — soxta soha ko'rinmaydi", () => {
    const known = new Set(INDUSTRIES.map((industry) => industry.key));
    const declared = [...cards.matchAll(/^\s*([a-z_]+):\s*\{/gm)].map((match) => match[1]);
    expect(declared.length).toBe(known.size);
    for (const key of declared) expect(known.has(key)).toBe(true);
  });

  test("ro'yxat INDUSTRIES dan chiziladi, qo'l ro'yxati emas", () => {
    const landing = source(LANDING);
    expect(landing).toContain('INDUSTRIES.map(');
    expect(landing).toContain("if (!card) return null;");
    expect(landing).not.toContain("Fitnes");
  });
});

describe("taklif va e'tirozlar — Super Admin yo'li", () => {
  test("jadval uch joyda ham: migratsiya, neon ko'zgusi, ORM sxemasi", () => {
    const sql = source(MIGRATION);
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.platform_feedback");
    expect(sql).toContain("CHECK (kind IN ('suggestion', 'complaint'))");
    expect(sql).toContain("CHECK (char_length(message) BETWEEN 5 AND 4000");
    expect(sql).toContain("author_name text CHECK (author_name IS NULL");
    expect(source(GENERATED_SCHEMA)).toContain("CREATE TABLE IF NOT EXISTS public.platform_feedback");
    expect(source(ORM_SCHEMA)).toContain('pgTable("platform_feedback"');
  });

  test("jadval tenantlarga ko'rinmaydi — RLS yopiq, faqat app_service", () => {
    for (const sql of [source(MIGRATION), source(GENERATED_SCHEMA)]) {
      expect(sql).toContain("ALTER TABLE public.platform_feedback ENABLE ROW LEVEL SECURITY");
      expect(sql).toContain("REVOKE ALL ON public.platform_feedback FROM PUBLIC");
      expect(sql).toContain("GRANT ALL ON public.platform_feedback TO app_service");
    }
    expect(source(MIGRATION)).not.toMatch(/CREATE POLICY.*platform_feedback/);
    expect(source(MIGRATION)).not.toContain("TO anon");
    expect(source(MIGRATION)).not.toContain("TO authenticated");
  });

  test("ommaviy yuborish xizmat roliga ulanadi va spamdan himoyalangan", () => {
    const fn = source(FEEDBACK_FN);
    expect(fn).toContain('createServerFn({ method: "POST" })');
    expect(fn).not.toContain("requireSupabaseAuth");
    expect(fn).toContain('from("platform_feedback")');
    expect(fn).toContain("company");
    expect(fn).toContain("gte(\"created_at\"");
    expect(source(FEEDBACK_PANEL)).toContain("const send = useServerFn(submitPlatformFeedback)");
  });

  test("super admin to'plami faqat administratorga ochiq va holatni yozib boradi", () => {
    const fn = source(SUPER_ADMIN_FN);
    expect(fn).toContain("export const listPlatformFeedback");
    expect(fn).toContain("export const setPlatformFeedbackStatus");
    expect(fn).toContain('from("platform_feedback")');
    expect(fn).toContain("requireSuperAdmin");
    expect(fn).toContain('action: "feedback_status_updated"');
  });

  test("Murojaatlar sahifasi menyu va route daraxtida", () => {
    expect(source(SUPER_ADMIN_PAGE)).toContain('createFileRoute("/_authenticated/super-admin/feedback")');
    expect(source(SUPER_ADMIN_NAV)).toContain('to: "/super-admin/feedback"');
    expect(source("src/routeTree.gen.ts")).toContain("/_authenticated/super-admin/feedback");
  });
});

describe("landing animatsiyalari — qora/oq/metall va hormatli harakat", () => {
  test("klasslar CSS'da tariflangan", () => {
    const css = source("src/styles.css");
    for (const name of ["landing-rise", "landing-draw", "landing-sheen"]) {
      expect(css).toContain(`@keyframes ${name}`);
      expect(css).toContain(`@utility ${name}`);
    }
    expect(css).toContain("prefers-reduced-motion");
  });

  test("hero'dagi haqiqiy skrinshot: fayl joyida va proporsiya saqlanadi", () => {
    const preview = source(DASHBOARD_PREVIEW);
    expect(preview).toContain('src="/Dashboard.png"');
    expect(existsSync("public/Dashboard.png")).toBe(true);
    // Cho'zilishning yagona oldini olish yo'li: rasm faqat kenglik bilan o'lchanadi.
    expect(preview).toContain("width={1672}");
    expect(preview).toContain("height={941}");
    expect(preview).toContain("h-auto w-full");
    expect(preview).not.toMatch(/className="[^"]*\bh-\d+/);
    expect(preview).not.toContain("object-fill");
    // Ramka va perspektiva CSS'da tariflangan — JSX'da soya yo'q.
    const css = source("src/styles.css");
    for (const name of ["landing-frame", "landing-tilt", "landing-tilted"]) {
      expect(css).toContain(`@utility ${name}`);
    }
    expect(css).toContain("perspective: 1200px");
  });

  test("demo ekranda haqiqiy mijoz ma'lumoti yo'q va soxta maket qaytmaydi", () => {
    const preview = source(DASHBOARD_PREVIEW);
    expect(preview).not.toMatch(/nursultansayyora|@gmail|@mail\.ru|\+998/i);
    expect(preview).not.toContain("KPIS");
    expect(preview).not.toContain("DONUT_CIRCUMFERENCE");
  });

  test("skrinshotdagi hisob manzili qoplanadi — fayl emas, qatlam yashiradi", () => {
    const preview = source(DASHBOARD_PREVIEW);
    // Dashboard.png'ning o'ng ustida eganing emaili turadi; fayl o'zgarmaydi,
    // landing'da esa fon rangidagi qatlam uni berkitadi.
    expect(preview).toContain('aria-hidden');
    expect(preview).toContain("bg-[#f8f8f9]");
    expect(preview).toContain('left: "76.7%"');
    expect(preview).toContain('width: "13.4%"');
    expect(preview).toContain('height: "2.76%"');
  });
});

describe("yangi matnlar 3 lüğatda ham bor", () => {
  const keys = translationKeys(LANDING, DASHBOARD_PREVIEW, FEEDBACK_PANEL, SUPER_ADMIN_PAGE, SUPER_ADMIN_NAV);

  test("en/ru/kaa luğatlari to'liq", () => {
    const missing = keys.filter(
      (key) => en[key] === undefined || ru[key] === undefined || kaa[key] === undefined,
    );
    expect(missing).toEqual([]);
  });

  test("hero'dagi belgi qatorlari ham uch luğatda — fallback o'zbekcha qolmaydi", () => {
    // Bu uchtaligi index.tsx'da massiv literalida turadi, t("…") emas, shuning
    // uchun yuqoridagi avtomatik kalit yig'uvchi ularni ko'rmaydi.
    for (const key of ["Tez va oson ishga tushadi", "Karta talab qilinmaydi", "Har qanday qurilmada ishlaydi"]) {
      expect([en[key], ru[key], kaa[key]].every(Boolean)).toBe(true);
    }
  });

  test("kaa lug'ati o'zbekcha nusxa emas", () => {
    expect(kaa["Taklif va e'tirozlar"]).toBe("Usınıs hám shaǵımlar");
    expect(kaa["Anonim"]).not.toBe("Usınıs");
    expect(kaa["Demo ko'rish"]).toBe("Demo kóriw");
  });

  test("landing kaa matnlari lotin yozuvida, kirill yoki o'zbekcha qoldiq emas", () => {
    const landingKeys = [
      "Kabinaga kirish",
      "Qabul va bron",
      "Mijozlar (CRM)",
      "Xodimlar",
      "Ombor",
      "Moliya va buxgalteriya",
      "Nazorat va tartib",
      "Savdoni oshiradi",
      "Sohangiz yo'qmi?",
      "Tez va oson ishga tushadi",
      "Har qanday qurilmada ishlaydi",
    ];
    for (const key of landingKeys) {
      expect(kaa[key]).toMatch(/^[^А-Яа-яЁё]+$/);
    }
    expect(kaa["Qabul va bron"]).toBe("Qabıllaw hám bron");
    expect(kaa["Xodimlar"]).toBe("Xızmetkerler");
    expect(kaa["Nazorat va tartib"]).toBe("Qadaǵalaw hám tártip");
    expect(kaa["Har qanday qurilmada ishlaydi"]).toBe("Hár qanday qurılmada isleydi");
    // Ega tuzatgani: «shashtarashxana» emas, «shashtarezxana».
    expect(kaa["Go'zallik salonlari va sartaroshxonalar"]).toBe("Gózzallıq salonları hám shashtarezxanalar");
    expect(JSON.stringify(kaa)).not.toContain("shashtarashxana");
    // Ega tuzatgani: «alıwshılar» emas, «klientler».
    expect(JSON.stringify(kaa)).not.toMatch(/alıwsh|Alıwsh/i);
    expect(kaa["Mijozlar, savdo, qabul, ombor, xodimlar, moliya va hisobotlar — barchasi KetaOne'da. Har qanday xizmat ko'rsatish biznesi uchun zamonaviy CRM."]).toContain(
      "Klientler, sawda",
    );
  });
});
