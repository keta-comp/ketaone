/**
 * Ustoz hisobining sof qoidalari.
 *
 * Ikkita savolga javob beradi va ikkala javob ham ma'lumot ro'yxatidan chiqadi:
 * kirishdan keyin odam qaysi ish joyiga tushadi va u yerda ruxsat berilganmi;
 * ro'yxatdan o'tish triggeri ochgan bo'sh bizneslarning qaysi biri o'chirilishi
 * xavfsiz. Baza va serverga bog'lanish yo'q — testlar shu yerdan o'lchanadi.
 */
import type { MemberRole } from "./roles";

/** Ustoz kirishi uchun ruxsat etilgan ish joyi natijasi. */
export type TeacherLoginOutcome =
  | { status: "allowed"; businessId: string }
  | { status: "no_workspace" }
  | { status: "other_role"; role: MemberRole | null };

/**
 * Ish joyi yadroning o'zidan olingan qiymat (`current_business_id()`), rol esa
 * shu joyda tekshiriladi — shuning uchun hisob boshqa biznesda egasi bo'lsa, u
 * bu sahifaga kirmaydi. Bog'lash qayerga olib kelishini oldindan bilib bo'lmaydi.
 */
export function teacherLoginOutcome(
  businessId: string | null,
  role: MemberRole | null,
): TeacherLoginOutcome {
  if (!businessId) return { status: "no_workspace" };
  if (role === "teacher") return { status: "allowed", businessId };
  return { status: "other_role", role };
}

export type OwnedBusiness = { id: string; memberCount: number };

/**
 * Ro'yxatdan o'tish triggeri har yangi hisobga bo'sh biznes ochadi — ustoz uni
 * ko'rmaydi, lekin `current_business_id()` eng birinchi yozuvni olgani uchun
 * o'sha bo'sh joyga olib keladi. Shuning uchun u yozuv o'chiriladi.
 *
 * Ichida boshqa a'zo bo'lgan biznes qimirlamaydi: u allaqachon kimningdir ishi.
 */
export function splitAutoBusinesses(rows: OwnedBusiness[]): { removable: string[]; kept: string[] } {
  const removable: string[] = [];
  const kept: string[] = [];
  for (const row of rows) (row.memberCount === 1 ? removable : kept).push(row.id);
  return { removable, kept };
}

/** Ustozga ko'rinadigan bo'limlar: o'z ishi — ko'rinish, guruhlar va davomat. */
export const TEACHER_NAV_ROUTES = ["/dashboard", "/dashboard/groups", "/dashboard/attendance"] as const;

export function isTeacherRouteAllowed(to: string): boolean {
  return (TEACHER_NAV_ROUTES as readonly string[]).includes(to);
}
