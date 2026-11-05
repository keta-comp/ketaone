import { createFileRoute } from "@tanstack/react-router";

/**
 * Telegram ruxat javobi (authData) shu yerga POST bo'ladi.
 *
 * Xavfsizlik bo'g'inlari: `hash` bot tokenidan chiqarilgan maxfiy kalit bilan
 * tekshiriladi, `auth_date` endigina 15 daqiqa ichida bo'lishi kerak, email
 * bizda yo'q — shuning uchun yangi akkaunt darhol OCHILMAYDI, u email qadamiga
 * yo'naltiriladi (tekshirilgan javob shifrlangan HttpOnly cookie'da qoladi).
 * Tanish akkaunt esa mashina paroli bilan mavjud parol oqimi orqali kiradi.
 */
export const Route = createFileRoute("/api/auth/telegram/verify")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const telegram = await import("@/lib/telegram-login.server");
        const { safeNext } = await import("@/lib/external-login.server");
        const { sessionCookieHeader } = await import("@/lib/auth.server");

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

        const secrets = telegram.telegramLoginSecrets();
        const backToLogin = (notice: string) =>
          redirect(`/auth?mode=login&notice=${notice}`, [
            telegram.clearPendingCookieHeader(secure),
          ]);
        if (!secrets) return backToLogin("telegram_failed");

        const fields = await telegram.readAuthFields(request);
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
            telegram.clearPendingCookieHeader(secure),
            sessionCookieHeader(result.cookie, secure),
          ]);
        }

        if (result.status === "needs_email") {
          const pending = telegram.createPending(identity, safeNext(fields["next"]));
          return redirect("/auth?mode=telegram", [
            telegram.pendingCookieHeader(
              telegram.sealPending(secrets.linkKey, pending),
              secure,
            ),
          ]);
        }

        console.error("telegram_sign_in_failed", JSON.stringify({ reason: result.reason }));
        return backToLogin("telegram_failed");
      },
    },
  },
});
