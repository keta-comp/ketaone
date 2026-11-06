// Kirish oqimidagi POST'larni kelib chiqish manzili bo'yicha tekshirish.
//
// Bizning kirish formalari (`/api/auth/telegram/*`) faqat o'z sahifamizdan
// yuboriladi: yashirin form `document.createElement("form")` bilan bizning
// `/auth` sahifamizda tuziladi, email qadami esa shu sahifadagi oddiy
// `<form method="post">`. Shuning uchun haqiqiy mijozning POST'ida `Origin`
// har doim bizning domenimizga teng bo'ladi.
//
// Tashqi sayt bizning nomimizdan POST qilsa brauzer buni yashira olmaydi:
// `Origin` va `Sec-Fetch-Site` — skript o'zgartira olmaydigan sarlavhalar.
// Ikkalasi ham bo'lmasa rad etmaymiz (ularni faqat brauzer o'chiradi, sahifa
// skripti emas) — xavfsizlik talabi bilan haqiqiy mijozni yo'qotish bir xil.

/** `evil.com` yoki `null` manzildan kelgan POST — bizning sahifaniki emas. */
export function crossSiteFormPost(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin !== null) {
    if (origin === "null") return true;
    try {
      return new URL(origin).host !== new URL(request.url).host;
    } catch {
      return true;
    }
  }
  return request.headers.get("sec-fetch-site") === "cross-site";
}

/** Lokal mashina yoki tarmoqdagi telefon orqali ishga tushirish — HTTPS'siz. */
function isLocalHost(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "[::1]")
    return true;
  if (host.startsWith("127.") || host.startsWith("10.") || host.startsWith("192.168.")) return true;
  // 172.16.0.0/12 — lab tori.
  const second = Number(host.startsWith("172.") ? host.split(".")[1] : NaN);
  return Number.isInteger(second) && second >= 16 && second <= 31;
}

/**
 * Cookie `Secure` bilan yozilsa mijoz ma'lumoti ochiq tarmoqqa chiqmaydi.
 * Proksi ortidagi so'rov `http:` ko'rinishi mumkin — ochiq domenda baribir
 * HTTPS ishlaganini bilamiz, shuning uchun bayroqni manzil belgilaydi.
 * Lokal ishga tushirish istisno: u yerda sertifikat yo'q va `Secure` cookie
 * brauzerda saqlanmay, kirish jimgina buzilardi.
 */
export function requestSecure(request: Request): boolean {
  const url = new URL(request.url);
  if (url.protocol === "https:") return true;
  return !isLocalHost(url.hostname);
}
