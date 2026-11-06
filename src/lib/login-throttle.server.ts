// Parol bilan kirish urinishlarini cheklash.
//
// Bitta cho'qqi: `auth.server.ts`dagi har qanday parol tekshiruvi shu yerdan
// o'tadi — vebdagi kirish, Telegram/Google'dan keyin so'raladigan email qadami
// va bot ichidagi kirish.
//
// Hisob FAQAT xato parol uchun yuradi. Aks holda bizning sozlash xatoyimiz
// (masalan domenni Neon Auth ro'yxatiga kiritmaslik) ham «urinish» bo'lib,
// bir soatdan haqiqiy mijozni tashqarida qoldirardi.
//
// Ikki mustaqil kalit: «kim urilayotgan» hisobi (email) parolni tanlashni,
// manzil hisobi esa bitta IP'dan ko'plab hisobni aylashni sekinlashtiradi.
import { callerKey, limited, registerHit, resetHits } from "./rate-limit.server";

const WINDOW_MS = 10 * 60_000;
const LIMIT_PER_EMAIL = 5;
const LIMIT_PER_CALLER = 10;

export const TOO_MANY_ATTEMPTS = "Juda ko'p urinish — 10 daqiqadan so'ng qayta urinib ko'ring.";

/** Ro'yxatdan o'tgan manzil kichin harflar bilan saqlanadi. */
export function loginEmailKey(email: string): string {
  return `login-email:${email.trim().toLowerCase()}`;
}

/**
 * Rad javobi chindan parol xatolimi? Bizning own muammolarimiz urinish
 * sanalmaydi: 5xx va Neon Auth'ning o'z limiti (429) — tizim xatosi, 403
 * «invalid origin» esa sozlash xatosi.
 */
export function isCredentialFailure(status: number, message: string): boolean {
  if (status < 400 || status >= 500 || status === 429) return false;
  return !/invalid origin/i.test(message);
}

/**
 * `withCaller` — brauzer so'rovlarida `true`. Telegram boti ichidagi kirishda
 * `false`: u yerda manzil Telegram serverlariniki, bitta IP butun bot
 * mijozlarining hisobini to'ldirib, hammani bloklardi.
 */
export function loginAllowed(email: string, withCaller: boolean, now = Date.now()): boolean {
  return !limited(loginEmailKey(email), LIMIT_PER_EMAIL, WINDOW_MS, now) &&
    !(withCaller && limited(callerKey("login-ip"), LIMIT_PER_CALLER, WINDOW_MS, now));
}

/**
 * Xato paroldan keyin chaqiriladi.
 */
export function recordLoginFailure(email: string, withCaller: boolean, now = Date.now()): void {
  registerHit(loginEmailKey(email), WINDOW_MS, now);
  if (withCaller) registerHit(callerKey("login-ip"), WINDOW_MS, now);
}

/**
 * To'g'ri parol hisobning o'z xatolarini yuvadi — mijoz bir-ikki urinishdagi
 * xatosi uchun keyin jazolanmasin. Manzil (IP) hisobi ataylab YUVILMAYDI:
 * aksi holda ofisdan kirgan bitta haqiqiy mijoz skanerlashni to'xtovsiz
 * «sifrlab» yuborardi.
 */
export function resetLoginFailures(email: string): void {
  resetHits(loginEmailKey(email));
}
