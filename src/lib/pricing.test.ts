// @ts-nocheck
/**
 * Ommaviy narx sahifasi darvozalari.
 *
 * Asosiy qoida: narx hech qayerda qo'lda yozilmaydi — `billing.ts` reestri
 * yagona manba. Shuning uchun testlar sayt/kabinet raqamlari bir xil ekanini,
 * har bir soha o'z oilasiga tushishini va 4 tilda ham matn to'liq bo'lishini
 * tekshiradi.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  PLAN_KEYS,
  PLANS,
  PRICE_FAMILIES,
  TRIAL_DAYS,
  YEARLY_MONTHS,
  limitsFor,
  meterLabels,
  monthlyPrice,
  priceFamilyOf,
  priceOf,
} from "./billing";
import { INDUSTRIES, PRESETS, UNIVERSAL_PRESET_ID } from "./presets";
import {
  COMPARISON_ROWS,
  CORE_INCLUDED,
  DEFAULT_INDUSTRY_KEY,
  FAMILY_ORDER,
  FEATURE_LABELS,
  HIGHLIGHT_PLAN,
  PERIODS,
  PLAN_TAGLINE,
  PRICING_FAQ,
  PRICING_INDUSTRIES,
  familyFromPrice,
  familyLabel,
  formatPrice,
  industriesInFamily,
  pricingIndustry,
  pricingPlans,
  yearlySaving,
} from "./pricing";
import { PRICING_TITLE, pricingDescription, pricingJsonLd } from "./seo";
import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";

const LIB = (f) => readFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), "utf8");
const PAGE = (f) => readFileSync(fileURLToPath(new URL(`../routes/${f}`, import.meta.url)), "utf8");
const COMPONENT = readFileSync(
  fileURLToPath(new URL("../components/landing/pricing.tsx", import.meta.url)),
  "utf8",
);
const ROUTE = PAGE("pricing.tsx");
const LANDING = PAGE("index.tsx");
const CSS = readFileSync(fileURLToPath(new URL("../styles.css", import.meta.url)), "utf8");

const FAMILY_IDS = Object.keys(PRICE_FAMILIES);

describe("soha ro'yxati reestr bilan teng", () => {
  test("har bir INDUSTRIES kaliti narx tanloviga chiqadi va ortiqcha soha yo'q", () => {
    expect(PRICING_INDUSTRIES.map((i) => i.key).sort()).toEqual(INDUSTRIES.map((i) => i.key).sort());
  });

  test("har bir soha haqiqiy presetga bog'langan (yoki universal)", () => {
    for (const industry of PRICING_INDUSTRIES) {
      expect(PRESETS[industry.presetId]).toBeTruthy();
      expect(industry.family).toBe(priceFamilyOf(industry.presetId));
    }
    expect(pricingIndustry("boshqa").presetId).toBe(UNIVERSAL_PRESET_ID);
  });

  test("uch oila ham ko'rsatiladi va har bir soha faqat bitta oilada", () => {
    expect([...FAMILY_ORDER].sort()).toEqual([...FAMILY_IDS].sort());
    const grouped = FAMILY_ORDER.flatMap((family) => industriesInFamily(family).map((i) => i.key));
    expect(grouped.sort()).toEqual(INDUSTRIES.map((i) => i.key).sort());
    expect(new Set(grouped).size).toBe(grouped.length);
    for (const family of FAMILY_ORDER) expect(industriesInFamily(family).length).toBeGreaterThan(0);
  });

  test("noma'lum yoki bo'sh soha — standart soha, sahifa bo'sh qolmaydi", () => {
    for (const key of [undefined, null, "", "yo'q-soha", "FITNESS"]) {
      expect(pricingIndustry(key).key).toBe(DEFAULT_INDUSTRY_KEY);
    }
  });

  test("ikonkalar ro'yxati sohalar bilan teng — yangi soha ikonkasiz qolmaydi", () => {
    const block = COMPONENT.match(/const INDUSTRY_ICONS[^=]*=\s*\{([\s\S]*?)\n\};/)?.[1];
    expect(block).toBeTruthy();
    const declared = [...block.matchAll(/^\s*([a-z_]+):/gm)].map((m) => m[1]);
    expect(declared.sort()).toEqual(INDUSTRIES.map((i) => i.key).sort());
  });
});

describe("narxlar faqat reestrdan", () => {
  test("oylik narx = monthlyPrice, yillik = 10 oylik", () => {
    for (const industry of PRICING_INDUSTRIES) {
      const monthly = pricingPlans(industry.presetId, "month");
      const yearly = pricingPlans(industry.presetId, "year");
      PLAN_KEYS.forEach((key, index) => {
        const family = industry.family;
        expect(monthly[index].key).toBe(key);
        expect(monthly[index].price).toBe(monthlyPrice(family, key));
        expect(monthly[index].saving).toBe(0);
        expect(yearly[index].price).toBe(priceOf(family, key, "year"));
        expect(yearly[index].price).toBe(monthlyPrice(family, key) * YEARLY_MONTHS);
        expect(yearly[index].perMonth).toBe(Math.round(yearly[index].price / 12));
        expect(yearly[index].saving).toBe(yearlySaving(monthlyPrice(family, key)));
      });
    }
  });

  test("yillik tejamasi aynan 2 oylik summa", () => {
    expect(12 - YEARLY_MONTHS).toBe(2);
    expect(yearlySaving(59_000)).toBe(118_000);
  });

  test("limitlar va o'lchov birliklari sohaga mos, o'quv markazi istisnosi saqlanadi", () => {
    for (const industry of PRICING_INDUSTRIES) {
      const meters = meterLabels(industry.presetId);
      for (const plan of pricingPlans(industry.presetId, "month")) {
        expect(plan.limits).toEqual(limitsFor(industry.presetId, plan.key));
        expect(plan.meters).toEqual(meters);
      }
    }
    const oquv = pricingPlans("oquv", "month");
    expect(oquv[0].limits.staff).toBe(3);
    expect(oquv[1].limits.staff).toBe(10);
    expect(oquv[2].limits.staff).toBeNull();
    expect(oquv[2].limits.records).toBeNull();
  });

  test("oila ichida narx o'sadi va «…dan» narxi Start bilan bir xil", () => {
    for (const family of FAMILY_IDS) {
      const plans = pricingPlans(PRICING_INDUSTRIES.find((i) => i.family === family).presetId, "month");
      expect(plans[0].price).toBeLessThan(plans[1].price);
      expect(plans[1].price).toBeLessThan(plans[2].price);
      expect(familyFromPrice(family)).toBe(plans[0].price);
      expect(familyLabel(family)).toBe(PRICE_FAMILIES[family].name);
    }
  });

  test("komponent va sahifada qo'lda yozilgan narx yo'q", () => {
    for (const text of [COMPONENT, ROUTE, LIB("pricing.ts")]) {
      expect(text).not.toMatch(/\b(?:59|89|99|129|149|199|219|299)[ _]?000\b/);
    }
    expect(COMPONENT).toContain('from "@/lib/pricing"');
    expect(ROUTE).toContain('from "@/components/landing/pricing"');
  });

  test("formatPrice mingliklarni ajratadi", () => {
    expect(formatPrice(59_000)).toBe("59 000");
    expect(formatPrice(2_990_000)).toBe("2 990 000");
    expect(formatPrice(0)).toBe("0");
    expect(formatPrice(1_234.6)).toBe("1 235");
  });
});

describe("solishtirish jadvali tariflar bilan zid emas", () => {
  test("imkoniyat qatorlari PLANS.features bilan bir xil", () => {
    const byLabel = new Map(Object.entries(FEATURE_LABELS).map(([key, label]) => [label, key]));
    for (const row of COMPARISON_ROWS) {
      if (row.kind !== "feature") continue;
      const feature = byLabel.get(row.label);
      if (!feature) continue;
      for (const plan of PLAN_KEYS) {
        expect(row.plans[plan], `${row.label} / ${plan}`).toBe(PLANS[plan].features.includes(feature));
      }
    }
  });

  test("har bir to'lanadigan imkoniyat jadvalda qatori bor", () => {
    const labels = COMPARISON_ROWS.filter((row) => row.kind === "feature").map((row) => row.label);
    for (const label of Object.values(FEATURE_LABELS)) expect(labels).toContain(label);
  });

  test("ikkita limit qatori ham bor — xodim va yozuv", () => {
    const fields = COMPARISON_ROWS.filter((row) => row.kind === "limit").map((row) => row.field);
    expect(fields.sort()).toEqual(["records", "staff"]);
  });

  test("Start'da qo'shimcha imkoniyat yo'q, Max hammasini oladi", () => {
    expect(PLANS.start.features).toEqual([]);
    expect(PLANS.max.features.length).toBe(Object.keys(FEATURE_LABELS).length);
    expect(PLAN_KEYS).toContain(HIGHLIGHT_PLAN);
  });
});

describe("sahifa, landing va sitemap ulangan", () => {
  test("/pricing route'i bor, SEO va so'rov parametrlari bilan", () => {
    expect(ROUTE).toContain('createFileRoute("/pricing")');
    expect(ROUTE).toContain("validateSearch");
    expect(ROUTE).toContain('path: "/pricing"');
    expect(ROUTE).toContain("seoTags");
    expect(ROUTE).toContain("pricingJsonLd()");
    expect(LIB("seo.ts")).toContain("PRICING_TITLE");
    expect(PAGE("../routeTree.gen.ts")).toContain("/pricing");
  });

  test("tanlov URL'da saqlanadi — havola bilan yuborish mumkin", () => {
    expect(ROUTE).toContain("soha: industryKey");
    expect(ROUTE).toContain("davri: period");
    expect(ROUTE).toContain("replace: true");
    expect(ROUTE).toContain("initialIndustry={soha}");
    expect(ROUTE).toContain("initialPeriod={davri}");
    expect(COMPONENT).toContain("onSelectionChange?.(key, period)");
    expect(COMPONENT).toContain("onSelectionChange?.(industryKey, value)");
  });

  test("landing'da narx bo'limi, menyuda havola va hero'da narx ishorasi bor", () => {
    expect(LANDING).toContain('id="pricing"');
    expect(LANDING).toContain('{ href: "#pricing", label: "Tariflar" }');
    expect(LANDING).toContain('<PricingPlans variant="section" />');
    expect(LANDING).toContain('to="/pricing"');
    expect(LANDING).toContain("familyFromPrice");
  });

  test("sitemap'da /pricing bor", () => {
    expect(PAGE("sitemap[.]xml.ts")).toContain('path: "/pricing"');
  });

  test("ixcham ko'rinishda jadval/FAQ yo'q, to'liq sahifada bor", () => {
    expect(COMPONENT).toContain('variant === "section"');
    expect(COMPONENT).toContain("<ComparisonTable");
    expect(COMPONENT).toContain("<FaqBlock");
    expect(COMPONENT).toContain('id="solishtirish"');
    expect(COMPONENT).toContain('id="savollar"');
  });
});

describe("strukturali ma'lumot sahifadagi haqiqiy narxlar", () => {
  const parsed = JSON.parse(pricingJsonLd());
  const app = parsed.find((node) => node["@type"] === "SoftwareApplication");
  const faq = parsed.find((node) => node["@type"] === "FAQPage");

  test("offerlar soni oila × tarif × davr", () => {
    expect(app.offers["@type"]).toBe("AggregateOffer");
    expect(app.offers.offerCount).toBe(FAMILY_IDS.length * PLAN_KEYS.length * PERIODS.length);
    expect(app.offers.offers.length).toBe(app.offers.offerCount);
    expect(app.offers.priceCurrency).toBe("UZS");
  });

  test("chegara narxlari reestrdan, har bir offer haqiqiy summaga teng", () => {
    const all = FAMILY_IDS.flatMap((family) =>
      PLAN_KEYS.flatMap((plan) => PERIODS.map((period) => priceOf(family, plan, period))),
    );
    expect(Number(app.offers.lowPrice)).toBe(Math.min(...all));
    expect(Number(app.offers.highPrice)).toBe(Math.max(...all));
    for (const offer of app.offers.offers) expect(all).toContain(Number(offer.price));
    expect(app.url).toBe("https://keta.one/pricing");
  });

  test("FAQ sahifadagi savollar bilan bir xil", () => {
    expect(faq.mainEntity.length).toBe(PRICING_FAQ.length);
    expect(faq.mainEntity[0].name).toBe(PRICING_FAQ[0].q);
    expect(faq.mainEntity[0].acceptedAnswer.text).toBe(PRICING_FAQ[0].a);
  });

  test("meta tavsifidagi «…dan» narxi reestr bilan bir xil", () => {
    expect(pricingDescription()).toContain(formatPrice(familyFromPrice("xizmat")));
    expect(pricingDescription()).toContain(String(TRIAL_DAYS));
    expect(PRICING_TITLE).toContain("KetaOne");
  });
});

describe("halol va'dalar va ochiq holat", () => {
  test("ulanmagan to'lov tizimi va'da qilinmaydi", () => {
    for (const text of [COMPONENT, ROUTE, LIB("pricing.ts")]) {
      expect(text).not.toMatch(/\bPayme\b/i);
      expect(text).not.toMatch(/\bClick\b/);
    }
    expect(PRICING_FAQ.some((item) => item.a.includes("qo‘llab-quvvatlashga yozing"))).toBe(true);
  });

  test("bepul sinov kunlari reestr bilan bir xil aytiladi", () => {
    expect(COMPONENT).toContain("t(item.label, { n: TRIAL_DAYS })");
    expect(ROUTE).toContain("t(\"{n} kun\", { n: TRIAL_DAYS })");
    expect(PRICING_FAQ[1].a).toContain(`${TRIAL_DAYS} kun`);
  });

  test("«cheksiz» limit raqam bilan aralashmaydi", () => {
    const max = pricingPlans("beauty", "month").find((plan) => plan.key === "max");
    expect(max.limits.staff).toBeNull();
    expect(COMPONENT).toContain('value ?? t("cheksiz")');
  });

  test("barcha CTA ro'yxatdan o'tishga olib boradi", () => {
    expect(COMPONENT).toContain('to="/auth"');
    expect(COMPONENT).toContain('search={{ mode: "register", redirect: undefined }}');
    expect(ROUTE).toContain('search={{ mode: "login", redirect: undefined }}');
  });

  test("klaviatura va ekran o'qish uchun holat belgilari bor", () => {
    expect(COMPONENT).toContain("aria-pressed={active}");
    expect(COMPONENT).toContain("aria-pressed={period === value}");
    expect(COMPONENT).toContain("aria-expanded={expanded}");
    expect(COMPONENT).toContain('<caption className="sr-only">');
    expect(COMPONENT).toContain('scope="row"');
  });
});

describe("narx sahifasining o'z uslubi", () => {
  test("klasslar CSS'da tariflangan va harakat kamaytirishda o'chadi", () => {
    for (const name of [
      "price-scroll",
      "price-chip",
      "price-chip-active",
      "price-soft",
      "price-ink",
      "price-featured",
      "price-bar",
      "price-bar-fill",
      "price-pop",
      "price-aurora",
      "price-grain",
      "price-collapse",
      "price-collapse-open",
    ]) {
      expect(CSS, name).toContain(`@utility ${name}`);
    }
    expect(CSS).toContain("@keyframes price-pop");
    expect(CSS).toContain("@keyframes price-drift");
    const reduced = CSS.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*)\n\}/)?.[1];
    expect(reduced).toContain(".price-pop");
    expect(reduced).toContain(".price-aurora");
    expect(reduced).toContain(".price-bar-fill");
  });

  test("oilalar rangi tokenlardan keladi — JSX'da rang kodi yo'q", () => {
    for (const family of FAMILY_IDS) {
      expect(CSS).toContain(`--price-${family}: oklch(`);
      expect(COMPONENT).toContain(`${family}: "var(--price-${family})"`);
    }
    expect(CSS).toContain("--color-price-xizmat");
    expect(COMPONENT).not.toMatch(/#[0-9a-f]{6}/i);
  });

  test("gorizontal siljish o'z scrollbar'i bilan", () => {
    expect(COMPONENT).toContain("price-scroll");
    expect(CSS).toContain("::-webkit-scrollbar-thumb");
    expect(CSS).toContain("scrollbar-color");
  });

  test("tor ekranda sahifa yon tomonga surilmaydi", () => {
    // Grid item `min-width: auto` bo'lsa, ichidagi chip qatori trackni cho'zib
    // yuboradi (390px'da 774px bo'lib ketgan edi) — shuning uchun min-w-0 shart.
    expect(COMPONENT).toContain("clay-panel min-w-0 p-4");
    // 768px'da uch ustun 228px qoladi va «без ограничений» sig'maydi.
    expect(COMPONENT).toContain("grid gap-4 lg:grid-cols-3");
    expect(COMPONENT).not.toContain("grid gap-4 md:grid-cols-3");
    expect(COMPONENT).toContain("clay-inset min-w-0 p-3");
    expect(COMPONENT).toContain('value === null ? "text-sm leading-tight" : "text-2xl leading-none"');
  });
});

/** Kod ichidagi kalitlar + reestr matnlari: har biri 3 lug'atda bo'lishi shart. */
function pricingKeys() {
  const keys = new Set();
  const literalFiles = [LIB("pricing.ts"), COMPONENT, ROUTE, LANDING];
  for (const text of [...literalFiles, LIB("seo.ts")]) {
    for (const m of text.matchAll(/\bt\(\s*\n?\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(JSON.parse(`"${m[1]}"`));
  }
  for (const text of literalFiles) {
    for (const m of text.matchAll(/\b(?:label|title|body|q|a):\s*"((?:[^"\\]|\\.)*)"/g)) {
      keys.add(JSON.parse(`"${m[1]}"`));
    }
  }
  for (const industry of PRICING_INDUSTRIES) {
    keys.add(industry.label);
    const meters = meterLabels(industry.presetId);
    keys.add(meters.staff);
    keys.add(meters.records);
  }
  for (const value of Object.values(PLAN_TAGLINE)) keys.add(value);
  for (const value of CORE_INCLUDED) keys.add(value);
  for (const value of Object.values(FEATURE_LABELS)) keys.add(value);
  for (const row of COMPARISON_ROWS) if (row.kind === "feature") keys.add(row.label);
  for (const item of PRICING_FAQ) {
    keys.add(item.q);
    keys.add(item.a);
  }
  for (const family of Object.values(PRICE_FAMILIES)) keys.add(family.name);
  keys.add(PRICING_TITLE);
  return [...keys];
}

describe("narx matnlari 3 lug'atda ham to'liq", () => {
  const keys = pricingKeys();

  test("kalit to'plami bo'sh emas va en/ru/kaa da bor", () => {
    expect(keys.length).toBeGreaterThan(120);
    const missing = keys.filter(
      (key) => en[key] === undefined || ru[key] === undefined || kaa[key] === undefined,
    );
    expect(missing).toEqual([]);
  });

  test("o'zgaruvchilar tarjimada yo'qolmaydi", () => {
    for (const key of keys) {
      const vars = [...key.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
      for (const table of [en, ru, kaa]) {
        const found = [...String(table[key]).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
        expect(found, key).toEqual(vars);
      }
    }
  });

  test("qoraqalpoqcha matnlar lotin yozuvida", () => {
    for (const key of keys) expect(kaa[key], key).toMatch(/^[^А-Яа-яЁё]*$/);
  });

  test("qoraqalpoqcha o'zbekcha nusxa emas", () => {
    expect(kaa["Narxlar"]).toBe("Bahalar");
    expect(kaa["Savollar"]).toBe("Sorawlar");
    expect(kaa["Solishtirish"]).toBe("Salıstırıw");
    expect(kaa["Ko'p so'raladigan savollar"]).toBe("Kóp beriletuǵın sorawlar");
    expect(kaa["Barcha tariflarda bor"]).toBe("Barlıq tariflarda bar");
    expect(kaa["Xodim"]).toBe("Xızmetker");
    expect(kaa["Bank kartasi so'ralmaydi"]).not.toBe("Bank kartasi so'ralmaydi");
  });

  test("davr tugmalari maosh bilan adashtirilmaydi", () => {
    // «Oylik» lug'atda maosh ma'nosida — davr uchun alohida kalit ishlatiladi.
    expect(en["Oylik"]).toBe("Salary");
    expect(en["Oylik to‘lov"]).toBe("Monthly");
    expect(en["Yillik to‘lov"]).toBe("Yearly");
    expect(COMPONENT).toContain('t("Oylik to‘lov")');
    expect(COMPONENT).not.toContain('? t("Oylik")');
    // «oy» tarjimasi «/mo» — narx yonida slash ikki marta chiqmasin.
    expect(COMPONENT).toContain('t("oy uchun")');
    expect(COMPONENT).not.toContain('? t("oy")');
  });
});