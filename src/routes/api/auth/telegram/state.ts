import { createFileRoute } from "@tanstack/react-router";

/**
 * Telegram kirish niyatini ochish: `/auth` sahifasidagi tugma bosilganda shu
 * yerga so'rov ketadi, javobda tasodifiy `state` qaytamiz va uni HttpOnly
 * cookie'ga yozamiz. O'sha qiymat ruxat sahifasiga (`return_to`) va keyin
 * `/verify` POST'iga ham tushadi — ikkalasi teng bo'lmasa javob qabul
 * qilinmaydi, shuning uchun tashqaridan o'g'irlangan ruxat javobi bilan
 * mijozning brauzerini jabrlovchining hisobiga kirgiza bo'lmaydi.
 *
 * Funksiya so'rovni faqat bizning sahifamizdan boshlansa bajaradi: tashqi
 * saytdan kelgan POST kalit ololmaydi.
 */
export const Route = createFileRoute("/api/auth/telegram/state")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const telegram = await import("@/lib/telegram-login.server");
        const { crossSiteFormPost, requestSecure } = await import("@/lib/form-csrf.server");

        const refuse = (status: number) =>
          new Response(JSON.stringify({ ok: false }), {
            status,
            headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
          });

        if (crossSiteFormPost(request)) return refuse(403);
        if (!telegram.telegramLoginSecrets()) return refuse(404);

        const state = telegram.newLoginState();
        return new Response(JSON.stringify({ state }), {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
            "Set-Cookie": telegram.loginStateCookieHeader(state, requestSecure(request)),
          },
        });
      },
    },
  },
});
