/**
 * Ommaviy bron sahifasining mavsumiy ko'rinishi.
 *
 * Teri bazada yoki sozlamada saqlanmaydi — u sanadan chiqadi, shuning uchun
 * Yangi yil o'tib ketgach sahifa o'z-o'zidan eski oq-qora holatiga qaytadi va
 * hech kim tugmani izlab o'tirmaydi.
 *
 * `?theme=` parametri sotuv uchun: dekabrgacha demo havolasini ochib, salon
 * egasiga «sizning sahifangiz shunday bo'ladi» deyish mumkin.
 */

export type SeasonTheme = "newyear" | null;

// Dekabrning birinchi kunidan yanvar o'rtasigacha — bayramdan keyingi birinchi
// ish haftasi oxirigacha, chunki salonlarda oqim aynan shu kunlarda turadi.
const FROM_MONTH = 12;
const TO_MONTH = 1;
const TO_DAY = 15;

export function seasonTheme(now: Date = new Date(), override?: string): SeasonTheme {
  if (override === "off") return null;
  if (override === "newyear") return "newyear";

  const month = now.getMonth() + 1;
  if (month === FROM_MONTH) return "newyear";
  if (month === TO_MONTH && now.getDate() <= TO_DAY) return "newyear";
  return null;
}
