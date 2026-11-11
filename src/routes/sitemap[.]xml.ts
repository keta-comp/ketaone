import { createFileRoute } from "@tanstack/react-router";

import { supabaseAdmin } from "@/lib/platform.server";
import { LEGAL_KINDS, LEGAL_PATHS, LEGAL_UPDATED } from "@/lib/legal";
import { sitemapXml, type SitemapEntry } from "@/lib/sitemap";

/**
 * Sitemap endi bazadagi haqiqiy ochiq sahifalardan yig'iladi: avval statik
 * `public/sitemap.xml` ichida faqat bosh sahifa va qotib qolgan `lastmod` turardi.
 * Huquqiy sahifalar bazaga bog‘liq emas — ular doim ro'yxatda turadi.
 */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [
          { path: "/", lastmod: new Date().toISOString() },
          { path: "/pricing", lastmod: new Date().toISOString() },
          ...LEGAL_KINDS.map((kind) => ({ path: LEGAL_PATHS[kind], lastmod: LEGAL_UPDATED })),
        ];
        try {
          const { data } = await supabaseAdmin
            .from("businesses")
            .select("booking_slug, updated_at")
            .eq("booking_enabled", true)
            .eq("status", "active")
            .not("booking_slug", "is", null)
            .order("updated_at", { ascending: false })
            .limit(4000);
          for (const row of data ?? []) {
            const slug = typeof row.booking_slug === "string" ? row.booking_slug : "";
            if (slug) entries.push({ path: `/b/${slug}`, lastmod: String(row.updated_at ?? "") });
          }
        } catch (error) {
          // Monitoring xatosi sitemap'ni o'ldirmasin: bosh sahifa baribir qoladi.
          console.error("[sitemap] bizneslar o'qilmadi", error);
        }
        return new Response(sitemapXml(entries), {
          headers: {
            "content-type": "application/xml; charset=utf-8",
            "cache-control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
