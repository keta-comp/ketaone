/**
 * Avansning ikki tomonlama yozuvi: qabul qilish (holat + To'lovlar daftariga
 * kirim) va qaytarish (holat tozalanadi, daftardagi yozuv «qaytarildi» bo'ladi).
 *
 * Dashboard va Telegram bitta kodni ishlatadi. Nusxa paydo bo'lsa, ulardan biri
 * albatta eskiradi — natijada kassa bilan hisobot turli qoladi yoki bir avans
 * ikki marta kirim (yoki qaytarim) bo'lib yoziladi.
 */
import { depositState, type DepositMethod } from "./deposit";
import type { DbClient } from "./pg-rest.server";

export type DepositSettlement =
  | { status: "recorded"; amount: number; note: string }
  | { status: "missing" }
  | { status: "no-deposit" }
  | { status: "already-paid" }
  | { status: "race-lost" };

export async function recordDepositPayment(input: {
  client: DbClient;
  businessId: string;
  appointmentId: string;
  method: DepositMethod;
  actorUserId: string | null;
  /** Mijoz kamroq yubordi — shu summa yoziladi; berilmasa bronda snapshot qilingan talab. */
  amount?: number | undefined;
}): Promise<DepositSettlement> {
  const { client, businessId, appointmentId, method, actorUserId } = input;
  const { data: appointment, error } = await client
    .from("appointments")
    .select("id, customer_id, service_name, deposit_amount, deposit_paid_at, deposit_refunded_at")
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!appointment) return { status: "missing" };

  const state = depositState(appointment);
  if (state === "none") return { status: "no-deposit" };
  if (state === "paid") return { status: "already-paid" };

  const required = Number(appointment.deposit_amount ?? 0) || 0;
  const amount = Math.round(input.amount && input.amount > 0 ? input.amount : required);
  const now = new Date().toISOString();
  const note = `Depozit · ${appointment.service_name || "Qabul"}`;

  // Holat bir marta o'zgarishi kerak: ikki xodim bir zumda «qabul qilindi» bossa,
  // birinchisi qatorni band qiladi, ikkinchisi WHERE shartiga uchramaydi. Shunda
  // ikkinchi `payments` yozumi (ikki marta kirim) umuman paydo bo'lmaydi.
  const { data: claimed, error: updateError } = await client
    .from("appointments")
    .update({
      deposit_paid_at: now,
      deposit_paid_amount: amount,
      deposit_method: method,
      deposit_refunded_at: null,
    })
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .is("deposit_paid_at", null)
    .is("deposit_refunded_at", null)
    .select("id")
    .maybeSingle();
  if (updateError) throw new Error(updateError.message);
  if (!claimed) return { status: "race-lost" };

  const { error: ledgerError } = await client.from("payments").insert({
    business_id: businessId,
    customer_id: appointment.customer_id ?? null,
    appointment_id: appointmentId,
    amount,
    method,
    status: "paid",
    paid_at: now,
    note,
    created_by: actorUserId,
  });
  if (ledgerError) {
    // Pul daftariga yozib bo'lmasa, band qilingan holatni orqaga qaytaramiz: aks
    // holda qabul «to'langan» ko'rinadi, lekin hisob-kitobda pul yo'q.
    await client
      .from("appointments")
      .update({
        deposit_paid_at: null,
        deposit_paid_amount: null,
        deposit_method: "",
        deposit_refunded_at: null,
      })
      .eq("id", appointmentId)
      .eq("business_id", businessId)
      .eq("deposit_paid_at", now)
      .eq("deposit_paid_amount", amount);
    throw new Error(ledgerError.message);
  }

  return { status: "recorded", amount, note };
}

export type DepositRefund =
  | { status: "refunded"; amount: number; note: string }
  | { status: "missing" }
  | { status: "not-paid" }
  | { status: "race-lost" }
  | { status: "no-ledger-row" };

/**
 * Avansni qaytarish: holat tozalanadi, daftardagi «to'langan» yozuv «qaytarildi»
 * bo'ladi — pul daftaridan o'chirib yuborilmaydi, sababi ko'rinib turadi.
 */
export async function refundDepositPayment(input: {
  client: DbClient;
  businessId: string;
  appointmentId: string;
}): Promise<DepositRefund> {
  const { client, businessId, appointmentId } = input;
  const { data: appointment, error } = await client
    .from("appointments")
    .select(
      "id, service_name, deposit_amount, deposit_paid_amount, deposit_paid_at, deposit_refunded_at, deposit_method",
    )
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!appointment) return { status: "missing" };
  if (depositState(appointment) !== "paid") return { status: "not-paid" };

  const amount = Number(appointment.deposit_paid_amount ?? appointment.deposit_amount ?? 0) || 0;
  const now = new Date().toISOString();
  const note = `Depozit qaytarildi · ${appointment.service_name || "Qabul"}`;

  // Qaytarish ham bir marta: «to'langan» holatdan chiqqan birinchi so'rov yutadi,
  // ikkinchisi qatorni topa olmaydi (ikki marta «qaytarildi» xabari chiqmaydi).
  const { data: claimed, error: updateError } = await client
    .from("appointments")
    .update({
      deposit_refunded_at: now,
      deposit_paid_at: null,
      deposit_paid_amount: null,
      deposit_method: "",
    })
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .not("deposit_paid_at", "is", null)
    .is("deposit_refunded_at", null)
    .select("id")
    .maybeSingle();
  if (updateError) throw new Error(updateError.message);
  if (!claimed) return { status: "race-lost" };

  const { data: ledgerRows, error: ledgerError } = await client
    .from("payments")
    .update({ status: "refunded", note })
    .eq("business_id", businessId)
    .eq("appointment_id", appointmentId)
    .eq("status", "paid")
    .select("id");
  if (ledgerError) {
    await revertRefundClaim(client, appointment, businessId, appointmentId, now);
    throw new Error(ledgerError.message);
  }
  // Daftarida «to'langan» avans yozuvi yo'q (masalan, oldin qaytarilgan) — qabul
  // holatini band qilib qoymaslik uchun orqaga qaytaramiz.
  if (!ledgerRows || ledgerRows.length === 0) {
    await revertRefundClaim(client, appointment, businessId, appointmentId, now);
    return { status: "no-ledger-row" };
  }

  return { status: "refunded", amount, note };
}

/**
 * Qaytarish muvaffaqiyatsiz tugasa depozit holatini avvalgiga qaytaramiz: aks
 * holda qabul «qaytarilgan» ko'rinadi, lekin daftarda pul «paid» bo'lib qoladi.
 */
async function revertRefundClaim(
  client: DbClient,
  appointment: { deposit_paid_at?: string | null; deposit_paid_amount?: unknown; deposit_method?: unknown },
  businessId: string,
  appointmentId: string,
  claimedAt: string,
) {
  await client
    .from("appointments")
    .update({
      deposit_refunded_at: null,
      deposit_paid_at: appointment.deposit_paid_at ?? null,
      deposit_paid_amount: Number(appointment.deposit_paid_amount ?? 0) || 0,
      deposit_method: String(appointment.deposit_method ?? ""),
    })
    .eq("id", appointmentId)
    .eq("business_id", businessId)
    .eq("deposit_refunded_at", claimedAt);
}
