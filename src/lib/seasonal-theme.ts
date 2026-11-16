/**
 * Ommaviy bron sahifasining mavsumiy ko'rinishi.
 *
 * Teri bazada yoki sozlamada saqlanmaydi — u sanadan chiqadi, shuning uchun
 * Yangi yil o'tib ketgach sahifa o'z-o'zidan eski oq-qora holatiga qaytadi va
 * hech kim tugmani izlab o'tirmaydi.
 *
 * `?theme=` parametr esa ikki tomonlama: `newyear` mavsumni kutmasdan yoqadi
 * (demo uchun), `off` esa mavsum ichida ham o'chiradi.
 */

export type SeasonTheme = "newyear" | null;

// Oyna 16-noyabrda ochiladi: salonlar bayramdan ikki hafta oldin band bo'ladi
// va egalar havolani aynan shu kunlarda mijozga ko'rsatadi — dekabrgacha
// kutib turish sotuvga keraksiz. 15-yanvarda yopiladi. Oy va kun bitta songa
// yig'iladi (1116 = 16-noyabr), shunda yil oralig'i ikki qiyosga sig'adi.
const FROM = 1116;
const TO = 115;

export function seasonTheme(now: Date = new Date(), override?: string): SeasonTheme {
  if (override === "off") return null;
  if (override === "newyear") return "newyear";

  const monthAndDay = (now.getMonth() + 1) * 100 + now.getDate();
  if (monthAndDay >= FROM || monthAndDay <= TO) return "newyear";
  return null;
}
