// So'rovlar chegarasi — umumiy primitiv.
//
// Alohida fayl: server funksiyalarini testdan chaqirib bo'lmaydi — ular bazaga
// ulanadi, chegarani esa tekshirish shart.
//
// Hisoblar jarayon xotirasida yuradi. Vercel'da har bir izolyatsiya o'z
// hisobini yuradi va sovuq startda nolga qaytadi, shuning uchun bu qatlam
// arzon skanerlashni sekinlashtiradi, lekin g'oyibon devor emas. Asosiy
// kuch — bir kalit (masalan mijoz telefoni) bilan birga ikkinchi, mustaqil
// kalit ham cheklanishi: ya'ni «kim so'rayotgani» va «kim haqida so'rayotgani».
import { requestIp } from "./request.server";

const hits = new Map<string, number[]>();
const MAX_KEYS = 5000;

/** Xotira oshib ketmasin: eskitilgan kalitlar shu yerda tozalanadi. */
function sweep(now: number, windowMs: number): void {
  if (hits.size <= MAX_KEYS) return;
  for (const [key, list] of hits) {
    const alive = list.filter((at) => now - at < windowMs);
    if (alive.length === 0) hits.delete(key);
    else hits.set(key, alive);
  }
}

/** Deraza ichidagi yozuv soni — hisobga hech narsa qo'shmaydi. */
function recent(key: string, windowMs: number, now: number): number {
  if (!key) return 0;
  return (hits.get(key) ?? []).filter((at) => now - at < windowMs).length;
}

/**
 * `true` — kalit limitga yetgan, so'rov rad etilishi kerak. Yozuv qo'shilmaydi:
 * rad etilgan so'rov hisobni «qotirib» qo'ymasligi uchun.
 */
export function limited(
  key: string | null | undefined,
  limit: number,
  windowMs: number,
  now = Date.now(),
): boolean {
  if (!key) return false;
  return recent(key, windowMs, now) >= limit;
}

/** So'rovni hisobga oladi (rad etilmagan har bir qadam shu yerda qoladi). */
export function registerHit(key: string | null | undefined, windowMs: number, now = Date.now()): void {
  if (!key) return;
  const alive = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  alive.push(now);
  hits.set(key, alive);
  sweep(now, windowMs);
}

/** Kalitning eski hisobi o'chiriladi — muvaffaqiyatli qadamdan keyin kerak. */
export function resetHits(key: string | null | undefined): void {
  if (key) hits.delete(key);
}

/**
 * Tekshir + yoz: `true` — limit tugadi, so'rov rad etilishi kerak.
 *
 * Kalit bo'lmasa tekshiruv o'tkazib yuboriladi. Mobil operatorlar bitta
 * manzilni minglab mijozga bo'lishadi (CGNAT), shuning uchun manzil
 * aniq bo'lmaganda qat'iylashish haqiqiy mijozni yo'qotardi.
 */
export function rateLimited(
  key: string | null | undefined,
  limit: number,
  windowMs: number,
  now = Date.now(),
): boolean {
  if (limited(key, limit, windowMs, now)) return true;
  registerHit(key, windowMs, now);
  return false;
}

/**
 * So'rovni KIM yuborganini aniqlovchi kalit: brauzer manzili. `scope` —
 * turli chegaralar bir-birining hisobini yemasligi uchun qo'shiladi.
 */
export function callerKey(scope: string): string | null {
  const ip = requestIp();
  return ip ? `${scope}:${ip}` : null;
}
