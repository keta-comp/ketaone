/**
 * Telegram ruxat javobini brauzerda o'qish (faqat toza funksiyalar).
 *
 * Server tomoni (`telegram-login.server.ts`) imzoni tekshiradi; bu fayl esa
 * javobni brauzerdan topib olish bilan shug'ullanadi. Ruxat javobi uch xil
 * keladi — Telegram'ning o'zi qaysi birini ishlatishi brauzer sessiyasiga
 * bog'liq, shuning uchun uchtasini ham qabul qilamiz:
 *   1) `#tgAuthResult=<base64url JSON>` (qaytish manziliga redirect);
 *   2) `window.opener.postMessage(...)` — rasmiy `telegram-widget.js` javobni
 *      `{event: "auth_result", result: {...imzolangan maydonlar}}` ko'rinishida
 *      yuboradi (matn yoki obyekt);
 *   3) `POST oauth.telegram.org/auth/get` javobidagi `user` obyekti.
 * Qaysi biridan kelmasin, topilgan to'plam serverga POST qilinadi va imzo u yerda
 * tekshiriladi — bu fayolda hech qanday ishonch belgilanmaydi.
 */

export const TELEGRAM_OAUTH_ORIGIN = "https://oauth.telegram.org";

/**
 * `#tgAuthResult=<base64url JSON>` — Telegram qaytish manziliga yopishtiradigan
 * javob. B64url'ni o'zimiz yechamiz (`atob` padding talab qiladi).
 */
export function parseTgAuthResult(hash: string): Record<string, unknown> | null {
  const match = hash.match(/(?:^|[#?&])tgAuthResult=([^&]*)/);
  if (!match) return null;
  const encoded = (match[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
  try {
    const json = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Ruxat javobidagi maydonlar.
 *
 * Telegram `hash`ni JAVOBDA KELGAN BARCHA maydonlar ustidan hisoblaydi (faqat
 * `hash`, `next`, `return_url` va `state` tashqarida — https://core.telegram.org/api/widgets).
 * Shuning uchun ro'yxatni biz qat'iy belgilamaymiz: qaysi maydon kelgan bo'lsa,
 * shularni yuboramiz. Birorta maydonni tushirib qolsak server hisoblagan hash
 * Telegramniki bilan bir xilmaydi va kirish «tugamagan» bo'lib qoladi.
 */
export function telegramDataFields(user: Record<string, unknown>): [string, string][] {
  const fields: [string, string][] = [];
  for (const [key, value] of Object.entries(user)) {
    // Imzoga kirmaydigan yordamchi maydonlar (`next`/`return_url`/`state`) va `hash`.
    if (key === "hash" || key === "next" || key === "return_url" || key === "state" || /[\s=]/.test(key))
      continue;
    if (value === null || value === undefined) continue;
    fields.push([key, String(value)]);
  }
  return fields;
}

/** Imzolangan to'plamda shartli uch maydon: `hash`, `id`, `auth_date`. */
function isSignedUser(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const user = value as Record<string, unknown>;
  return (
    typeof user["hash"] === "string" && user["id"] !== undefined && user["auth_date"] !== undefined
  );
}

/**
 * Ruxat oynasining `postMessage` javobi yoki `/auth/get` javobidagi `user`.
 *
 * Format bizga belgilangan emas: Telegram to'plamni qoplarga solib yuborishi mumkin
 * (`{event, result}`, `{data}`, `{user}` — va qoplarning ichi matn bo'lib, JSON
 * bo'lib yoki `tgAuthResult=...` ko'rinishida kelishi mumkin). Shuning uchun
 * imzolangan to'plam topilguncha ichkariga qaramiz.
 *
 * Manzilga faqat shu so'rovni KIM yuborgani bo'yicha qaraladi; javobning
 * to'g'riligini keyin server imzodan tekshiradi.
 */
export function telegramUserFromMessage(
  origin: string,
  value: unknown,
): Record<string, unknown> | null {
  if (origin !== TELEGRAM_OAUTH_ORIGIN) return null;
  const found: Record<string, unknown>[] = [];
  const collect = (item: unknown, depth: number): void => {
    if (depth > 3 || item === null || item === undefined) return;
    if (isSignedUser(item)) {
      found.push(item);
      return;
    }
    if (typeof item === "string") {
      const decoded = parseTgAuthResult(item.startsWith("#") ? item : `#${item}`);
      if (decoded) {
        collect(decoded, depth + 1);
        return;
      }
      try {
        collect(JSON.parse(item) as unknown, depth + 1);
      } catch {
        // Ne `tgAuthResult` satri, ne JSON — bu javob emas.
      }
      return;
    }
    if (typeof item !== "object" || Array.isArray(item)) return;
    const record = item as Record<string, unknown>;
    for (const key of ["data", "authData", "user", "result"]) collect(record[key], depth + 1);
  };
  collect(value, 0);
  return found[0] ?? null;
}
