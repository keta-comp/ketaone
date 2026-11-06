// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test } from "bun:test";

import {
  absoluteUrl,
  BRAND_DESCRIPTION,
  BRAND_TITLE,
  landingJsonLd,
  ogLocale,
  OG_IMAGE_URL,
  seoTags,
  SITE_ORIGIN,
} from "./seo";

test("kanonik manzil doim keta.one'da qoladi", () => {
  expect(SITE_ORIGIN).toBe("https://keta.one");
  expect(absoluteUrl("/")).toBe("https://keta.one/");
  expect(absoluteUrl("b/nur-salon")).toBe("https://keta.one/b/nur-salon");
  expect(absoluteUrl("/auth?mode=login")).toBe("https://keta.one/auth?mode=login");
});

test("robots.txt apex'da, sitemap dinamik — Google Redirect error shu yerlardan keladi", async () => {
  const { readFileSync } = await import("node:fs");
  const { sitemapXml } = await import("./sitemap");
  const robots = readFileSync(new URL("../../public/robots.txt", import.meta.url), "utf8");
  const xml = sitemapXml([{ path: "/", lastmod: "2026-11-06T10:00:00Z" }, { path: "b/nur-salon" }]);
  expect(robots).toContain("Sitemap: https://keta.one/sitemap.xml");
  expect(xml).toContain("<loc>https://keta.one/</loc>");
  expect(xml).toContain("<loc>https://keta.one/b/nur-salon</loc>");
  expect(`${robots}${xml}`).not.toContain("www.keta.one");
  // Statik fayl qayta paydo bo'lsa Nitro `filesystem` route'i funksiyani yengib,
  // sitemap yana qotib qolgan bir sahifaga aylanadi.
  expect(() => readFileSync(new URL("../../public/sitemap.xml", import.meta.url), "utf8")).toThrow();
});

test("canonical bilan og:url bir xil manzilni ko'rsatadi", () => {
  const tags = seoTags({ title: "T", description: "D", path: "/b/nur-salon" });
  const canonical = tags.links.find((link) => link.rel === "canonical")?.href;
  const ogUrl = tags.meta.find((meta) => meta.property === "og:url")?.content;
  expect(canonical).toBe("https://keta.one/b/nur-salon");
  expect(ogUrl).toBe(canonical);
});

test("har bir sahifada ijtimoiy kartochka rasmiga to'liq manzil turadi", () => {
  const tags = seoTags({ title: "T", description: "D", path: "/" });
  for (const key of ["og:image", "twitter:image"]) {
    const value = tags.meta.find((meta) => meta.property === key || meta.name === key)?.content;
    expect(value).toBe("https://keta.one/og.png");
  }
});

test("robots faqat so'ralganda qo'shiladi", () => {
  expect(seoTags({ title: "T", description: "D", path: "/" }).meta.some((m) => m.name === "robots")).toBe(
    false,
  );
  const cabin = seoTags({ title: "T", description: "D", path: "/auth?mode=login", robots: "noindex,follow" });
  expect(cabin.meta.find((m) => m.name === "robots")?.content).toBe("noindex,follow");
});

test("strukturali ma'lumot yoriladigan JSON bo'lib qoladi", () => {
  const parsed = JSON.parse(landingJsonLd()) as Array<Record<string, unknown>>;
  expect(Array.isArray(parsed)).toBe(true);
  expect(parsed.every((entry) => entry["@context"] === "https://schema.org")).toBe(true);
  expect(parsed.map((entry) => entry["@type"])).toEqual([
    "Organization",
    "WebSite",
    "SoftwareApplication",
  ]);
});

test("og:locale — qoraqalpoqsha Facebook ro'yxatida yo'q, uz_UZ qoladi", () => {
  expect(ogLocale("kaa")).toBe("uz_UZ");
  expect(ogLocale("uz")).toBe("uz_UZ");
  expect(ogLocale("ru")).toBe("ru_RU");
  expect(ogLocale("en")).toBe("en_US");
});

test("Google ko'radigan bosh sahifa sarlavhasi va tavsifi qoraqalpoqcha", async () => {
  const { runWithRequestLang } = await import("./request-lang.server");
  const { t } = await import("./i18n");
  const request = (path: string) => new Request(`https://keta.one${path}`);

  const landing = runWithRequestLang(request("/"), () => ({
    title: t(BRAND_TITLE),
    description: t(BRAND_DESCRIPTION),
    jsonLd: JSON.parse(landingJsonLd()) as Array<Record<string, unknown>>,
  }));

  expect(landing.title).toBe("KetaOne — Qaraqalpaqstan biznesleri ushın zamanagóy CRM");
  expect(landing.description).toContain("Qaraqalpaqstan biznesleri ushın");
  expect(landing.description).not.toContain("o‘zbek tilida");
  expect(landing.jsonLd[1]?.inLanguage).toBe("kaa");

  // Kabinet tilga moyil emas: u yerda hamon o'zbekcha.
  expect(runWithRequestLang(request("/dashboard"), () => t(BRAND_TITLE))).toBe(BRAND_TITLE);
});
