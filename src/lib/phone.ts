/**
 * Telefon raqamini bir xil ko'rinishga keltirish.
 *
 * Bazada bitta raqam turli ko'rinishda yozilgan: mijoz o'zi "+998 90 123-45-67" deb
 * teradi, Telegram "+998901234567" beradi, saytdagi onlayn bron "901234567" qoldiradi.
 * UNIQUE index qo'yish xavfli (eski yozuvlar xom matn), shuning uchun takror shu
 * yerdagi kanonik yadro bo'yicha qidiriladi.
 */

/** Faqat raqamlar: "+998 90 123 45 67" → "998901234567". */
export function phoneDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

/** O'zbekiston raqamining 9 xonali yadrosi: 998901234567 → 901234567. */
export function phoneCore(value: string | null | undefined): string {
  const digits = phoneDigits(value);
  return digits.length > 9 ? digits.slice(-9) : digits;
}

/** Bazaga yoziladigan bir xil ko'rinish; to'liq bo'lmagan raqam xom holicha qoladi. */
export function canonicalPhone(value: string | null | undefined): string {
  const digits = phoneDigits(value);
  const trimmed = (value ?? "").trim();
  if (digits.length === 9) return `+998${digits}`;
  if (digits.length === 12 && digits.startsWith("998")) return `+${digits}`;
  return trimmed;
}

/**
 * Bitta raqamning bazada uchrashi mumkin bo'lgan barcha ko'rinishlari — takrorlarni
 * qidirish shu ro'yxat bo'yicha bitta `in` so'rovi bilan bajariladi.
 */
export function phoneVariants(value: string | null | undefined): string[] {
  const trimmed = (value ?? "").trim();
  const digits = phoneCore(trimmed);
  if (!digits) return [];
  const out = new Set<string>();
  if (trimmed) out.add(trimmed);
  out.add(canonicalPhone(trimmed));
  out.add(`+998${digits}`);
  out.add(`998${digits}`);
  out.add(digits);
  return [...out].filter(Boolean);
}

/** Ikkita raqam bir xilmi — formatga qaramaydan. */
export function isSamePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = phoneCore(a);
  const right = phoneCore(b);
  return left.length > 0 && left === right;
}
