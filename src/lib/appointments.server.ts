/**
 * Qabul yozuvining yagona yadrosi.
 *
 * Nega alohida fayl: qabulni CRM formasi, Telegram moduli va AI yordamchining
 * tasdiq kartochkasi yozadi. Xizmat snapshoti, ish jadvali va bandlik
 * tekshiruvi bir joyda turmasa, keyingi yozuv yo'li ularning birini unutadi —
 * natijada narxisiz yoki band vaqtga qo'yilgan qabul chiqadi.
 *
 * Bu faydagi har so'rov `app_user` roli bilan kelgan klient orqali yuradi
 * (RLS faol), shuning uchun biznes chegarasi ikki qatlamda: siyosatda va
 * `.eq("business_id", ...)` filtrida.
 */
import {
  BOOKED_STATUSES,
  DEFAULT_BUSINESS_TZ,
  appointmentEnd,
  dayWindows,
  fitsInWindows,
  isWithinTimeOff,
  zonedParts,
  type AppointmentStatus,
} from "./booking";
import { depositFor } from "./deposit";
import type { DbClient } from "./pg-rest.server";

export interface AppointmentWriteInput {
  id?: string | undefined;
  service_id?: string | null | undefined;
  customer_id?: string | null | undefined;
  employee_id?: string | null | undefined;
  branch_id?: string | null | undefined;
  starts_at: string;
  duration_minutes?: number | undefined;
  note?: string | undefined;
  status?: AppointmentStatus | undefined;
}

/**
 * Tanlangan obyektlar shu biznesniki — tekshiriladi. RLS begona qatorni ko'rsatmaydi,
 * lekin o'z qatorimizga begona `id` yozishga to'sqinlik qilmaydi: natijada narxi
 * bo'lmagan qabul yoki chet biznesning mijoziga bog'lanib qolgan yozuv chiqadi.
 */
export async function assertOwnRecord(
  supabase: DbClient,
  businessId: string,
  table: "customers" | "employees" | "branches",
  id: string,
  label: string,
): Promise<void> {
  const { data, error } = await supabase
    .from(table)
    .select("id")
    .eq("business_id", businessId)
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error(`${label} topilmadi — ro'yxatdan qayta tanlang.`);
}

/**
 * Server-side availability: the appointment must fall inside the employee's weekly
 * working windows (when defined) and must not overlap any recorded time off.
 * The DB exclusion constraint still guards against concurrent double-booking.
 */
export async function assertEmployeeAvailable(
  supabase: DbClient,
  employeeId: string,
  startsAt: string,
  endsAt: string,
  durationMinutes: number,
): Promise<void> {
  const [{ data: schedule }, { data: timeOff }] = await Promise.all([
    supabase.from("work_schedules").select("*").eq("employee_id", employeeId),
    supabase
      .from("time_off")
      .select("starts_at, ends_at")
      .eq("employee_id", employeeId)
      .lt("starts_at", endsAt)
      .gt("ends_at", startsAt),
  ]);

  if ((timeOff ?? []).length > 0) {
    throw new Error("Xodim bu vaqtda ta'tilda.");
  }

  const dayRows = schedule ?? [];
  if (dayRows.length === 0) return; // no schedule configured → availability unconstrained

  const { weekday, minutes } = zonedParts(startsAt, DEFAULT_BUSINESS_TZ);
  const windows = dayWindows(dayRows.filter((row) => row.weekday === weekday));
  if (windows.length === 0) {
    throw new Error("Xodim bu kunda ishlamaydi.");
  }
  if (!fitsInWindows(minutes, durationMinutes, windows)) {
    throw new Error("Bron xodim ish vaqtidan tashqarida.");
  }
}

/**
 * A second booked window in the same slot is the collision customers actually see, so it
 * is answered here instead of waiting for the DB: with a staff member the existing
 * `appointments_no_double_booking` exclusion only fires as a bare 23P01, and an
 * unassigned dashboard entry is covered by no constraint at all (the partial exclusion
 * guard is scoped to online bookings, `created_by IS NULL`).
 *
 * `findEmployeeConflict` cannot be reused: it returns null when the candidate has no
 * employee, i.e. exactly the unassigned case that needs guarding here.
 */
export async function assertSlotFree(
  supabase: DbClient,
  businessId: string,
  candidate: {
    id?: string | undefined;
    employeeId: string | null;
    startsAt: string;
    endsAt: string;
  },
): Promise<void> {
  let query = supabase
    .from("appointments")
    .select(
      "id, starts_at, ends_at, service_name, employees:employee_id(full_name), customers:customer_id(full_name)",
    )
    .eq("business_id", businessId)
    .in("status", [...BOOKED_STATUSES])
    .lt("starts_at", candidate.endsAt)
    .gt("ends_at", candidate.startsAt)
    .limit(5);
  query = candidate.employeeId
    ? query.eq("employee_id", candidate.employeeId)
    : query.is("employee_id", null);
  if (candidate.id) query = query.neq("id", candidate.id);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const clash = (data ?? [])[0] as
    | {
        starts_at: string;
        service_name: string | null;
        employees?: { full_name?: string | null } | null;
        customers?: { full_name?: string | null } | null;
      }
    | undefined;
  if (!clash) return;

  const at = new Date(clash.starts_at).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const who = clash.customers?.full_name || clash.service_name || "";
  throw new Error(
    candidate.employeeId
      ? `Bu xodim ${at} da band${who ? ` — ${who}` : ""} — boshqa vaqt yoki xodim tanlang.`
      : `${at} dagi joyning o'zi band${who ? ` (${who})` : ""} — xodim tanlang yoki boshqa vaqtni bering.`,
  );
}

/** Exclusion constraint appointments_no_double_booking fires as 23P01. */
export function conflictError(error: { code?: string; message: string }): Error {
  if (error.code === "23P01") {
    return new Error("Bu xodim tanlangan vaqtda band — boshqa vaqt yoki xodim tanlang.");
  }
  return new Error(error.message);
}

/**
 * Qabul qatorini yozadi (yangi yoki tahrir) va yangi qabul uchun Telegram
 * kartochkasini yuboradi. Xato bo'lsa `Error` ko'taradi — chaqiruvchi tomon
 * xabarni foydalanuvchiga ko'rsatadi.
 */
export async function saveAppointmentRow(input: {
  client: DbClient;
  businessId: string;
  userId: string;
  data: AppointmentWriteInput;
  /** Kartochka manbasining yozuvi: «CRM — qabulxona», «AI yordamchi» va h.k. */
  cardSource?: string;
}): Promise<{ ok: true; id: string | null }> {
  const { client, businessId, userId, data } = input;

  let duration = data.duration_minutes;
  let snapshot: { name: string; price: number; duration_minutes: number } | null = null;
  let depositRule: { deposit_type: string; deposit_value: number } | null = null;
  if (data.service_id) {
    const { data: service, error } = await client
      .from("services")
      .select("duration_minutes, name, price, deposit_type, deposit_value")
      .eq("business_id", businessId)
      .eq("id", data.service_id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    // Xizmat topilmasa avval narxi bo'lmagan qabul yozib qo'yilar edi.
    if (!service) throw new Error("Xizmat topilmadi — ro'yxatdan qayta tanlang.");
    snapshot = {
      name: service.name,
      price: Number(service.price),
      duration_minutes: service.duration_minutes,
    };
    depositRule = {
      deposit_type: service.deposit_type,
      deposit_value: Number(service.deposit_value),
    };
    if (duration === undefined) duration = service.duration_minutes;
  }
  if (duration === undefined) throw new Error("Xizmat yoki davomiylikni tanlang.");
  const endsAt = appointmentEnd(data.starts_at, duration);

  for (const [table, id, label] of [
    ["customers", data.customer_id, "Mijoz"],
    ["employees", data.employee_id, "Xodim"],
    ["branches", data.branch_id, "Filial"],
  ] as const) {
    if (id) await assertOwnRecord(client, businessId, table, id, label);
  }

  if (data.employee_id) {
    await assertEmployeeAvailable(client, data.employee_id, data.starts_at, endsAt, duration);
  }

  await assertSlotFree(client, businessId, {
    id: data.id,
    employeeId: data.employee_id ?? null,
    startsAt: data.starts_at,
    endsAt,
  });

  // Depozit snapshoti xizmat qoidasidan hisoblanadi. To'langan depoziti bo'lgan
  // qabul tahrirlansa summa o'zgarmaydi — mijozga aytilgan pul orqaga qaytarilmaydi.
  let depositAmount = depositFor(depositRule, snapshot?.price ?? null);
  if (data.id) {
    const { data: existing, error: existingError } = await client
      .from("appointments")
      .select("deposit_amount, deposit_paid_at")
      .eq("id", data.id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existing?.deposit_paid_at) depositAmount = Number(existing.deposit_amount ?? 0) || 0;
  }

  const row = {
    service_id: data.service_id ?? null,
    service_name: snapshot?.name ?? null,
    price: snapshot?.price ?? null,
    duration_minutes: duration,
    deposit_amount: depositAmount > 0 ? depositAmount : null,
    customer_id: data.customer_id ?? null,
    employee_id: data.employee_id ?? null,
    branch_id: data.branch_id ?? null,
    starts_at: data.starts_at,
    ends_at: endsAt,
    note: data.note ?? "",
    status: data.status ?? "confirmed",
  };

  if (data.id) {
    const { data: savedRow, error } = await client
      .from("appointments")
      .update(row)
      .eq("id", data.id)
      .eq("business_id", businessId)
      .select("id")
      .maybeSingle();
    if (error) throw conflictError(error);
    // RLS begona qatorni yangilamaydi va so'rov muvaffaqiyatli qaytadi — xodim
    // o'zgartirganini o'ylab qolmasligi uchun natijani tekshiramiz.
    if (!savedRow) throw new Error("Qabul topilmadi — sahifani yangilab, qayta urinib ko'ring.");
    return { ok: true, id: data.id };
  }

  const { data: created, error } = await client
    .from("appointments")
    .insert({ ...row, business_id: businessId, created_by: userId })
    .select("id")
    .single();
  if (error) throw conflictError(error);

  const appointmentId = created?.id ?? null;
  if (appointmentId) {
    const { sendAppointmentCardById } = await import("./telegram-appointments.server");
    await sendAppointmentCardById(businessId, appointmentId, input.cardSource ?? "CRM — qabulxona");
  }

  return { ok: true, id: appointmentId };
}
