import { createFileRoute } from "@tanstack/react-router";

/**
 * Telegram ruxat javobi (authData) shu yerga POST bo'ladi.
 *
 * Xavfsizlik bo'g'inlari:
 *   1. POST bizning sahifamizdan kelganmi — `Origin`/`Sec-Fetch-Site` (tashqi
 *      sayt bizning nomimizdan javob yubora olmasligi uchun);
 *   2. javob shu brauzerning KIRISH UMMIDIGAMI — `state` maydoni `/auth`dagi
 *      tugma bosilganda yozilgan HttpOnly cookie bilan solishtiriladi (imzolangan
 *      javobni oldindan o'g'irlab boshqa brauzerga yetkazish shu bilan yopiladi);
 *   3. `hash` bot tokenidan chiqarilgan maxfiy kalit bilan tekshiriladi va
 *      `auth_date` endigina 15 daqiqa ichida bo'lishi kerak;
 *   4. email bizda yo'q — shuning uchun yangi akkaunt darhol OCHILMAYDI, u email
 *      qadamiga yo'naltiriladi (tekshirilgan javob shifrlangan HttpOnly cookie'da
 *      qoladi). Tanish akkaunt esa mashina paroli bilan mavjud parol oqimi orqali
 *      kiradi.
 */
export const Route = createFileRoute("/api/auth/telegram/verify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const telegram = await import("@/lib/telegram-login.server");
        const { safeNext } = await import("@/lib/external-login.server");
        const { sessionCookieHeader } = await import("@/lib/auth.server");
        const { crossSiteFormPost, requestSecure } = await import("@/lib/form-csrf.server");

        const secure = requestSecure(request);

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

        // Kirish bir marta ishlatiladi: qaysi yo'l bilan tugamasin, ikkala
        // bir martalik cookie ham o'chiriladi.
        const spent = [telegram.clearPendingCookieHeader(secure), telegram.clearLoginStateCookieHeader(secure)];

        const backToLogin = (notice: string) =>
          redirect(`/auth?mode=login&notice=${notice}`, spent);

        const secrets = telegram.telegramLoginSecrets();
        if (!secrets) return backToLogin("telegram_failed");
        if (crossSiteFormPost(request)) {
          console.error("telegram_verify_cross_site");
          return backToLogin("telegram_failed");
        }

        const fields = await telegram.readAuthFields(request);
        if (!telegram.loginStateMatches(request, fields["state"])) {
          console.error("telegram_verify_state_mismatch");
          return backToLogin("telegram_failed");
        }

        const { identity, rejection } = telegram.verifyTelegramAuthDataDetailed(
          fields,
          secrets.botToken,
        );
        if (!identity) {
          console.error(
            "telegram_verify_rejected",
            telegram.describeRejection(fields, rejection ?? "hash_mismatch"),
          );
          return backToLogin("telegram_failed");
        }

        const result = await telegram
          .completeTelegramSignIn(secrets, identity)
          .catch(() => ({ status: "failed", notice: "failed", reason: "session" }) as const);

        if (result.status === "signed_in") {
          return redirect(safeNext(fields["next"]), [
            ...spent,
            sessionCookieHeader(result.cookie, secure),
          ]);
        }

        if (result.status === "needs_email") {
          const pending = telegram.createPending(identity, safeNext(fields["next"]));
          return redirect("/auth?mode=telegram", [
            ...spent,
            telegram.pendingCookieHeader(telegram.sealPending(secrets.linkKey, pending), secure),
          ]);
        }

        console.error("telegram_sign_in_failed", JSON.stringify({ reason: result.reason }));
        return backToLogin("telegram_failed");
      },
    },
  },
});
