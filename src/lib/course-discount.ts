/**
 * Ikkinchi va keyingi kurs uchun chegirma qoidasi.
 *
 * Ega tanlagan qoida: chegirma faqat qo'shilayotgan kursga qo'llanadi —
 * birinchi kursning yozilgan narzi o'zgarmaydi, keyin admin xohlasa qo'lda
 * o'zgartiradi. Bir kursning turli guruhlari (ertalab/kechki) bitta kurs
 * hisoblanadi, shuning uchun sanov kurs ID'si bo'yicha qisqartiriladi.
 */

export type CourseDiscount = { enabled: boolean; percent: number };

export const DISCOUNT_OFF: CourseDiscount = { enabled: false, percent: 0 };

export function normalizePercent(value: unknown): number {
  const percent = Number(value);
  if (!Number.isFinite(percent) || percent <= 0) return 0;
  return Math.min(100, Math.round(percent));
}

/**
 * Bazadagi xom qatordan sozlama. Ustunlar hali qo'shilmagan bazada natija
 * «o'chiq» — eski bizneslarda jimina narx pasaymaydi.
 */
export function normalizeCourseDiscount(row: Record<string, unknown> | null | undefined): CourseDiscount {
  if (row?.["multi_course_discount_enabled"] !== true) return DISCOUNT_OFF;
  return { enabled: true, percent: normalizePercent(row["multi_course_discount_percent"]) };
}

/** Tugma o'chiq bo'lsa ham saqlangan foiz ko'rinadi — qayta yoqqanida yo'qolmasin. */
export function readStoredCourseDiscount(row: Record<string, unknown> | null | undefined): CourseDiscount {
  if (!row) return DISCOUNT_OFF;
  return {
    enabled: row["multi_course_discount_enabled"] === true,
    percent: normalizePercent(row["multi_course_discount_percent"]),
  };
}

/**
 * Yangi a'zolikka yoziladigan narx yoki `null` — `null` degani «shaxsiy narx
 * yo'q, guruh narxi bilan o'qilsin». `otherCourseIds` bo'sh bo'lsa o'quvchi
 * birinchi kursida yuribdi, dema narx to'liq.
 */
export function discountedCoursePrice(
  basePrice: unknown,
  percent: number,
  otherCourseIds: readonly string[],
): number | null {
  const base = Number(basePrice);
  if (!Number.isFinite(base) || base <= 0) return null;
  if (percent <= 0 || percent > 100 || otherCourseIds.length === 0) return null;
  return Math.round(base * (1 - percent / 100));
}

/** Faqat BOSHQA kurslar sanaladi — bir xil kursning ikkinchi guruhi chegirma ochirmaydi. */
export function otherCourseIds(
  memberships: readonly { course_id: string | null }[],
  currentCourseId: string,
): string[] {
  return [
    ...new Set(memberships.map((row) => row.course_id).filter((id): id is string => Boolean(id))),
  ].filter((id) => id !== currentCourseId);
}
