/**
 * Sayt meta-teglarining bitta manbasi. Kanonik manzil — keta.one (apex): www va
 * nexora-crm.uz 308 orqali shu domenga yo'naltirilgani uchun barcha havolalar ham
 * shu manzilga yoziladi, aks holda Google har bir domenni alohida sahifa deb hisoblaydi.
 */
import { getLang, t, type Lang } from "./i18n";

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
