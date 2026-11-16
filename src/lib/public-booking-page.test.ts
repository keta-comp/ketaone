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

describe("Yangi yil rasmlari — landing va platforma ichida", () => {
  const flat = (text: string) => text.replace(/\r\n/g, "\n");
  const art = flat(source("src/components/app/NyArt.tsx"));
  const landing = flat(source("src/routes/index.tsx"));
  const auth = flat(source("src/routes/auth.tsx"));
  const shell = flat(source("src/components/app/DashboardShell.tsx"));
  const css = flat(source("src/styles.css"));
  const feedback = flat(source("src/components/landing/feedback-panel.tsx"));

  // Reestr — qaysi rasm qayerda ishlatilishining yagona ro'yxati.
  const registry = [...art.matchAll(/: "\/ny\/([^"]+)"/g)].map((match) => match[1]);

  test("reestrda yozilgan har bir rasm fayli repositoriyada bor", () => {
    expect(registry.length).toBe(17);
    for (const file of registry) {
      expect(existsSync(`public/ny/${file}`)).toBe(true);
    }
    const onDisk = [...new Glob("public/ny/*.webp").scanSync(".")]
      .map((file) => file.replace(/\\/g, "/").split("/").pop())
      .sort();
    // Ortiqcha fayl ham bo'lmasin: yuklanmagan rasm repo va deploy hajmini
    // shunchaki og'irlatadi. Burchaklardan ikkitasi (`ny-tl`, `ny-tr`) faqat
    // bron sahifasida — ular reestrda emas, `Snowfall.tsx`da yozilgan.
    const referenced = new Set([...registry, "ny-tl.webp", "ny-tr.webp", "ny-bl.webp", "ny-br.webp"]);
    expect(onDisk.filter((file) => !referenced.has(file))).toEqual([]);
    expect(referenced.size).toBe(onDisk.length);
  });

  test("rasm faqat mavsum ochiq bo'lganda DOM'ga kiradi", () => {
    // Shartli render: qolgan o'n bir oyda brauzer bu fayllarni yuklamaydi ham,
    // sahifa HTML'ida ham ko'rinmaydi.
    for (const file of [landing, auth, shell]) {
      const total = (file.match(/<NyArt /g) ?? []).length;
      const gated = (file.match(/\{ny \? <NyArt /g) ?? []).length;
      expect(total).toBeGreaterThan(0);
      expect(gated).toBe(total);
    }
    for (const file of [landing, auth, shell]) {
      expect(file).toContain("const ny = useSeasonTheme()");
    }
    // Landing — 17 ta joy (hero, 5 bo'lim, taklif, CTA, footer).
    expect((landing.match(/<NyArt /g) ?? []).length).toBe(17);
  });

  test("bezak bosishga yo'l qo'ymaydi va matnni ajratib olina olmaydi", () => {
    expect(art).toContain('alt=""');
    expect(art).toContain('aria-hidden="true"');
    expect(art).toContain('loading="lazy"');
    expect(css).toContain(".ny-art {\n  pointer-events: none;\n  user-select: none;");
    // Katta ekranda rasm panelning qog'oz fonidan ustun turadi: `Reveal`
    // qatlami transform bilan kovak yaratadi va panel aks holda rasmning
    // boshini kesib qo'yadi. Telefonda tartib o'zgarmaydi.
    expect(css).toContain("@media (min-width: 1024px) {\n  .ny-art {\n    z-index: 1;\n  }\n}");
    // Harakatni so'ramagan moslamada rasm paydo bo'lish animatsiyasi o'chadi,
    // lekin rasmning o'zi qoladi.
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  /* Windows"));
    expect(reduced).toContain(".ny-art {\n    animation: none;");
  });

  test("har bir landing bo'limi o'z rasmini oladi", () => {
    // Rasm bo'lim kovagiga qarab turadi — shuning uchun har biri `relative`.
    expect((landing.match(/className="relative mx-auto/g) ?? []).length).toBe(7);
    for (const name of [
      "moon",
      "wide2027",
      "snowman",
      "tree",
      "giftbox",
      "reindeer",
      "wreath",
      "lantern",
      "think",
      "wreath2027",
      "glow",
      "snowsanta",
      "giftpile",
      "moon2027",
      "sleigh",
      "giftsLeft",
      "giftsRight",
    ]) {
      expect(landing).toContain(`art="${name}"`);
    }
    // Panel ichidagi rasmlar matn ostidan chiqib qolmasligi uchun qopqolga
    // `overflow-hidden`, matnga esa `z-10` berilgan.
    expect(landing).toContain("landing-sheen relative overflow-hidden");
    expect(landing).toContain('<footer id="contact" className="relative mt-10 overflow-hidden');
    expect(landing).toContain(
      'className="relative z-10 mx-auto w-full max-w-6xl px-4 pt-12 pb-24 sm:pb-28 lg:pb-32"',
    );
    // Burchakdagi sovg'a uyumlari pastki qatorni bosib qolmasin: rasm
    // kengligi bilan pastki bo'shliq bir xil nuqtada o'sadi.
    expect(landing).toContain('art="giftsLeft" className="absolute bottom-0 left-0 w-28 sm:w-36 lg:w-44"');
    expect(landing).toContain('art="giftsRight" className="absolute bottom-0 right-0 w-28 sm:w-36 lg:w-44"');
  });

  test("rasm ustiga chiqqan joyda matn ustun turadi", () => {
    // «Taklif va e'tirozlar» panelining sarlavha qatorida «Fikr bildirish»
    // tugmasi o'ngda turadi — oy+rakovor rasmi aynan shu burchakdan osiladi.
    // Qator `z-10`da: tugma hech qachon rasm ostida qolmaydi.
    expect(feedback).toContain('className="relative z-10 flex flex-wrap items-start justify-between gap-4"');
    // Bo'limlar orasidagi chap burchak rasmlari: 48px osilish o'lchangan —
    // unda rasm o'z bo'limining kartochka yozuvlariga ham, keyingi bo'lim
    // sarlavhasiga ham tegmaydi.
    expect((landing.match(/absolute -bottom-12 left-0/g) ?? []).length).toBe(5);
    // Bug'ining shoxi oxirgi kartochka yozuviga chiqib qolmasligi uchun
    // katta ekranda boshqalaridan kichik.
    expect(landing).toContain('art="reindeer" className="absolute -bottom-12 left-0 w-24 sm:w-28 lg:w-28"');
  });

  test("platforma ichida bezak hech narsani bosib qolmaydi", () => {
    // Sidebar pastidagi archa oqimda (`block`), absolute emas: menyu ro'yxati
    // va «Chiqish» tugmasi ustidan chiqib qolmaydi.
    expect(shell).toContain('<NyArt art="tree" className="mx-auto mb-3 block w-20"');
    expect(shell).not.toContain('<NyArt art="tree" className="absolute');
    // Kirish sahifasida rasm faqat katta ekranda va formalning yonidagi bo'sh
    // joyda; kichik ekranlarda umuman ko'rsatilmaydi.
    expect(auth).toContain('absolute bottom-8 left-8 hidden w-36 lg:block');
    expect(auth).toContain('absolute right-8 top-8 hidden w-32 lg:block');
    expect(auth).toContain("relative flex min-h-screen flex-col items-center justify-center overflow-hidden");
    // Burchak kompozitsiyalari bron sahifasida qoladi: dashboardda chap yuqori
    // burchakda logotip va menyu turadi.
    expect(landing).not.toContain("<NyCorners");
    expect(shell).not.toContain("<NyCorners");
    expect(auth).not.toContain("<NyCorners");
  });
});
