import { createFileRoute } from "@tanstack/react-router";

/**
 * Telegram uchun bir martalik email qadami: tekshirilgan javob shifrlangan
 * cookie'dan o'qiladi, email bo'sh bo'lsa hisob ochiladi (mashina paroli bilan)
 * va Telegramga bog'lanadi.
 *
 * Email parol bilan allaqachon ochilgan bo'lsa IKKINCHI HISOB OCHILMAYDI —
 * mijozning biznesi shu eski hisobda, shuning uchun parol bilan kirishga
 * qaytaramiz. Cookie'dagi muddat tugasa yoki buzilsa jarayon nolga qaytadi.
 */
export const Route = createFileRoute("/api/auth/telegram/signup")({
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

        const secrets = telegram.telegramLoginSecrets();
        // Email qadami faqat bizning sahifamizdagi formadan boshlanadi: tashqi
        // saytdan kelgan POST Hisob ochishga urinish hisoblanadi.
        if (crossSiteFormPost(request))
          return redirect("/auth?mode=login&notice=telegram_failed", [
            telegram.clearPendingCookieHeader(secure),
          ]);
        if (!secrets)
          return redirect("/auth?mode=login&notice=telegram_failed", [
            telegram.clearPendingCookieHeader(secure),
          ]);

        const pending = telegram.openPending(
          secrets.linkKey,
          telegram.readPendingCookie(request),
        );
        if (!pending) {
          return redirect("/auth?mode=login&notice=telegram_failed", [
            telegram.clearPendingCookieHeader(secure),
          ]);
        }

        const form = await request.formData().catch(() => null);
        const email = typeof form?.get("email") === "string" ? String(form.get("email")) : "";

        const result = await telegram
          .finishTelegramSignUp(secrets, pending, email)
          .catch(() => ({ status: "failed", notice: "failed" }) as const);

        if (result.status !== "signed_in") {
          // Email band bo'lsa qadamda qolamiz (boshqa manzil bilan urinish mumkin),
          // boshqa xatoda — jarayonni to'liq bekor qilamiz.
          return result.notice === "email_taken"
            ? redirect("/auth?mode=telegram&notice=email_taken", [])
            : redirect("/auth?mode=login&notice=telegram_failed", [
                telegram.clearPendingCookieHeader(secure),
              ]);
        }

        return redirect(safeNext(pending.next), [
          telegram.clearPendingCookieHeader(secure),
          sessionCookieHeader(result.cookie, secure),
        ]);
      },
    },
  },
});
