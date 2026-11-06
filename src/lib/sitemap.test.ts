// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { sitemapDate, sitemapXml } from "@/lib/sitemap";

describe("sitemap.xml Google talablariga mos yig'iladi", () => {
  test("har bir yo'l apex to'liq manzilga aylanadi", () => {
    const xml = sitemapXml([{ path: "/" }, { path: "b/nur-salon" }, { path: "" }]);
    expect(xml).toContain("<loc>https://keta.one/</loc>");
    expect(xml).toContain("<loc>https://keta.one/b/nur-salon</loc>");
    expect(xml).not.toContain("www.keta.one");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  });

  test("lastmod W3C kuniga qisqartiriladi, yaroqsiz sana tashlab ketiladi", () => {
    expect(sitemapDate("2026-11-06T10:20:30+05:00")).toBe("2026-11-06");
    expect(sitemapDate("2026-11-06 10:20:30+00")).toBe("2026-11-06");
    expect(sitemapDate(null)).toBeUndefined();
    expect(sitemapDate("")).toBeUndefined();

    const xml = sitemapXml([
      { path: "/b/a", lastmod: "2026-11-06 10:20:30+00" },
      { path: "/b/b", lastmod: "noma'lum" },
    ]);
    expect(xml).toContain("<lastmod>2026-11-06</lastmod>");
    expect(xml.match(/<lastmod>/g)).toHaveLength(1);
  });

  test("slug'dagi maxsus belgilar XML'da qochiriladi", () => {
    const xml = sitemapXml([{ path: "/b/a&b<c>" }]);
    expect(xml).toContain("<loc>https://keta.one/b/a&amp;b&lt;c&gt;</loc>");
    expect(xml).not.toContain("a&b<c>");
  });

  test("bo'zh ro'yxam ham yaxshi shakllangan hujjat", () => {
    const xml = sitemapXml([]);
    expect(xml).toContain("<urlset");
    expect(xml.trimEnd().endsWith("</urlset>")).toBe(true);
  });
});
