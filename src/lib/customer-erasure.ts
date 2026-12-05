/**
 * Mijoz ma'lumotlarini o'chirish (legal erasure) yon ta'sirlari — sof hisob-kitob.
 *
 * Qatorlar o'chirilmaydi: shaxsiy ma'lumot ketadi, moliyaviy iz qoladi. Lekin
 * o'chirilgan kishi endi mijoz hisoblanmaydi, shuning uchun u guruhdan chiqadi va
 * uning to'lanmagan qarzi kutilayotgan daromad hisobidan olinadi. Bu yerda faqat
 * QAYSI yozuvlar shu ro'yxatlarga tushishi belgilanadi — baza yozuvi chaqiruvchi
 * tomonda, chunki har bir so'rov biznes ID'si bilan chegaralanishi shart.
 */
import { isOwnerRole, type MemberRole } from "./roles";

/** `payments` qatorining shu qaror uchun kerakli ustunlari. */
export interface ErasurePaymentRow {
  id: string;
  status: string;
  order_id?: string | null;
}

/**
 * Buyurtmaga bog'langan to'lov bekor qilinmaydi: qarz buyurtmaning o'ziga tegishli,
 * uni buyurtmani bekor qilish oqimi yopadi. Aks holda biz buyurtma holat
 * mashinasini (orders.payment_status) yon ta'sirdan buzamiz.
 */
export function paymentsToCancel(rows: readonly ErasurePaymentRow[]): string[] {
  return rows
    .filter((row) => row.status === "pending" && !row.order_id)
    .map((row) => row.id);
}

/**
 * Bekor qilingan qarzning yozuvi — nima uchun qator o'chirilmay, `cancelled`
 * holatiga o'tkazilgani shu izdan ko'rinadi.
 */
export const ERASURE_PAYMENT_NOTE = "Mijoz ma'lumotlari o'chirildi — qarz hisobdan olindi";

/**
 * O'chirish faqat biznes egasiki: administrator, ustoz va boshqa xodimlar emas.
 * Ruxsat berilsa bo'sh satr qaytadi.
 */
export function erasureProblem(role: MemberRole | null | undefined): string {
  if (isOwnerRole(role)) return "";
  return "Mijoz ma'lumotlarini faqat biznesning egasi o'chira oladi.";
}
