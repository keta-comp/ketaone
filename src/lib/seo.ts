/**
 * Sayt meta-teglarining bitta manbasi. Kanonik manzil — keta.one (apex): www va
 * nexora-crm.uz 308 orqali shu domenga yo'naltirilgani uchun barcha havolalar ham
 * shu manzilga yoziladi, aks holda Google har bir domenni alohida sahifa deb hisoblaydi.
 */
import { PLAN_KEYS, PLANS, PRICE_FAMILIES, TRIAL_DAYS, priceOf } from "./billing";
import { getLang, t, type Lang } from "./i18n";
import { FAMILY_ORDER, PERIODS, PRICING_FAQ, familyFromPrice, formatPrice } from "./pricing";

export const SITE_ORIGIN = "https://keta.one";
export const SITE_NAME = "KetaOne";
export const OG_IMAGE_URL = `${SITE_ORIGIN}/og.png`;
export const OG_IMAGE_WIDTH = 1792;
export const OG_IMAGE_HEIGHT = 1024;
export const OG_IMAGE_ALT = "KetaOne — Qoraqalpog'iston bizneslari uchun CRM platformasi";

export const BRAND_TITLE = "KetaOne — Qoraqalpog‘iston bizneslari uchun zamonaviy CRM";
export const BRAND_DESCRIPTION =
  "KetaOne — mijozlar, savdo, ombor, jamoa va onlayn qabulni bitta joyda boshqaradigan CRM. Qoraqalpog‘iston bizneslari uchun o‘zbek tilida.";

/**
 * `og:locale` — Facebook/Telegram kartochkasi uchun. Qoraqalpoqsha bu ro'yxatda
 * yo'q, shuning uchun `kaa`da `uz_UZ` qoladi; HTML `lang` esa `kaa`da qoladi.
 */
export function ogLocale(lang: Lang): string {
  return lang === "ru" ? "ru_RU" : lang === "en" ? "en_US" : "uz_UZ";
}

/** Sahifa yo'lini to'liq manzilga aylantiradi: "/b/salon" -> "https://keta.one/b/salon". */
export function absoluteUrl(path: string): string {
  if (path === "" || path === "/") return `${SITE_ORIGIN}/`;
  return `${SITE_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
}

export type PageSeo = {
  title: string;
  description: string;
  /** Kanonik yo'l; so'rov parametrlari ham yoziladi (`/auth?mode=login`). */
  path: string;
  /** "noindex..." — kirish/qabulxona kabinasi kabi sahifalar uchun. */
  robots?: string;
};

/**
 * Meta va link ro'yxatlari. `title`/`description` ni sahifa o'zi beradi, chunki
 * bitta umumiy tavsif butun sayt bo'ylab takrorlansa Google ularni "duplicate"
 * deb baholaydi.
 */
export function seoTags({ title, description, path, robots }: PageSeo): {
  meta: Array<Record<string, string>>;
  links: Array<Record<string, string>>;
} {
  const url = absoluteUrl(path);
  const meta = [
    { title },
    { name: "description", content: description },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: url },
    { property: "og:image", content: OG_IMAGE_URL },
    { property: "og:image:width", content: String(OG_IMAGE_WIDTH) },
    { property: "og:image:height", content: String(OG_IMAGE_HEIGHT) },
    { property: "og:image:alt", content: OG_IMAGE_ALT },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: OG_IMAGE_URL },
  ];
  if (robots) meta.push({ name: "robots", content: robots });
  return { meta, links: [{ rel: "canonical", href: url }] };
}

/**
 * Landing sahifasi uchun strukturali ma'lumot. Sahifada ko'rinadigan mazmun bilan
 * mos keladi: Google yashil va'da qilingan ma'lumotni "fake rich result" deb oladi.
 */
export function landingJsonLd(): string {
  return JSON.stringify([
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
      logo: OG_IMAGE_URL,
      description: t(BRAND_DESCRIPTION),
      foundingDate: "2026",
      areaServed: "UZ",
      knownLanguage: ["uz", "kaa", "ru", "en"],
      contactPoint: [
        {
          "@type": "ContactPoint",
          contactType: "sales",
          telephone: "+998777630216",
          email: "keta.comp.dev@gmail.com",
          availableLanguage: ["uz", "kaa", "ru"],
        },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
      // Sahifa qaysi tilda qurilsa, shu til yoziladi — HTML `lang` bilan zid bo'lishi uchun.
      inLanguage: getLang(),
      publisher: { "@type": "Organization", name: SITE_NAME },
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      operatingSystem: "Web, Android",
      applicationCategory: "BusinessApplication",
      description: t(BRAND_DESCRIPTION),
      url: `${SITE_ORIGIN}/`,
      offers: { "@type": "Offer", price: "0", priceCurrency: "UZS", description: "Bepul boshlash" },
    },
  ]);
}

export const PRICING_TITLE = "Tariflar va narxlar — KetaOne";

/** «…dan» narxi ham reestrdan olinadi — sayt bilan meta-teg bir xil raqamni aytadi. */
export function pricingDescription(): string {
  return t(
    "Sohangizga mos CRM tarifi: oyiga {v0} so‘mdan, {n} kun bepul sinov. Yillik to‘lovda 2 oy bepul.",
    { v0: formatPrice(familyFromPrice("xizmat")), n: TRIAL_DAYS },
  );
}

/**
 * Narx sahifasining strukturali ma'lumoti. Offerlar `billing.ts` reestridan
 * quriladi va sahifada haqiqatan ko'rinadigan summalar bilan bir xil — Google
 * uchun «fake rich result» bo'lmaydi. FAQ ham sahifadagi matnning o'zi.
 */
export function pricingJsonLd(): string {
  const url = absoluteUrl("/pricing");
  const offers = FAMILY_ORDER.flatMap((family) =>
    PLAN_KEYS.flatMap((plan) =>
      PERIODS.map((period) => ({
        "@type": "Offer",
        name: `${PLANS[plan].name} — ${t(PRICE_FAMILIES[family].name)}`,
        price: String(priceOf(family, plan, period)),
        priceCurrency: "UZS",
        category: period === "month" ? t("Oylik to‘lov") : t("Yillik to‘lov"),
        availability: "https://schema.org/InStock",
        url,
      })),
    ),
  );
  const prices = offers.map((offer) => Number(offer.price));
  return JSON.stringify([
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      operatingSystem: "Web, Android",
      applicationCategory: "BusinessApplication",
      description: pricingDescription(),
      url,
      inLanguage: getLang(),
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "UZS",
        lowPrice: String(Math.min(...prices)),
        highPrice: String(Math.max(...prices)),
        offerCount: offers.length,
        offers,
      },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: getLang(),
      mainEntity: PRICING_FAQ.map((item) => ({
        "@type": "Question",
        name: t(item.q),
        acceptedAnswer: { "@type": "Answer", text: t(item.a) },
      })),
    },
  ]);
}
