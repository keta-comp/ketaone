// @ts-nocheck
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

const ROUTE = "src/routes/b.$slug.tsx";
const LINK_CARD = "src/components/app/booking-link-card.tsx";

function source(path: string): string {
  return readFileSync(path, "utf8");
}

describe("ommaviy qabul sahifasi (mobil screenshot audit)", () => {
  test("telefon raqami to'liq ko'rinishda teriladi", () => {
    const route = source(ROUTE);
    expect(route).toContain("tel:${canonicalPhone(phone)");
    expect(route).not.toContain("tel:${phone.replace(");
    expect(route.match(/href=\{dialHref\}/g)?.length).toBe(2);
  });

  test("uzun xizmat nomi panelni ekrandan chiqarib yubormaydi", () => {
    const route = source(ROUTE);
    // Xizmat / Xodim / Sana kataklari — uchala ham `min-w-0` bilan.
    expect(route.match(/<div className="min-w-0">/g)?.length).toBe(3);
  });

  test("mijoz akkauntsiz tilni o'zi almashtiradi", () => {
    const route = source(ROUTE);
    expect(route).toContain("<LanguageSwitcher");
  });

  test("sarlavha biznes nomini server tomonda oladi va sahifa indexlanadi", () => {
    const route = source(ROUTE);
    expect(route).toContain("getPublicBookingMeta");
    expect(route).toContain('t("{business} — onlayn qabul"');
    // Har sahifa o'z biznes nomi bilan noqischa — Google ularni qidiruvga chiqarishi
    // uchun `robots` meta tirik havolada qaytmasligi kerak.
    expect(route.match(/robots:/g)?.length).toBe(1);
    // O'lgan yoki yopilgan havola esa qidiruvga chiqmaydi: `noindex` faqat shu
    // holat uchun yoziladi, yozuv shartligi tekshiruvda qoladi.
    expect(route).toContain('...(unavailable ? { robots: "noindex" } : {})');
  });

  test("mavjud bo'lmagan havola «Yuklanmoqda…»da qolmaydi", () => {
    const route = source(ROUTE);
    const fns = source("src/lib/public-booking.functions.ts");
    // Holat server tomonidan keladi: HTML bo'yalganda ham javob aniq, Googlebot
    // va JS'siz mijoz faqat spinner ko'rmaydi.
    expect(fns).toContain("class BookingUnavailable extends Error");
    expect(fns).toContain("if (error instanceof BookingUnavailable) return { name: \"\", available: false }");
    expect(route).toContain("unavailable: meta.available === false");
    // Panel spinner'dan oldin tekshiriladi — aks holda bir lahzaga «Yuklanmoqda…» chiqadi.
    expect(route.indexOf("if (loaderData?.unavailable)")).toBeLessThan(
      route.indexOf("if (page.isPending)"),
    );
    // Keraksiz so'rov ketma-ket 3 marta qaytalanib, mijozni javobsiz qoldirmasin.
    expect(route).toContain("enabled: !loaderData?.unavailable");
    // Serverdagi o'zbekcha matn mijoz tiliga tarjima qilinmay qolmasligi uchun
    // xato qatori bekor qilindi — ikkala holat ham bitta tarjima panelga boradi.
    expect(route).not.toContain("friendlyError(page.error");
  });

  test("«Havola yopiq» paneli uch tilda ham tarjima bilan chiqadi", () => {
    for (const path of [
      "src/lib/i18n/kaa.ts",
      "src/lib/i18n/ru.ts",
      "src/lib/i18n/en.ts",
    ]) {
      const dict = source(path);
      for (const key of [
        "Sahifa topilmadi",
        "Bu havola yoki onlayn qabul yopiq bo'lishi mumkin.",
        "Bosh sahifaga",
      ]) {
        expect(dict).toContain(`"${key}"`);
      }
    }
  });

  test("ish vaqti slot oynasidan, ogohlantirish esa faol xodimlar sonidan", () => {
    const route = source(ROUTE);
    expect(route).toContain("slots.data?.workWindow || workWindow");
    // Birinchi bo'yalishda xom sozlama matni ko'rsatilmaydi: «00:00-00:00»
    // kabi yozuv bir soniyaga chetlanib, keyin to'g'ri raqamga qaytardi.
    expect(route).not.toContain("normalizeWorkingHours");
    expect(source(LINK_CARD)).toContain("link.data.activeStaff === 0");
  });

  test("sahifa ish vaqti slotlar bilan bir xil qoidadan chiqadi", () => {
    const fns = source("src/lib/public-booking.functions.ts");
    // Ikkalasi ham staffDayWindows'ga borib taqaladi: sahifa ochilgandagi raqam
    // bilan slotlar hisoblangan oyna zid qolmaydi.
    expect(fns).toContain("bookingDayWindows(supabaseAdmin, business.id, businessTodayIso())");
    expect(fns).toContain("staffDayWindows(");
    expect(source("src/lib/work-hours.server.ts")).toContain("staffDayWindows(");
  });

  test("sozlamadagi ish vaqti slot manbasiga ulangan", () => {
    const shared = source("src/lib/work-hours.server.ts");
    // Ish vaqti `business_settings`da — `businesses`da emas (nodto'g'ri jadval jimina
    // `null` qaytaradi va sozlama yana o'zgarmay qoladi).
    expect(shared).toContain('from("business_settings")');
    expect(shared).toContain("working_hours");
    expect(shared).toContain("parseWorkingHours");
    // Hech kimsining tuzatmagan standart yozuv preset soatlarini bosmasin.
    expect(shared).toContain("SHIPPED_WORKING_HOURS");
    // Dashboard'dagi bo'sh vaqt tanlagichi va ommaviy bron — bitta manba.
    for (const path of ["src/lib/public-booking.functions.ts", "src/lib/appointments.functions.ts"]) {
      expect(source(path)).toContain("businessWorkWindows(");
      expect(source(path)).not.toContain("defaults.workStart");
    }
  });
});
