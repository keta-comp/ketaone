import { createFileRoute } from "@tanstack/react-router";

/**
 * Google qaytaradigan manzil: code → token → ID token tekshiruvi → kabinet.
 *
 * Xavfsizlik bo'g'inlari: state/nonce/PKCE shifrlangan cookie'dan olinadi (buzilgan
 * yoki muddati o'tgan cookie kirishni bekor qiladi), ID token Google'ning JWKS
 * kalitlari bilan tekshiriladi va `email_verified` talab qilinadi. Muvaffaqiyatli
 * kirishda sessiya cookie'si parol oqimidagi bilan bir xil shaklda yoziladi.
 */
export const Route = createFileRoute("/api/auth/google/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const google = await import("@/lib/google-oauth.server");
        const url = new URL(request.url);
        const secure = url.protocol === "https:";

        const redirect = (location: string, cookies: string[]) =>
          new Response(null, {
            status: 302,
            headers: cookies.reduce(
              (headers, cookie) => {
                headers.append("Set-Cookie", cookie);
                return headers;
              },
              new Headers({ Location: location, "Cache-Control": "no-store" }),
            ),
          });
        const backToLogin = (notice?: string) =>
          redirect(notice ? `/auth?mode=login&notice=${notice}` : "/auth?mode=login", [
            google.clearStateCookieHeader(secure),
          ]);

        const secrets = google.googleSecrets();
        if (!secrets) return backToLogin();

        const flow = google.openFlow(secrets.linkKey, google.readStateCookie(request));
        const state = url.searchParams.get("state") ?? "";
        const code = url.searchParams.get("code") ?? "";
        // Mijoz Google'ning rozilik oynasini bekor qilsa — oddiy qaytish.
        if (url.searchParams.get("error") || !code) return backToLogin();
        if (!flow || !state || flow.state !== state) return backToLogin("state");

        let result: Awaited<ReturnType<typeof google.runGoogleCallback>>;
        try {
          result = await google.runGoogleCallback({
            secrets,
            redirectUri: `${url.origin}/api/auth/google/callback`,
            code,
            flow,
          });
        } catch {
          return backToLogin("failed");
        }

        if (!result.ok) return backToLogin(result.notice);

        const { sessionCookieHeader } = await import("@/lib/auth.server");
        const { safeNext } = await import("@/lib/external-login.server");
        return redirect(safeNext(flow.next), [
          google.clearStateCookieHeader(secure),
          sessionCookieHeader(result.cookie, secure),
        ]);
      },
    },
  },
});
