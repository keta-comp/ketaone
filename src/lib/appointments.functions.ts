import { createServerFn } from "@tanstack/react-start";
import type { DbClient } from "./pg-rest.server";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { requirePermission } from "./guards.server";
import { readDepositReceipt } from "./deposit-collection.server";
import { recordDepositPayment, refundDepositPayment } from "./deposit-settlement.server";
import { DEPOSIT_METHODS, DEPOSIT_TYPES } from "@/lib/deposit";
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
} from "./booking";
import { conflictError, saveAppointmentRow } from "./appointments.server";
import { businessWorkWindows } from "./work-hours.server";
import { requireBusinessId } from "./tenant.server";

type Client = DbClient;

/** Bo'sh vaqt kartochkalarining qadami — ommaviy bron bilan bir xil (30 daqiqa). */
const STEP_MINUTES = 30;

/** Booking is open to every workspace member; RLS keeps rows tenant-scoped. */
async function requireBookingBusiness(supabase: Client): Promise<string> {
  return requireBusinessId(supabase);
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

    const allEmployees = (
      (employeesResult.data ?? []) as Array<{ id: string; full_name: string | null }>
    ).map((row) => ({ id: row.id, full_name: row.full_name || "Xodim" }));
    const scoped = data.employee_id
      ? allEmployees.filter((employee) => employee.id === data.employee_id)
      : allEmployees;
    if (data.employee_id && scoped.length === 0)
      throw new Error("Xodim topilmadi — ro'yxatdan qayta tanlang.");

    const weekday = isoWeekdayOf(data.date);
    const dayStart = slotInstant(data.date, 0);
    const dayEnd = slotInstant(data.date, 24 * 60);
    const nowIso = new Date().toISOString();

    const [{ data: scheduleRows }, { data: timeOffRows }, { data: bookedRows }] = await Promise.all(
      [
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
      ],
    );

    const bookedFor = (employeeId: string | null) =>
      (bookedRows ?? []).filter((row) => (row.employee_id ?? null) === employeeId);

    // Ish grafigi sozlanmagan xodimlar va xodimsiz bizneslar uchun umumiy oyna.
    const fallbackWindows = await businessWorkWindows(context.supabase, businessId);

    const slots: Array<{
      starts_at: string;
      ends_at: string;
      employee_id: string;
      employee_name: string;
    }> = [];
    const push = (minutes: number, employeeId: string, employeeName: string) => {
      const startsAt = slotInstant(data.date, minutes);
      if (startsAt <= nowIso) return;
      const endsAt = appointmentEnd(startsAt, duration);
      if (overlapsAny(startsAt, endsAt, bookedFor(employeeId || null))) return;
      slots.push({
        starts_at: startsAt,
        ends_at: endsAt,
        employee_id: employeeId,
        employee_name: employeeName,
      });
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
    return {
      slots: slots.slice(0, 40),
      durationMinutes: duration,
      hasStaff: allEmployees.length > 0,
    };
  });

function overlapsAny(
  startsAt: string,
  endsAt: string,
  rows: Array<{ starts_at: string; ends_at: string }>,
): boolean {
  return rows.some(
    (row) =>
      new Date(startsAt) < new Date(row.ends_at) && new Date(row.starts_at) < new Date(endsAt),
  );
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

    // Butun tekshiruv va yozish bitta yadroda: AI tasdiq kartochkasi ham shu
    // funksiyaning o'zidan foydalanadi (appointments.server.ts).
    return saveAppointmentRow({
      client: context.supabase,
      businessId,
      userId: context.userId,
      data,
      cardSource: "CRM — qabulxona",
    });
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
    const result = await recordDepositPayment({
      client: context.supabase,
      businessId,
      appointmentId: data.id,
      method: data.method,
      actorUserId: context.userId,
      amount: data.amount,
    });
    // Xabarlar saqlanadi: egasi «qabul qilindi» tugmasi nega ishlamaganini bilsin.
    if (result.status === "missing") throw new Error("Qabul topilmadi.");
    if (result.status === "no-deposit") throw new Error("Bu qabul uchun depozit belgilanmagan.");
    if (result.status === "already-paid") throw new Error("Depozit allaqachon qabul qilingan.");
    if (result.status === "race-lost")
      throw new Error("Depozit allaqachon qabul qilingan — sahifani yangilang.");

    const { notifyCurrentBusiness } = await import("./telegram-notify.server");
    await notifyCurrentBusiness(
      context.supabase as never,
      "payment",
      `💰 <b>Depozit qabul qilindi</b> — ${result.amount.toLocaleString("ru-RU")} so’m\n${result.note}`,
    );

    return { ok: true as const, amount: result.amount };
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
    const result = await refundDepositPayment({
      client: context.supabase,
      businessId,
      appointmentId: data.id,
    });
    if (result.status === "missing") throw new Error("Qabul topilmadi.");
    if (result.status === "not-paid") throw new Error("Qaytariladigan depozit yo'q.");
    if (result.status === "race-lost")
      throw new Error("Depozit allaqachon qaytarilgan — sahifani yangilang.");
    if (result.status === "no-ledger-row") {
      throw new Error("Depozit allaqachon qaytarilgan — sahifani yangilab, qayta urinib ko'ring.");
    }

    return { ok: true as const };
  });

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

    const todayRows = rows.filter(
      (row) => held(row) && inRange(row, todayFrom, todayTo.toISOString()),
    );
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
      const entry = activity.get(employee.id) ?? {
        id: employee.id,
        name: employee.full_name || "Xodim",
        visits: 0,
        patients: new Set<string>(),
        revenue: 0,
      };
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
