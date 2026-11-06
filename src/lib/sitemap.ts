import { SITE_ORIGIN } from "./seo";

export type SitemapEntry = { path: string; lastmod?: string };

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function isoDate(value: unknown): string | undefined {
  const text = String(value ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
}

/** Postgres `timestamp(mode: 'string')` satrini sitemap uchun Y-m-d'ga keltiradi. */
export function sitemapDate(value: unknown): string | undefined {
  return isoDate(value);
}

/**
 * Google `sitemap.xml` talabi: bitta `urlset` va har `url`da to'liq `loc`.
 * `lastmod` W3C date formatida bo'lishi kerak — shu sababli soat tashlab ketiladi.
 */
export function sitemapXml(entries: SitemapEntry[]): string {
  const body = entries
    .map((entry) => {
      const path = entry.path === "" || entry.path === "/" ? "/" : entry.path.startsWith("/") ? entry.path : `/${entry.path}`;
      const lastmod = isoDate(entry.lastmod);
      return `  <url><loc>${xmlEscape(`${SITE_ORIGIN}${path}`)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
    })
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
