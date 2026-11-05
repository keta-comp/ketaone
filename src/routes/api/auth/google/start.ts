import { createFileRoute } from "@tanstack/react-router";

/**
 * Google akkaunt bilan kirishning birinchi qadami: brauzerni Google'ga
 * yo'naltirish. `next` faqat shu sayt ichidagi manzil bo'ladi, state/nonce/PKCE
 * esa shifrlangan HttpOnly cookie'da qoladi — kalitlar sozlanmagan bo'lsa nuqta
 * umumin ishlamaydi.
 */
export const Route = createFileRoute("/api/auth/google/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const google = await import("@/lib/google-oauth.server");
        const { safeNext } = await import("@/lib/external-login.server");
        const secrets = google.googleSecrets();
        if (!secrets) return new Response("Google bilan kirish sozlanmagan.", { status: 404 });

        const requestUrl = new URL(request.url);
        const callbackUrl = `${requestUrl.origin}/api/auth/google/callback`;
        const flow = google.createFlow(safeNext(requestUrl.searchParams.get("next")));

        return new Response(null, {
          status: 302,
          headers: {
            Location: google.authorizeUrl(secrets, callbackUrl, flow),
            "Set-Cookie": google.stateCookieHeader(
              google.sealFlow(secrets.linkKey, flow),
              requestUrl.protocol === "https:",
            ),
            "Cache-Control": "no-store",
          },
        });
      },
    },
  },
});
