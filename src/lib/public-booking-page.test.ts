// @ts-nocheck
import { existsSync, readFileSync } from "node:fs";

import { Glob } from "bun";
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

describe("Yangi yil teri — butun platforma", () => {
  // Fayllar CRLF bilan yozilgan, yo'llar esa Windows'da teskari slash bilan
  // qaytadi — ikkalasi ham matn emas, muhit belgisi, shuning uchun tekshiruvdan
  // oldin bir xil ko'rinishga keltiriladi.
  const flat = (text: string) => text.replace(/\r\n/g, "\n");
  const route = flat(source(ROUTE));
  const snow = flat(source("src/components/app/Snowfall.tsx"));
  const skin = flat(source("src/components/app/SeasonalSkin.tsx"));
  const root = flat(source("src/routes/__root.tsx"));
  const css = flat(source("src/styles.css"));

  test("teri bir marta, ildiz montajda yoqiladi — sahifalar emas", () => {
    // `ny-page` klassi faqat ikki joyda: uni qo'yadigan komponent va uni
    // bo'yaydigan CSS. Bironta sahifa o'zi klass qo'shsa, qor ikki qatlam
    // bo'lib yog'iladi va tokenlar zid chiqadi.
    const themed = [...new Glob("src/**/*.{tsx,css}").scanSync(".")]
      .map((file) => file.replace(/\\/g, "/"))
      .filter((file) => source(file).includes("ny-page"));
    expect(themed.sort()).toEqual(["src/components/app/SeasonalSkin.tsx", "src/styles.css"]);
    // Ildiz `__root.tsx` — 47 sahifaning hammasi shu kovakdan o'tadi.
    expect(root).toContain("<SeasonalSkin />");
    expect(skin).toContain('document.documentElement.classList.toggle("ny-page", active)');
  });

  test("teri sanadan chiqadi va `?theme=` endi istalgan sahifada ishlaydi", () => {
    expect(skin).toContain("seasonTheme(new Date(), override)");
    // Parametr endi bitta routning `validateSearch`'ida emas, butun URL'dan
    // o'qiladi — demo havolasini `/dashboard`ga ham yopishtirsa bo'ladi.
    expect(skin).toContain("state.location.searchStr");
    expect(skin).toContain('get("theme")');
    // Bron sahifasidagi ro'yxatdan o'tgan parametr saqlanadi: aks holda
    // sahifa ichida yurib ketganda `?theme=newyear` tushib qoladi.
    expect(route).toContain("validateSearch:");
    expect(route).toContain('typeof search["theme"] === "string"');
  });

  test("qor brauzerda yoqiladi — server HTML'i bilan bir xil boyaladi", () => {
    // `useState(false)` + effekt: klass hydratsiyadan keyin qo'shiladi, shuning
    // uchun server va brauzer javobi zid chiqmaydi.
    expect(skin).toContain("const [active, setActive] = useState(false)");
    expect(skin).toContain("useEffect(() => {");
    expect(skin).not.toContain("useState(seasonTheme(");
    // Qor bitta manbada — sahifalar uni qayta montaj qilmaydi.
    expect(skin).toContain("<Snowfall />");
    expect(route).not.toContain("<Snowfall");
  });

  test("harakat CSS'da, tasodifiy son yo'q va bezak mijozga xalaqit bermaydi", () => {
    // Izohda bu so'zlarning o'zi yozilgan — tekshiruv kod qismiga qaratiladi.
    const code = snow.slice(snow.indexOf("const FLAKES"));
    expect(code).not.toContain("Math.random");
    expect(code).not.toContain("requestAnimationFrame");
    expect(snow).toContain('aria-hidden="true"');
    expect(css).toContain("@keyframes ny-fall");
    expect(css).toContain("animation-name: ny-fall");
    // Harakatni so'ramagan moslamada (Windows'da animatsiyalar o'chirilgan
    // bo'lsa Chrome shu so'rovni beradi) qor yo'qolmaydi — sekinlaydi,
    // tebranish va yaltirash o'chadi.
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  /* Windows"));
    expect(reduced).toContain("animation-duration: 26s !important;");
    expect(reduced).toContain(".ny-flake > svg {\n    animation: none;");
    expect(css).not.toContain(".ny-snow {\n    display: none;");
    // Telefonda parchalar soni kamayadi — eski ekran 24 animatsiyani sekinlaydi.
    expect(css).toContain("@media (max-width: 640px)");
    expect(css).toContain(".ny-flake-alt {\n    display: none;");
  });

  test("to'rt burchak bezagi panellar ostida va bosilishga yo'l qo'ymaydi", () => {
    for (const corner of ["ny-orn-tl", "ny-orn-tr", "ny-orn-bl", "ny-orn-br"]) {
      expect(snow).toContain(corner);
      expect(css).toContain(`.${corner} {`);
    }
    // Fayllar repositoriyada bo'lishi shart: yo'q rasm sahifada oq joy bo'ladi.
    for (const file of ["ny-tl", "ny-tr", "ny-bl", "ny-br"]) {
      expect(existsSync(`public/ny/${file}.webp`)).toBe(true);
      expect(snow).toContain(`"/ny/${file}.webp"`);
    }
    // Bezak mijozga xalaqit bermaydi va matnni bosib qolmaydi.
    expect(css).toContain(".ny-orn {\n  position: fixed;\n  z-index: 1;");
    expect(css).toContain("pointer-events: none;\n  user-select: none;");
    // Burchaklar faqat bron sahifasida: dashboardning chap yuqori burchagida
    // logotip va menyu turadi, ularni shox bosib qolardi.
    expect(css).toContain(".ny-booking .clay-panel {\n  /* Burchak rasmlari");
    expect(css).toContain("  position: relative;\n  z-index: 2;");
    // Ustun ham bezakdan yuqorida: telefonda shoxlar sarlavhani bosmasin.
    expect(route).toContain('${ny ? " relative z-[2]" : ""}');
    expect(route).toContain("{ny ? <NyCorners /> : null}");
    expect(route).toContain('className={ny ? "ny-booking" : "contents"}');
  });

  test("butun interfeys bir xil sovuq bo'yaladi, kontrast esa o'zgarmaydi", () => {
    // Tokenlar `<html>`da qayta yoziladi — komponentlarda bitta ham rang
    // o'zgarmagan, shuning uchun 47 sahifa bir lahzada bo'yaladi.
    expect(css).toContain("html.ny-page:not(.dark) {");
    for (const token of ["--background", "--card", "--border", "--sidebar", "--sidebar-accent", "--input"]) {
      expect(css).toContain(`  ${token}: oklch(`);
    }
    // Yorqinlik (L) avvalgi kabi: o'qish qiyinlashmasligi kerak.
    expect(css).toContain("  --background: oklch(0.975 0.02 250);");
    expect(css).toContain("  --foreground: oklch(0.17 0.006 255);");
    // `.dark` bilan raqobat: mavsum qorong'i temani buzmaydi.
    expect(css).toContain("html.ny-page:not(.dark) body");
    // Sahifa kovaklari shaffoflashadi — aks holda gradient ostida qolardi.
    expect(css).toContain("html.ny-page:not(.dark) .min-h-screen.bg-background {");
    expect(css).toContain("  background-color: transparent;");
  });

  test("bezak bron oqimini tegilmay qoldiradi", () => {
    for (const keep of [
      "getPublicSlots",
      "createPublicBooking",
      "avansFor(activeService",
      'queryKey: ["public-slots"',
      "if (!slot) {",
    ]) {
      expect(route).toContain(keep);
    }
    expect(route.match(/<div className="min-w-0">/g)?.length).toBe(3);
  });
});
