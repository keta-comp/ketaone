import { createServerFn } from "@tanstack/react-start";
import type { DbClient } from "./pg-rest.server";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { requirePermission } from "./guards.server";
import { readDepositReceipt } from "./deposit-collection.server";
import { DEPOSIT_METHODS, DEPOSIT_TYPES, depositFor, depositState } from "@/lib/deposit";
import {
  DEFAULT_BUSINESS_TZ,
  APPOINTMENT_STATUSES,
  BOOKED_STATUSES,
  appointmentEnd,
  dayWindows,
  fitsInWindows,
  isWithinTimeOff,
  isoWeekdayOf,
  slotInstant,
  zonedParts,
} from "./booking";
import { businessWorkWindows } from "./work-hours.server";
import { requireBusinessId } from "./tenant.server";

type Client = DbClient;

/** Bo'sh vaqt kartochkalarining qadami — ommaviy bron bilan bir xil (30 daqiqa). */
const STEP_MINUTES = 30;

/** Booking is open to every workspace member; RLS keeps rows tenant-scoped. */
async function requireBookingBusiness(supabase: Client): Promise<string> {
  return requireBusinessId(supabase);
}

/**
 * Tanlangan obyektlar shu biznesniki — tekshiriladi. RLS begona qatorni ko'rsatmaydi,
 * lekin o'z qatorimizga begona `id` yozishga to'sqinlik qilmaydi: natijada narxi
 * bo'lmagan qabul yoki chet biznesning mijoziga bog'lanib qolgan yozuv chiqadi.
 */
async function assertOwnRecord(
  supabase: Client,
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
async function assertEmployeeAvailable(
  supabase: Client,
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
async function assertSlotFree(
  supabase: Client,
  businessId: string,
  candidate: { id?: string | undefined; employeeId: string | null; startsAt: string; endsAt: string },
): Promise<void> {
  let query = supabase
    .from("appointments")
    .select("id, starts_at, ends_at, service_name, employees:employee_id(full_name), customers:customer_id(full_name)")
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

/* -------------------------------- services ------------------------------- */

export const listServices = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ includeInactive: z.boolean().optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireBookingBusiness(context.supabase);
    let query = context.supabase.from("services").select("*").order("name", { ascending: true });
    if (!data.includeInactive) query = query.eq("is_active", true);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

export const saveService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().optional(),
        name: z.string().trim().min(1).max(120),
        duration_minutes: z.number().int().positive().max(1440),
        price: z.number().nonnegative(),
        is_active: z.boolean().optional(),
        category: z.string().trim().max(80).optional(),
        deposit_type: z.enum(DEPOSIT_TYPES).optional(),
        deposit_value: z.number().nonnegative().max(1_000_000_000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "catalog.manage",
      "Katalogni faqat egasi, admin yoki menejer boshqaradi.",
    );
    // Kategoriya yuborilmagani saqlanadi: «faol» tugmasi va depozit katakchasi
    // butun qatorni yangilaydi, ular bosilganda guruh nomi o'chib ketmasligi kerak.
    const categoryPatch = data.category === undefined ? {} : { category: data.category };
    // Qoida yuborilmagani saqlanadi: ro'yxatdagi faqat "faol" tugmasi bosilganda
    // depozit sozlamasining o'chib ketmasligi shundan.
    let depositPatch: Record<string, unknown> = {};
    if (data.deposit_type) {
      const value = data.deposit_type === "none" ? 0 : (data.deposit_value ?? 0);
      if (data.deposit_type === "percent" && value > 100) {
        throw new Error("Depozit foizi 100 dan oshmasligi kerak.");
      }
      depositPatch = { deposit_type: data.deposit_type, deposit_value: value };
    }
    const row = {
      name: data.name,
      duration_minutes: data.duration_minutes,
      price: data.price,
      ...categoryPatch,
      ...depositPatch,
    };
    if (data.id) {
      const patch = data.is_active === undefined ? row : { ...row, is_active: data.is_active };
      const { error } = await context.supabase.from("services").update(patch).eq("id", data.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await context.supabase.from("services").insert({
        ...row,
        is_active: data.is_active ?? true,
        business_id: businessId,
        created_by: context.userId,
      });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const deleteService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requirePermission(
      context.supabase,
      "catalog.manage",
      "Katalogni faqat egasi, admin yoki menejer boshqaradi.",
    );
    const { error } = await context.supabase.from("services").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/* ------------------------------ appointments ----------------------------- */

const APPOINTMENT_SELECT =
  "*, services(id, name, duration_minutes, price), customers(id, full_name, phone), employees:employee_id(id, full_name), branches(id, name)";

export const listAppointments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        from: z.string().datetime().optional(),
        to: z.string().datetime().optional(),
        employeeId: z.string().optional(),
        branchId: z.string().optional(),
        status: z.enum(APPOINTMENT_STATUSES).optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    await requireBookingBusiness(context.supabase);
    let query = context.supabase
      .from("appointments")
      .select(APPOINTMENT_SELECT)
      .order("starts_at", { ascending: true })
      .limit(500);
    if (data.from) query = query.gte("starts_at", data.from);
    if (data.to) query = query.lt("starts_at", data.to);
    if (data.employeeId) query = query.eq("employee_id", data.employeeId);
    if (data.branchId && data.branchId !== "all") query = query.eq("branch_id", data.branchId);
    if (data.status) query = query.eq("status", data.status);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/**
 * Bo'sh vaqtlar — qabul formasidan chiqmasdan tanlash uchun (mobilda vaqt terish
 * o'rniga kartochkani bosadi). Xodim tanlangan: shu xodimning ish oynasi, ta'tili va
 * band qabullari hisobga olinadi. Xodim tanlanmagan: band bo'lmagan har bir xodimning
 * vaqti nom bilan qaytadi, xodim umuman bo'lmasa — biriktirilmagan slotlar.
 *
 * Ommaviy bron saifagi `getPublicSlots` bilan bir xil hisob-kitob (booking.ts), shuning
 * uchun qabulxona bilan mijozning ko'rayotgan bo'sh vaqtlari bir xil.
 */
export const listFreeSlots = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        service_id: z.string().nullable().optional(),
        employee_id: z.string().nullable().optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requireBookingBusiness(context.supabase);

    const durationQuery = data.service_id
      ? context.supabase
          .from("services")
          .select("id, duration_minutes")
          .eq("business_id", businessId)
          .eq("id", data.service_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null });
    const [serviceResult, employeesResult] = await Promise.all([
      durationQuery,
      context.supabase
        .from("employees")
        .select("id, full_name")
        .eq("business_id", businessId)
        .eq("is_active", true)
        .order("full_name", { ascending: true }),
    ]);
    if (serviceResult.error) throw new Error(serviceResult.error.message);
    const duration = Number(serviceResult.data?.duration_minutes ?? 0) || 60;

    const allEmployees = ((employeesResult.data ?? []) as Array<{ id: string; full_name: string | null }>).map(
      (row) => ({ id: row.id, full_name: row.full_name || "Xodim" }),
    );
    const scoped = data.employee_id
      ? allEmployees.filter((employee) => employee.id === data.employee_id)
      : allEmployees;
    if (data.employee_id && scoped.length === 0) throw new Error("Xodim topilmadi — ro'yxatdan qayta tanlang.");

    const weekday = isoWeekdayOf(data.date);
    const dayStart = slotInstant(data.date, 0);
    const dayEnd = slotInstant(data.date, 24 * 60);
    const nowIso = new Date().toISOString();

    const [{ data: scheduleRows }, { data: timeOffRows }, { data: bookedRows }] = await Promise.all([
      context.supabase
        .from("work_schedules")
        .select("employee_id, weekday, start_time, end_time, break_start, break_end")
        .eq("business_id", businessId)
        .eq("weekday", weekday),
      context.supabase
        .from("time_off")
        .select("employee_id, starts_at, ends_at")
        .eq("business_id", businessId)
        .lt("starts_at", dayEnd)
        .gt("ends_at", dayStart),
      context.supabase
        .from("appointments")
        .select("employee_id, starts_at, ends_at, status")
        .eq("business_id", businessId)
        .in("status", [...BOOKED_STATUSES])
        .lt("starts_at", dayEnd)
        .gt("ends_at", dayStart),
    ]);

    const bookedFor = (employeeId: string | null) =>
      (bookedRows ?? []).filter((row) => (row.employee_id ?? null) === employeeId);

    // Ish grafigi sozlanmagan xodimlar va xodimsiz bizneslar uchun umumiy oyna.
    const fallbackWindows = await businessWorkWindows(context.supabase, businessId);

    const slots: Array<{ starts_at: string; ends_at: string; employee_id: string; employee_name: string }> = [];
    const push = (minutes: number, employeeId: string, employeeName: string) => {
      const startsAt = slotInstant(data.date, minutes);
      if (startsAt <= nowIso) return;
      const endsAt = appointmentEnd(startsAt, duration);
      if (overlapsAny(startsAt, endsAt, bookedFor(employeeId || null))) return;
      slots.push({ starts_at: startsAt, ends_at: endsAt, employee_id: employeeId, employee_name: employeeName });
    };

    if (scoped.length === 0) {
      // Xodimsiz biznes (klub, kichik ustaxona): biriktirilmagan slotlar taklif qilinadi.
      for (const win of fallbackWindows) {
        for (let minutes = win.start; minutes + duration <= win.end; minutes += STEP_MINUTES) {
          push(minutes, "", "");
        }
      }
    }

    for (const employee of scoped) {
      const offs = (timeOffRows ?? []).filter((row) => row.employee_id === employee.id);
      if (offs.length > 0 && isWithinTimeOff(dayStart, dayEnd, offs)) continue;
      const rows = (scheduleRows ?? []).filter((row) => row.employee_id === employee.id);
      const windows = rows.length > 0 ? dayWindows(rows) : fallbackWindows;
      for (const win of windows) {
        for (let minutes = win.start; minutes + duration <= win.end; minutes += STEP_MINUTES) {
          if (!fitsInWindows(minutes, duration, windows)) continue;
          push(minutes, employee.id, employee.full_name);
        }
      }
    }

    slots.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    return { slots: slots.slice(0, 40), durationMinutes: duration, hasStaff: allEmployees.length > 0 };
  });

function overlapsAny(startsAt: string, endsAt: string, rows: Array<{ starts_at: string; ends_at: string }>): boolean {
  return rows.some((row) => new Date(startsAt) < new Date(row.ends_at) && new Date(row.starts_at) < new Date(endsAt));
}

export const saveAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().optional(),
        service_id: z.string().nullable().optional(),
        customer_id: z.string().nullable().optional(),
        employee_id: z.string().nullable().optional(),
        branch_id: z.string().nullable().optional(),
        starts_at: z.string().datetime(),
        duration_minutes: z.number().int().positive().max(1440).optional(),
        note: z.string().max(500).optional(),
        status: z.enum(APPOINTMENT_STATUSES).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "appointments.manage",
      "Qabullarni faqat qabul xodimi, menejer, admin yoki egasi boshqaradi.",
    );

    let duration = data.duration_minutes;
    let snapshot: { name: string; price: number; duration_minutes: number } | null = null;
    let depositRule: { deposit_type: string; deposit_value: number } | null = null;
    if (data.service_id) {
      const { data: service, error } = await context.supabase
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
      if (id) await assertOwnRecord(context.supabase, businessId, table, id, label);
    }

    if (data.employee_id) {
      await assertEmployeeAvailable(
        context.supabase,
        data.employee_id,
        data.starts_at,
        endsAt,
        duration,
      );
    }

    await assertSlotFree(context.supabase, businessId, {
      id: data.id,
      employeeId: data.employee_id ?? null,
      startsAt: data.starts_at,
      endsAt,
    });

    // Depozit snapshoti xizmat qoidasidan hisoblanadi. To'langan depoziti bo'lgan
    // qabul tahrirlansa summa o'zgarmaydi — mijozga aytilgan pul orqaga qaytarilmaydi.
    let depositAmount = depositFor(depositRule, snapshot?.price ?? null);
    if (data.id) {
      const { data: existing, error: existingError } = await context.supabase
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
      const { data: savedRow, error } = await context.supabase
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

    const { data: created, error } = await context.supabase
      .from("appointments")
      .insert({ ...row, business_id: businessId, created_by: context.userId })
      .select("id")
      .single();
    if (error) throw conflictError(error);

    const appointmentId = created?.id ?? null;
    if (appointmentId) {
      const { sendAppointmentCardById } = await import("./telegram-appointments.server");
      await sendAppointmentCardById(businessId, appointmentId, "CRM — qabulxona");
    }

    return { ok: true, id: appointmentId };
  });

export const setAppointmentStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string(), status: z.enum(APPOINTMENT_STATUSES) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "appointments.manage",
      "Qabullarni faqat qabul xodimi, menejer, admin yoki egasi boshqaradi.",
    );
    const { data: saved, error } = await context.supabase
      .from("appointments")
      .update({ status: data.status })
      .eq("id", data.id)
      .eq("business_id", businessId)
      .select("id")
      .maybeSingle();
    // 'bekor qilinggan' holat 'tasdiqlangan'ga qaytarilganda bandlik cheklovi
    // (23P01) o'qiladi — xabar tushunarli bo'lishi uchun conflictError ishlatiladi.
    if (error) throw conflictError(error);
    if (!saved) throw new Error("Qabul topilmadi — sahifani yangilab, qayta urinib ko'ring.");
    return { ok: true };
  });

export const deleteAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "appointments.manage",
      "Qabullarni faqat qabul xodimi, menejer, admin yoki egasi boshqaradi.",
    );
    const { data: removed, error } = await context.supabase
      .from("appointments")
      .delete()
      .eq("id", data.id)
      .eq("business_id", businessId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!removed || removed.length === 0) {
      throw new Error("Qabul topilmadi — sahifani yangilab, qayta urinib ko'ring.");
    }
    return { ok: true };
  });

/** Exclusion constraint appointments_no_double_booking fires as 23P01. */
function conflictError(error: { code?: string; message: string }): Error {
  if (error.code === "23P01") {
    return new Error("Bu xodim tanlangan vaqtda band — boshqa vaqt yoki xodim tanlang.");
  }
  return new Error(error.message);
}

/* -------------------------------- deposits -------------------------------- */

/**
 * Mijoz yuborgan avans skrinshotini ochish havolasi.
 *
 * Yo'l broning `data` jsonb'ida yotadi — qatorni RLS klienti o'qigani uchun
 * begona biznesning skrinshoti bu yerda ko'rinmaydi, faylning o'zi esa qisqa
 * muddatli imzolangan manzildan beriladi.
 */
export const getDepositReceiptUrl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    const businessId = await requirePermission(
      context.supabase,
      "appointments.manage",
      "Cheklarni faqat qabul xodimi, menejer, admin yoki egasi ko'radi.",
    );
    const { data: appointment, error } = await context.supabase
      .from("appointments")
      .select("data")
      .eq("id", data.id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    const receipt = readDepositReceipt((appointment as { data: unknown } | null)?.data);
    if (!receipt.path) throw new Error("Bu bron uchun skrinshot yuborilmagan.");
    const { signedDownloadUrl } = await import("./storage.server");
    return { url: await signedDownloadUrl("crm_attachments", receipt.path, 600) };
  });

/**
 * Depozitni qabul qilish: qabulda holat yoziladi, pul esa To'lovlar daftariga
 * tushadi. Takror yozib bo'lmaydi — avval qaytarish kerak.
 */
export const recordDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string(),
        method: z.enum(DEPOSIT_METHODS),
        amount: z.number().positive().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "appointments.manage",
      "Qabullarni faqat qabul xodimi, menejer, admin yoki egasi boshqaradi.",
    );
    const { data: appointment, error } = await context.supabase
      .from("appointments")
      .select("id, customer_id, service_name, deposit_amount, deposit_paid_at, deposit_refunded_at")
      .eq("id", data.id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!appointment) throw new Error("Qabul topilmadi.");

    const state = depositState(appointment);
    if (state === "none") throw new Error("Bu qabul uchun depozit belgilanmagan.");
    if (state === "paid") throw new Error("Depozit allaqachon qabul qilingan.");

    const required = Number(appointment.deposit_amount ?? 0) || 0;
    // Mijoz kamroq berdi — o'sha qabul qilingan pul yoziladi, talab qilingan summa emas.
    const amount = Math.round(data.amount && data.amount > 0 ? data.amount : required);
    const now = new Date().toISOString();
    const depositNote = `Depozit · ${appointment.service_name || "Qabul"}`;

    // Holat bir marta o'zgarishi kerak: ikki xodim bir zumda «qabul qilindi» bossa,
    // birinchisi qatorni band qiladi, ikkinchisi WHERE shartiga uchramaydi. Shunda
    // ikkinchi `payments` yozumi (ikki marta kirim) umuman paydo bo'lmaydi.
    const { data: claimed, error: updateError } = await context.supabase
      .from("appointments")
      .update({
        deposit_paid_at: now,
        deposit_paid_amount: amount,
        deposit_method: data.method,
        deposit_refunded_at: null,
      })
      .eq("id", appointment.id)
      .eq("business_id", businessId)
      .is("deposit_paid_at", null)
      .is("deposit_refunded_at", null)
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!claimed) throw new Error("Depozit allaqachon qabul qilingan — sahifani yangilang.");

    const { error: ledgerError } = await context.supabase.from("payments").insert({
      business_id: businessId,
      customer_id: appointment.customer_id ?? null,
      appointment_id: appointment.id,
      amount,
      method: data.method,
      status: "paid",
      paid_at: now,
      note: depositNote,
      created_by: context.userId,
    });
    if (ledgerError) {
      // Pul daftariga yozib bo'lmasa, band qilingan holatni orqaga qaytaramiz: aks
      // holda qabul «to'langan» ko'rinadi, lekin hisob-kitobda pul yo'q.
      await context.supabase
        .from("appointments")
        .update({
          deposit_paid_at: null,
          deposit_paid_amount: null,
          deposit_method: "",
          deposit_refunded_at: null,
        })
        .eq("id", appointment.id)
        .eq("business_id", businessId)
        .eq("deposit_paid_at", now)
        .eq("deposit_paid_amount", amount);
      throw new Error(ledgerError.message);
    }

    const { notifyCurrentBusiness } = await import("./telegram-notify.server");
    await notifyCurrentBusiness(
      context.supabase as never,
      "payment",
      `💰 <b>Depozit qabul qilindi</b> — ${amount.toLocaleString("ru-RU")} so’m\n${depositNote}`,
    );

    return { ok: true as const, amount };
  });

/**
 * Depozitni qaytarish (mijoz bekor qildi yoki xizmat bo'lmadi). Holat tozalanadi,
 * to'lov yozuvi esa "refunded" bo'ladi — pul daftaridan yo'qolmaydi, sababi ko'rinadi.
 */
export const refundDeposit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "finance.view",
      "Bu amal faqat moliyaga ruxsati bo'lgan xodimlar uchun.",
    );
    const { data: appointment, error } = await context.supabase
      .from("appointments")
      .select(
        "id, service_name, deposit_amount, deposit_paid_amount, deposit_paid_at, deposit_refunded_at, deposit_method",
      )
      .eq("id", data.id)
      .eq("business_id", businessId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (depositState(appointment) !== "paid") throw new Error("Qaytariladigan depozit yo'q.");

    const now = new Date().toISOString();
    // Qaytarish ham bir marta: «to'langan» holatdan chiqqan birinchi so'rov yutadi,
    // ikkinchisi qatorni topa olmaydi (ikki marta «qaytarildi» xabari chiqmaydi).
    const { data: claimed, error: updateError } = await context.supabase
      .from("appointments")
      .update({
        deposit_refunded_at: now,
        deposit_paid_at: null,
        deposit_paid_amount: null,
        deposit_method: "",
      })
      .eq("id", data.id)
      .eq("business_id", businessId)
      .not("deposit_paid_at", "is", null)
      .is("deposit_refunded_at", null)
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!claimed) throw new Error("Depozit allaqachon qaytarilgan — sahifani yangilang.");

    const { error: ledgerError, data: ledgerRows } = await context.supabase
      .from("payments")
      .update({
        status: "refunded",
        note: `Depozit qaytarildi · ${appointment?.service_name || "Qabul"}`,
      })
      .eq("business_id", businessId)
      .eq("appointment_id", data.id)
      .eq("status", "paid")
      .select("id");
    if (ledgerError) {
      await revertRefundClaim(context.supabase, appointment, businessId, now);
      throw new Error(ledgerError.message);
    }
    // Daftarida «to'langan» depozit yozuvi yo'q (masalan, oldin qaytarilgan) —
    // qabul holatini band qilib qoymaslik uchun orqaga qaytaramiz.
    if (!ledgerRows || ledgerRows.length === 0) {
      await revertRefundClaim(context.supabase, appointment, businessId, now);
      throw new Error("Depozit allaqachon qaytarilgan — sahifani yangilab, qayta urinib ko'ring.");
    }

    return { ok: true as const };
  });

/**
 * Qaytarish muvaffaqiyatsiz tugasa depozit holatini avvalgiga qaytaramiz: aks
 * holda qabul «qaytarilgan» ko'rinadi, lekin daftarda pul 'paid' bo'lib qoladi.
 */
async function revertRefundClaim(
  supabase: Client,
  appointment: {
    id: string;
    deposit_paid_at?: string | null;
    deposit_paid_amount?: unknown;
    deposit_method?: unknown;
  },
  businessId: string,
  claimedAt: string,
) {
  await supabase
    .from("appointments")
    .update({
      deposit_refunded_at: null,
      deposit_paid_at: appointment.deposit_paid_at ?? null,
      deposit_paid_amount: Number(appointment.deposit_paid_amount ?? 0) || 0,
      deposit_method: String(appointment.deposit_method ?? ""),
    })
    .eq("id", appointment.id)
    .eq("business_id", businessId)
    .eq("deposit_refunded_at", claimedAt);
}

/* ------------------------------ kpi summary ------------------------------ */

export const getBookingSummary = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireBookingBusiness(context.supabase);
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");

    // Period bounds in the business timezone (Asia/Tashkent), matching booking rules.
    const zonedNoon = new Date(now.toLocaleString("en-US", { timeZone: DEFAULT_BUSINESS_TZ }));
    const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const todayIso = isoDay(zonedNoon);
    const weekday = zonedNoon.getDay() === 0 ? 7 : zonedNoon.getDay();
    const weekStart = new Date(zonedNoon);
    weekStart.setDate(weekStart.getDate() - (weekday - 1));
    const monthStart = new Date(zonedNoon.getFullYear(), zonedNoon.getMonth(), 1);

    const from = (dayIso: string) => new Date(`${dayIso}T00:00:00`).toISOString();
    const todayFrom = from(todayIso);
    const todayTo = new Date(`${todayIso}T00:00:00`);
    todayTo.setDate(todayTo.getDate() + 1);
    const weekTo = new Date(weekStart);
    weekTo.setDate(weekTo.getDate() + 7);
    const monthTo = new Date(monthStart);
    monthTo.setMonth(monthTo.getMonth() + 1);

    const [{ data: monthRows, error }, { data: upcomingRows, error: upError }] = await Promise.all([
      context.supabase
        .from("appointments")
        .select(
          "id, starts_at, status, price, customers:customer_id(id, full_name), employees:employee_id(id, full_name)",
        )
        .gte("starts_at", from(isoDay(monthStart)))
        .order("starts_at", { ascending: true })
        .limit(1000),
      context.supabase
        .from("appointments")
        .select(
          "id, starts_at, ends_at, status, service_name, price, customers:customer_id(id, full_name, phone), employees:employee_id(id, full_name)",
        )
        .gte("starts_at", now.toISOString())
        .order("starts_at", { ascending: true })
        .limit(40),
    ]);
    if (error) throw new Error(error.message);
    if (upError) throw new Error(upError.message);

    const rows = monthRows ?? [];
    const held = (row: { status: string }) => row.status !== "cancelled";
    const inRange = (row: { starts_at: string }, lo: string, hi: string) =>
      row.starts_at >= lo && row.starts_at < hi;

    const upcoming = (upcomingRows ?? [])
      .filter((row) => BOOKED_STATUSES.has(row.status as never))
      .slice(0, 5);

    const todayRows = rows.filter((row) => held(row) && inRange(row, todayFrom, todayTo.toISOString()));
    // Bugungi bemorlar — bir bemorning kun ichida ikki qabuli ikki kishi emas, bittadir.
    const todayPatients = new Set(
      todayRows.map((row) => (row.customers as { id?: string } | null)?.id).filter(Boolean),
    ).size;

    // Shifokorlar faoliyati (shu oy): qabul soni, davom etgan bemorlar va yopilgan tushum.
    const activity = new Map<
      string,
      { id: string; name: string; visits: number; patients: Set<string>; revenue: number }
    >();
    for (const row of rows) {
      if (!held(row)) continue;
      const employee = row.employees as { id?: string; full_name?: string | null } | null;
      if (!employee?.id) continue;
      const entry =
        activity.get(employee.id) ??
        { id: employee.id, name: employee.full_name || "Xodim", visits: 0, patients: new Set<string>(), revenue: 0 };
      entry.visits += 1;
      const patientId = (row.customers as { id?: string } | null)?.id;
      if (patientId) entry.patients.add(patientId);
      if (row.status === "completed") entry.revenue += Number(row.price ?? 0);
      activity.set(employee.id, entry);
    }
    const byEmployee = [...activity.values()]
      .map((entry) => ({
        id: entry.id,
        name: entry.name,
        visits: entry.visits,
        patients: entry.patients.size,
        revenue: entry.revenue,
      }))
      .sort((a, b) => b.revenue - a.revenue || b.visits - a.visits || a.name.localeCompare(b.name));

    return {
      todayCount: todayRows.length,
      todayPatients,
      weekCount: rows.filter(
        (row) => held(row) && inRange(row, from(isoDay(weekStart)), weekTo.toISOString()),
      ).length,
      monthCount: rows.filter(held).length,
      pendingConfirm: rows.filter((row) => row.status === "new").length,
      cancelledMonth: rows.filter((row) => row.status === "cancelled").length,
      noShowMonth: rows.filter((row) => row.status === "no_show").length,
      revenueMonth: rows
        .filter((row) => row.status === "completed")
        .reduce((sum, row) => sum + Number(row.price ?? 0), 0),
      byEmployee,
      upcoming,
    };
  });
