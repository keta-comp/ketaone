// @ts-nocheck
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { BRAND_NAME_MAX, cleanBrandName } from "@/lib/brand-name";
import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";

const LIB = import.meta.dir;
const SETTINGS_FNS = join(LIB, "settings.functions.ts");
const SETTINGS_PAGE = join(LIB, "..", "routes", "_authenticated", "dashboard.settings.tsx");
const PUBLIC_BOOKING = join(LIB, "public-booking.functions.ts");

function source(path: string): string {
  return readFileSync(path, "utf8");
}

describe("brend nomi tozalanadi", () => {
  test("chetdagi va ichki ortiqcha bo'shliqlar olinadi", () => {
    expect(cleanBrandName("  Keta   Beauty  ")).toBe("Keta Beauty");
    expect(cleanBrandName("Keta\n\tBeauty")).toBe("Keta Beauty");
    expect(cleanBrandName("   ")).toBe("");
    expect(cleanBrandName("")).toBe("");
  });

  test("o'zbek va qoraqalpoq harflari, raqam va belgilar saqlanadi", () => {
    expect(cleanBrandName(" “Nurli” stomatologiya — 24/7 ")).toBe("“Nurli” stomatologiya — 24/7");
    expect(cleanBrandName("Gúllistan salonı")).toBe("Gúllistan salonı");
  });

  test("chegara 80 belgi — maydon ham shu bilan cheklangan", () => {
    expect(BRAND_NAME_MAX).toBe(80);
    const page = source(SETTINGS_PAGE);
    expect(page).toContain("maxLength={BRAND_NAME_MAX}");
    expect(source(SETTINGS_FNS)).toContain("z.string().min(1).max(BRAND_NAME_MAX)");
  });
});

describe("brend nomi bron sarlavhasini boshqaradi", () => {
  test("ommaviy sahifa nomni businesses jadvalidan oladi", () => {
    expect(source(PUBLIC_BOOKING)).toContain("businessName: business.name");
  });

  test("saveBrandName ikkala nom ustunini yozadi", () => {
    const fns = source(SETTINGS_FNS);
    const start = fns.indexOf("export const saveBrandName");
    const body = fns.slice(start, fns.indexOf("const LOGO_SUFFIX"));
    expect(start).toBeGreaterThan(-1);
    expect(body).toContain('.from("businesses")');
    expect(body).toContain(".update({ name })");
    expect(body).toContain('.from("business_settings")');
    expect(body).toContain(".update({ business_name: name })");
    expect(body).toContain(".eq(\"business_id\", businessId)");
    expect(body).toContain("requireBusinessAdmin(context.supabase)");
    expect(body).toContain("invalidateSettingsCache(businessId)");
  });

  test("RLS egasi bo'lmaganda jim qolmaydi — 0 qator aniq xabarga aylanadi", () => {
    const fns = source(SETTINGS_FNS);
    const body = fns.slice(fns.indexOf("export const saveBrandName"), fns.indexOf("const LOGO_SUFFIX"));
    expect(body).toContain('.select("id")');
    expect(body).toContain("if (!renamed?.length) throw new Error(");
  });

  test("biznes bilimlaridagi nom ham sarlavhani yangilaydi", () => {
    const fns = source(SETTINGS_FNS);
    const body = fns.slice(
      fns.indexOf("export const saveBusinessSettings"),
      fns.indexOf("export const saveBranding"),
    );
    expect(body).toContain("cleanBrandName(patch.business_name)");
    expect(body).toContain('.from("businesses")');
  });

  test("getSettings haqiqiy sarlavha nomini qaytaradi", () => {
    expect(source(SETTINGS_FNS)).toContain('.from("businesses").select("name").eq("id", businessId)');
    expect(source(SETTINGS_FNS)).toContain("brandName:");
  });
});

describe("Sozlamalar sahifasi", () => {
  const page = source(SETTINGS_PAGE);

  test("«Brend va aloqa»da nom maydoni va jonli ko'rinish bor", () => {
    expect(page).toContain('id="b-brand"');
    expect(page).toContain("saveBrandName");
    expect(page).toContain("<BookingHeaderPreview");
    expect(page).toContain("initialName={settings.data.brandName || business.business_name}");
    expect(page).toContain("hours={business.working_hours}");
  });

  test("ko'rinish bron sarlavhasi bilan bir xil matnni ko'rsatadi", () => {
    expect(page).toContain('t("Onlayn qabul — vaqtingizni tanlang")');
    expect(source(join(LIB, "..", "routes", "b.$slug.tsx"))).toContain(
      't("Onlayn qabul — vaqtingizni tanlang")',
    );
  });

  test("eski forma yangi nomni qayta yozib yubormaydi", () => {
    expect(page).toContain("key={`${business.id}-${business.business_name}`}");
    expect(page).toContain("key={`${settings.data.businessId}-${business.logo_path}-${settings.data.brandName}`}");
  });

  test("yangi matnlar to'rt tilda ham bor", () => {
    const keys = [
      "Brend nomi",
      "Bu nom onlayn qabul sahifasining sarlavhasi bo‘ladi.",
      "Brend nomini yozing",
      "Mijoz shunday ko‘radi",
      "Masalan: Keta Beauty",
    ];
    for (const key of keys) {
      for (const [lang, table] of Object.entries({ en, ru, kaa })) {
        expect(typeof table[key], `${lang}: ${key}`).toBe("string");
        expect(table[key].length, `${lang}: ${key}`).toBeGreaterThan(0);
      }
    }
  });
});