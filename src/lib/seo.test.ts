// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test } from "bun:test";

import { absoluteUrl, landingJsonLd, OG_IMAGE_URL, seoTags, SITE_ORIGIN } from "./seo";

test("kanonik manzil doim www.keta.one'da qoladi", () => {
  expect(SITE_ORIGIN).toBe("https://www.keta.one");
  expect(absoluteUrl("/")).toBe("https://www.keta.one/");
  expect(absoluteUrl("b/nur-salon")).toBe("https://www.keta.one/b/nur-salon");
  expect(absoluteUrl("/auth?mode=login")).toBe("https://www.keta.one/auth?mode=login");
});

test("canonical bilan og:url bir xil manzilni ko'rsatadi", () => {
  const tags = seoTags({ title: "T", description: "D", path: "/b/nur-salon" });
  const canonical = tags.links.find((link) => link.rel === "canonical")?.href;
  const ogUrl = tags.meta.find((meta) => meta.property === "og:url")?.content;
  expect(canonical).toBe("https://www.keta.one/b/nur-salon");
  expect(ogUrl).toBe(canonical);
});

test("har bir sahifada ijtimoiy kartochka rasmiga to'liq manzil turadi", () => {
  const tags = seoTags({ title: "T", description: "D", path: "/" });
  for (const key of ["og:image", "twitter:image"]) {
    const value = tags.meta.find((meta) => meta.property === key || meta.name === key)?.content;
    expect(value).toBe("https://www.keta.one/og.png");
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
