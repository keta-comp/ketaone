import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { supabaseAdmin } from "@/lib/platform.server";
import { depositFor } from "./deposit";
import { resolvePresetId, PRESETS } from "./presets";
import { can, type MemberRole } from "./roles";
import { requireBusinessId } from "./tenant.server";
import { canonicalPhone, phoneCore, phoneVariants } from "./phone";
import {
  BOOKED_STATUSES,
  BUSINESS_TZ_OFFSET_MINUTES,
  appointmentEnd,
  dayWindows,
  fitsInWindows,
  isWithinTimeOff,
  isoWeekdayOf,
  overlaps,
  pickRelevantAppointment,
  slotInstant,
  timeToMinutes,
  windowRangeLabel,
  type AppointmentStatus,
  type WorkWindow,
} from "./booking";

/**
 * Public booking (brief 5.3). These server functions run WITHOUT user auth: they
 * read/write through the service-role client and expose only the minimum fields of
 * one business identified by its booking slug. Availability is always re-checked
 * server-side at insert time, and the DB exclusion constraint is the final guard.
 */

async function resolveBusiness(slug: string): Promise<{ id: string; name: string }> {
  const { data: business } = await supabaseAdmin
    .from("businesses")
    .select("id, name, booking_enabled, status")
    .eq("booking_slug", slug)
    .maybeSingle();
  if (!business || !business.booking_enabled || business.status !== "active") {
    throw new Error("Bu biznes uchun onlayn qabul mavjud emas.");
  }
  return { id: business.id, name: business.name };
}

/** Slot arithmetic lives in booking.ts — the dashboard form must offer the same instants. */
const isoWeekday = isoWeekdayOf;
const localSlotIso = slotInstant;

type PublicEmployee = { id: string; full_name: string; position: string };

/**
 * Ish oynasi — soatlar presetdan olinadi. Klub 12:00–23:00 ochsa, 09:00–18:00
 * taklif qilish mijozga bo'sh bo'lmagan vaqtni ko'rsatadi (dashboard ham shu
 * qoidadan foydalanadi).
 */
async function presetWindows(businessId: string): Promise<WorkWindow[]> {
  const { data: config } = await supabaseAdmin
    .from("crm_configs")
    .select("industry, config")
    .eq("business_id", businessId)
    .maybeSingle();
  const preset =
    PRESETS[
      resolvePresetId(
        (config as { industry?: string } | null)?.industry,
        (config?.config as { presetId?: string } | null)?.presetId,
      )
    ] ?? undefined;
  const start = timeToMinutes(preset?.defaults.workStart ?? "09:00");
  const end = timeToMinutes(preset?.defaults.workEnd ?? "18:00");
  return end > start ? [{ start, end }] : [{ start: 9 * 60, end: 18 * 60 }];
}

/**
 * Eng yaqin brongacha bo'lgan daqiqa. Migratsiya hali qo'llanilmagan bazada
 * `null` qaytadi — sozlama maydoni shunda ko'rsatilmaydi, bron esa eskichacha
 * darhol ochiq qoladi (0).
 */
async function readLeadMinutes(businessId: string): Promise<number | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from("businesses")
      .select("booking_lead_minutes")
      .eq("id", businessId)
      .maybeSingle();
    if (error) return null;
    const minutes = Number(data?.booking_lead_minutes ?? 0);
    if (!Number.isFinite(minutes) || minutes < 0) return null;
    return Math.min(24 * 60, Math.round(minutes));
  } catch {
    return null;
  }
}

async function bookingLeadMinutes(businessId: string): Promise<number> {
  return (await readLeadMinutes(businessId)) ?? 0;
}

async function loadBookingContext(businessId: string, serviceId: string) {
  const serviceQuery = supabaseAdmin
    .from("services")
    .select("id, name, duration_minutes, price, deposit_type, deposit_value")
    .eq("id", serviceId)
    .eq("business_id", businessId)
    .eq("is_active", true)
    .maybeSingle();
  const [serviceResult, employeesResult, capsResult] = await Promise.all([
    serviceQuery,
    supabaseAdmin.from("employees").select("id, full_name, position").eq("business_id", businessId).eq("is_active", true),
    supabaseAdmin.from("employee_services").select("employee_id, service_id").eq("business_id", businessId),
  ]);
  const service = serviceResult.data;
  if (!service) throw new Error("Xizmat topilmadi yoki mavjud emas.");
  const employees = ((employeesResult.data ?? []) as PublicEmployee[]).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    position: row.position ?? "",
  }));
  const capabilityRows = capsResult.data ?? [];
  const capable = new Set(capabilityRows.map((row) => row.employee_id));
  const eligible =
    employees.length === 0 || capable.size === 0
      ? employees
      : employees.filter((employee) =>
          capabilityRows.some((row) => row.employee_id === employee.id && row.service_id === serviceId),
        );
  return { service, employees: eligible };
}

/**
 * Sahifa sarlavhasi uchun minimal ma'lumot: brauzer va Instagram link kartochkasi
 * biznes nomini ko'radi. To'liq sahifa ma'lumoti `getPublicBookingPage`da.
 */
export const getPublicBookingMeta = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().min(3).max(40) }).parse(input))
  .handler(async ({ data }) => {
    try {
      const business = await resolveBusiness(data.slug);
      return { name: business.name };
    } catch {
      return { name: "" };
    }
  });

export const getPublicBookingPage = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().min(3).max(40) }).parse(input))
  .handler(async ({ data }) => {
    // Never leak infrastructure details on a public page.
    try {
      const business = await resolveBusiness(data.slug);
      const [{ data: services }, { data: employees }, { data: settings }, { data: crmConfig }] =
        await Promise.all([
        supabaseAdmin
          .from("services")
          .select("id, name, duration_minutes, price, deposit_type, deposit_value")
          .eq("business_id", business.id)
          .eq("is_active", true)
          .order("name", { ascending: true }),
        supabaseAdmin
          .from("employees")
          .select("id, full_name, position")
          .eq("business_id", business.id)
          .eq("is_active", true)
          .order("full_name", { ascending: true }),
        supabaseAdmin
          .from("business_settings")
          .select("phone, logo_path, working_hours")
          .eq("business_id", business.id)
          .maybeSingle(),
        // Klubda xizmat katalogi «Qurilma va stollar» — ommaviy sahifa shu nomni ko'rsatishi uchun soha kerak.
        supabaseAdmin
          .from("crm_configs")
          .select("industry, config")
          .eq("business_id", business.id)
          .maybeSingle(),
      ]);
      const { signedDownloadUrl } = await import("./storage.server");
      return {
        businessName: business.name,
        // Ommaviy sahifa klubda katalogni «Qurilma va stollar» deb atashi uchun preset yetarli.
        presetId: resolvePresetId(
          crmConfig?.industry,
          (crmConfig?.config as { presetId?: string } | null)?.presetId,
        ),
        phone: settings?.phone ?? "",
        workingHours: settings?.working_hours ?? "",
        logoUrl: settings?.logo_path ? await signedDownloadUrl("branding", settings.logo_path, 3600) : "",
        services: services ?? [],
        employees: ((employees ?? []) as Array<{ id: string; full_name: string; position: string | null }>).map(
          (row) => ({ id: row.id, full_name: row.full_name, position: row.position ?? "" }),
        ),
      };
    } catch {
      throw new Error("Bu biznes uchun onlayn qabul mavjud emas.");
    }
  });

export const getPublicSlots = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z
      .object({
        slug: z.string().min(3).max(40),
        serviceId: z.string(),
        employeeId: z.string().optional(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const business = await resolveBusiness(data.slug);
    const { service, employees } = await loadBookingContext(business.id, data.serviceId);
    const scoped = data.employeeId ? employees.filter((employee) => employee.id === data.employeeId) : employees;
    if (data.employeeId && scoped.length === 0) throw new Error("Xodim topilmadi.");

    const dayStart = `${data.date}T00:00:00Z`;
    const dayEndIso = localSlotIso(data.date, 24 * 60);
    // Mijoz "hozir"dan 5 daqiqa keyiniga ham yozilmasligi uchun chegara sozlamadagi
    // daqiqaga suriladi; sozlanmagan biznesda bu aynan hozirgi vaqt.
    const leadMinutes = await bookingLeadMinutes(business.id);
    const nowIso = new Date(Date.now() + leadMinutes * 60_000).toISOString();
    const weekday = isoWeekday(data.date);

    const [{ data: scheduleRows }, { data: timeOffRows }, { data: appointmentRows }, presetWorkWindows] =
      await Promise.all([
      supabaseAdmin
        .from("work_schedules")
        .select("employee_id, weekday, start_time, end_time, break_start, break_end")
        .eq("business_id", business.id)
        .eq("weekday", weekday),
      supabaseAdmin
        .from("time_off")
        .select("employee_id, starts_at, ends_at")
        .eq("business_id", business.id)
        .lt("starts_at", dayEndIso)
        .gt("ends_at", localSlotIso(data.date, 0)),
      supabaseAdmin
        .from("appointments")
        .select("employee_id, starts_at, ends_at, status, duration_minutes")
        .eq("business_id", business.id)
        .lt("starts_at", dayEndIso)
        .gte("ends_at", dayStart),
      presetWindows(business.id),
    ]);

    const slots: Array<{ starts_at: string; ends_at: string; employee_id: string; employee_name: string }> = [];
    // Sahifadagi ish vaqti shu oynalardan chiqadi: sozlamadagi matn erkin yozilgan
    // bo'lib, haqiqiy bandlik bilan zid keladi (mijoz 18:00 deyilgan joyda 19:30 ko'radi).
    const usedWindows: WorkWindow[] = [];
    if (scoped.length === 0) {
      // Business without staff (or none capable): offer default-window slots, unassigned.
      usedWindows.push(...presetWorkWindows);
      const bookedUnassigned = (appointmentRows ?? []).filter(
        (row) =>
          !row.employee_id &&
          BOOKED_STATUSES.has(row.status as AppointmentStatus) &&
          Number(row.duration_minutes ?? 0) > 0,
      );
      for (const win of presetWorkWindows) {
        for (
          let minutes = win.start;
          minutes + service.duration_minutes <= win.end;
          minutes += 30
        ) {
          const startsAt = localSlotIso(data.date, minutes);
          const endsAt = appointmentEnd(startsAt, service.duration_minutes);
          if (startsAt <= nowIso) continue;
          if (overlapsAny(startsAt, endsAt, bookedUnassigned)) continue;
          slots.push({ starts_at: startsAt, ends_at: endsAt, employee_id: "", employee_name: "" });
        }
      }
    }
    for (const employee of scoped) {
      const offs = (timeOffRows ?? []).filter((row) => row.employee_id === employee.id);
      if (offs.length > 0 && isWithinTimeOff(localSlotIso(data.date, 0), dayEndIso, offs)) continue;
      const booked = (appointmentRows ?? []).filter(
        (row) =>
          row.employee_id === employee.id && BOOKED_STATUSES.has(row.status as AppointmentStatus),
      );
      const employeeSchedule = (scheduleRows ?? []).filter((row) => row.employee_id === employee.id);
      // Jadval sozlanmagan xodim — biznesning ish tartibi (preset soatlari).
      const windows = employeeSchedule.length > 0 ? dayWindows(employeeSchedule) : presetWorkWindows;
      usedWindows.push(...windows);

      for (const win of windows) {
        for (let minutes = win.start; minutes + service.duration_minutes <= win.end; minutes += 30) {
          const startsAt = localSlotIso(data.date, minutes);
          const endsAt = appointmentEnd(startsAt, service.duration_minutes);
          if (startsAt <= nowIso) continue;
          if (!fitsInWindows(minutes, service.duration_minutes, windows)) continue;
          if (overlapsAny(startsAt, endsAt, booked)) continue;
          slots.push({ starts_at: startsAt, ends_at: endsAt, employee_id: employee.id, employee_name: employee.full_name });
        }
      }
    }

    slots.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    return {
      slots: slots.slice(0, 60),
      durationMinutes: service.duration_minutes,
      workWindow: windowRangeLabel(usedWindows),
    };
  });

function overlapsAny(
  startsAt: string,
  endsAt: string,
  rows: Array<{ starts_at: string; ends_at: string }>,
): boolean {
  return rows.some((row) => overlaps(startsAt, endsAt, row.starts_at, row.ends_at));
}

export const createPublicBooking = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        slug: z.string().min(3).max(40),
        serviceId: z.string(),
        employeeId: z.string().optional(),
        starts_at: z.string().datetime(),
        full_name: z.string().trim().min(2).max(120),
        phone: z
          .string()
          .trim()
          .regex(/^[+\d][\d\s()-]{6,19}$/, "Telefon raqami noto'g'ri."),
        note: z.string().max(500).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const business = await resolveBusiness(data.slug);
    const phone = phoneCore(data.phone);

    // Spam throttle: max 5 requests per phone per business per hour.
    const { count } = await supabaseAdmin
      .from("booking_requests")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("phone", phone)
      .gte("created_at", new Date(Date.now() - 60 * 60_000).toISOString());
    if ((count ?? 0) >= 5) {
      throw new Error("Juda ko'p so'rov yuborildi — bir soatdan so'ng qayta urinib ko'ring.");
    }
    await supabaseAdmin.from("booking_requests").insert({ business_id: business.id, phone });

    const { service, employees } = await loadBookingContext(business.id, data.serviceId);
    const endsAt = appointmentEnd(data.starts_at, service.duration_minutes);
    // Saytdagi chegara saqlashda ham tekshiriladi: ochiq qolgan eski sahifa orqali
    // "hozirga" bron tushmasin.
    const leadMinutes = await bookingLeadMinutes(business.id);
    if (leadMinutes > 0 && Date.parse(data.starts_at) < Date.now() + leadMinutes * 60_000) {
      throw new Error(`Bu vaqt juda yaqin — kamida ${leadMinutes} daqiqa oldin yozilish kerak.`);
    }
    // Mijoz saytda ko'rgan summa qabulga snapshot bo'lib yoziladi — keyinchalik
    // xizmat qoidasi o'zgarsa ham undan so'raladigan depozit barqaror qoladi.
    const depositAmount = depositFor(service, Number(service.price));

    // Server-side re-check: pick the requested (or first free) employee whose
    // schedule, time off and existing bookings allow this slot.
    const dateIso = data.starts_at.slice(0, 10);
    const weekday = isoWeekday(dateIso);
    const candidates = data.employeeId ? employees.filter((employee) => employee.id === data.employeeId) : employees;
    if (data.employeeId && candidates.length === 0) throw new Error("Xodim topilmadi.");

    const [{ data: scheduleRows }, { data: timeOffRows }, { data: appointmentRows }, presetWorkWindows] =
      await Promise.all([
      supabaseAdmin.from("work_schedules").select("employee_id, start_time, end_time, break_start, break_end").eq("business_id", business.id).eq("weekday", weekday),
      supabaseAdmin
        .from("time_off")
        .select("employee_id, starts_at, ends_at")
        .eq("business_id", business.id)
        .lt("starts_at", endsAt)
        .gt("ends_at", data.starts_at),
      supabaseAdmin
        .from("appointments")
        .select("employee_id, starts_at, ends_at, status")
        .eq("business_id", business.id)
        .lt("starts_at", endsAt)
        .gt("ends_at", data.starts_at),
      presetWindows(business.id),
    ]);

    // Wall-clock minutes of the slot in the business timezone.
    const slotMinutes =
      (Date.parse(data.starts_at) - Date.parse(`${dateIso}T00:00:00Z`)) / 60_000 - BUSINESS_TZ_OFFSET_MINUTES;
    const bookedBy = new Map<string, Array<{ starts_at: string; ends_at: string }>>();
    for (const row of appointmentRows ?? []) {
      if (!row.employee_id || !BOOKED_STATUSES.has(row.status as AppointmentStatus)) continue;
      const list = bookedBy.get(row.employee_id) ?? [];
      list.push({ starts_at: row.starts_at, ends_at: row.ends_at });
      bookedBy.set(row.employee_id, list);
    }
    const offBy = new Map<string, Array<{ starts_at: string; ends_at: string }>>();
    for (const row of timeOffRows ?? []) {
      const list = offBy.get(row.employee_id) ?? [];
      list.push({ starts_at: row.starts_at, ends_at: row.ends_at });
      offBy.set(row.employee_id, list);
    }
    const scheduleBy = new Map<string, Array<{ start_time: string; end_time: string; break_start: string | null; break_end: string | null }>>();
    for (const row of scheduleRows ?? []) {
      const list = scheduleBy.get(row.employee_id) ?? [];
      list.push({ start_time: row.start_time, end_time: row.end_time, break_start: row.break_start, break_end: row.break_end });
      scheduleBy.set(row.employee_id, list);
    }

    const chosen =
      candidates.length === 0 && !data.employeeId
        ? null
        : candidates.find((employee) => {
            if ((offBy.get(employee.id) ?? []).length > 0) return false;
            const rows = scheduleBy.get(employee.id) ?? [];
            // Jadvali bo'lmagan xodim — biznesning ish tartibi; ikkalasida ham
            // saytdan tashqari vaqt band qilinmaydi.
            const windows = rows.length > 0 ? dayWindows(rows) : presetWorkWindows;
            if (!fitsInWindows(slotMinutes, service.duration_minutes, windows)) return false;
            return !overlapsAny(data.starts_at, endsAt, bookedBy.get(employee.id) ?? []);
          }) ?? null;
    if (data.employeeId && !chosen) throw new Error("Bu xodim tanlangan vaqtda band — boshqa vaqtni tanlang.");
    if (!data.employeeId && candidates.length === 0) {
      // Staff-less business: still guard against two customers booked at once.
      if (!fitsInWindows(slotMinutes, service.duration_minutes, presetWorkWindows)) {
        throw new Error("Bu vaqt ish tartibidan tashqarida — boshqa vaqtni tanlang.");
      }
      const unassignedBooked = (appointmentRows ?? []).filter(
        (row) => !row.employee_id && BOOKED_STATUSES.has(row.status as AppointmentStatus),
      );
      if (overlapsAny(data.starts_at, endsAt, unassignedBooked)) {
        throw new Error("Bu vaqt endi band — boshqa vaqtni tanlang.");
      }
    }

    // Customers store the number in whatever form it was typed, so every spelling of
    // this phone is matched before a new card is created.
    const phoneCanonical = canonicalPhone(data.phone);
    const { data: existingCustomer } = await supabaseAdmin
      .from("customers")
      .select("id")
      .eq("business_id", business.id)
      .in("phone", phoneVariants(data.phone))
      .limit(1)
      .maybeSingle();
    let customerId = existingCustomer?.id ?? null;
    if (!customerId) {
      const { data: created } = await supabaseAdmin
        .from("customers")
        .select("id")
        .insert({ business_id: business.id, phone: phoneCanonical, full_name: data.full_name })
        .single();
      customerId = created?.id ?? null;
    }

    const { data: createdAppointment, error } = await supabaseAdmin
      .from("appointments")
      .insert({
        business_id: business.id,
        service_id: service.id,
        service_name: service.name,
        price: Number(service.price),
        duration_minutes: service.duration_minutes,
        deposit_amount: depositAmount > 0 ? depositAmount : null,
        customer_id: customerId,
        employee_id: chosen?.id ?? null,
        branch_id: null,
        starts_at: data.starts_at,
        ends_at: endsAt,
        status: "new",
        note: data.note ? `Onlayn: ${data.note}` : "Onlayn bron",
      })
      .select("id")
      .maybeSingle();
    if (error) {
      if (error.code === "23P01") throw new Error("Bu vaqt endi band — boshqa vaqtni tanlang.");
      throw new Error(error.message);
    }
    const appointmentId = (createdAppointment as { id: string } | null)?.id ?? null;

    if (appointmentId) {
      try {
        const { sendBookingCard } = await import("./telegram-appointments.server");
        await sendBookingCard(business.id, {
          id: appointmentId,
          startsAt: data.starts_at,
          serviceName: service.name,
          employeeName: chosen?.full_name ?? null,
          customerName: data.full_name,
          customerPhone: phoneCanonical,
          source: "Onlayn qabul (sayt)",
        });
      } catch {
        // Notifications are best-effort and must never fail a booking.
      }
    }

    return {
      ok: true,
      starts_at: data.starts_at,
      ends_at: endsAt,
      employee_name: chosen?.full_name ?? "",
      deposit_amount: depositAmount,
    };
  });

export type PublicBookingStatus =
  | { found: false }
  | {
      found: true;
      service_name: string;
      starts_at: string;
      ends_at: string;
      status: string;
      employee_name: string;
      deposit_amount: number;
      is_upcoming: boolean;
    };

/**
 * Holat so'rovi bron emas: `booking_requests` spam-byudjetiga tegmaydi, shuning
 * uchun mijoz holatini qayta-qayta ko'rib chiqib hozirgi bronlarini yo'qotmaydi.
 * Bron kiritishda ishlatiladigan 5/soat limiti shu yerda qasddan ishlatilmaydi.
 */
const STATUS_WINDOW_MS = 10 * 60_000;
const STATUS_LIMIT = 10;
const statusHits = new Map<string, number[]>();

function statusLookupAllowed(key: string): boolean {
  const now = Date.now();
  const hits = (statusHits.get(key) ?? []).filter((at) => now - at < STATUS_WINDOW_MS);
  if (hits.length >= STATUS_LIMIT) return false;
  hits.push(now);
  statusHits.set(key, hits);
  if (statusHits.size > 5000) {
    for (const [entryKey, entryHits] of statusHits) {
      const alive = entryHits.filter((at) => now - at < STATUS_WINDOW_MS);
      if (alive.length === 0) statusHits.delete(entryKey);
      else statusHits.set(entryKey, alive);
    }
  }
  return true;
}

/**
 * Ommaviy javobda infratuzilma xatosi ko'rinmasligi kerak: `getPublicBookingPage`
 * ham shunday qiladi. Baza uzilsa ham tashqariga faqat umumiy xabar chiqadi.
 */
async function publicReadBusiness(slug: string): Promise<{ id: string; name: string }> {
  try {
    return await resolveBusiness(slug);
  } catch {
    throw new Error("Bu biznes uchun onlayn qabul mavjud emas.");
  }
}

export const getPublicBookingStatus = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z
      .object({
        slug: z.string().min(3).max(40),
        phone: z
          .string()
          .trim()
          .regex(/^[+\d][\d\s()-]{6,19}$/, "Telefon raqami noto'g'ri."),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<PublicBookingStatus> => {
    const business = await publicReadBusiness(data.slug);
    if (!statusLookupAllowed(`${business.id}:${phoneCore(data.phone)}`)) {
      throw new Error("Juda ko'p so'rov — birozdan so'ng qayta urinib ko'ring.");
    }

    // Limitdan o'tgan so'rovlar foydalanuvchiga ko'rinadigan xabar; baza uzilishi
    // esa umumiy xabarga o'raladi, shuning uchun so'rovlar shu blokning ichida.
    try {
      // Mijoz bitta raqamni turli ko'rinishda terigan bo'lishi mumkin — bron
      // yozuvlari customer_id orqali bog'langani uchun barcha variantlarni olamiz.
      const { data: customerRows } = await supabaseAdmin
        .from("customers")
        .select("id")
        .eq("business_id", business.id)
        .in("phone", phoneVariants(data.phone))
        .limit(20);
      const customerIds = (customerRows ?? []).map((row) => row.id);
      if (customerIds.length === 0) return { found: false };

      const { data: appointmentRows } = await supabaseAdmin
        .from("appointments")
        .select("starts_at, ends_at, service_name, employee_id, status, deposit_amount")
        .eq("business_id", business.id)
        .in("customer_id", customerIds)
        .order("starts_at", { ascending: false })
        .limit(50);
      const booking = pickRelevantAppointment(appointmentRows ?? [], Date.now());
      if (!booking) return { found: false };

      let employeeName = "";
      if (booking.employee_id) {
        const { data: employee } = await supabaseAdmin
          .from("employees")
          .select("full_name")
          .eq("business_id", business.id)
          .eq("id", booking.employee_id)
          .maybeSingle();
        employeeName = employee?.full_name ?? "";
      }

      // Ism, manzil va to'lov ma'lumoti qaytarilmaydi: faqat shu mijozning o'ziga
      // kerakli bo'lgan qabul ma'lumoti.
      return {
        found: true,
        service_name: booking.service_name ?? "",
        starts_at: booking.starts_at,
        ends_at: booking.ends_at,
        status: String(booking.status),
        employee_name: employeeName,
        deposit_amount: Number(booking.deposit_amount ?? 0),
        is_upcoming: Date.parse(booking.starts_at) >= Date.now(),
      };
    } catch {
      throw new Error("Bu biznes uchun onlayn qabul mavjud emas.");
    }
  });

/* ------------------------- owner-side booking link ------------------------- */

export const getMyBookingLink = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const businessId = await requireBusinessId(context.supabase);
    const { data: business, error } = await context.supabase
      .from("businesses")
      .select("name, booking_slug, booking_enabled, status")
      .eq("id", businessId)
      .single();
    if (error) throw new Error(error.message);
    let slug = business?.booking_slug ?? null;
    if (!slug) {
      slug = businessId.replace(/-/g, "").slice(0, 16);
      const { error: updateError } = await context.supabase
        .from("businesses")
        .update({ booking_slug: slug })
        .eq("id", businessId);
      if (updateError) throw new Error(updateError.message);
    }
    // Usta bo'lmasa mijoz tanlov qila olmaydi va bron hech kimga bog'lanmasdi —
    // egaga buni shu sahifada aytamiz.
    const { count: staffCount } = await context.supabase
      .from("employees")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId)
      .eq("is_active", true);
    const activeStaff = staffCount ?? 0;
    return {
      slug,
      enabled: business?.booking_enabled ?? false,
      businessName: business?.name ?? "",
      activeStaff,
      // `null` — migratsiya hali qo'llanilmagan: sozlama maydoni ko'rsatilmaydi.
      leadMinutes: await readLeadMinutes(businessId),
    };
  });

export const setBookingLeadMinutes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ minutes: z.number().int().min(0).max(24 * 60) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requireBusinessId(context.supabase);
    const { data: role, error } = await context.supabase.rpc("business_role", { _business_id: businessId });
    if (error) throw new Error(error.message);
    if (!can(role as MemberRole | null, "members.manage")) {
      throw new Error("Bron qoidalarini faqat egasi yoki admin o'zgartiradi.");
    }
    const { error: updateError } = await context.supabase
      .from("businesses")
      .update({ booking_lead_minutes: data.minutes })
      .eq("id", businessId);
    if (updateError) throw new Error(updateError.message);
    return { ok: true };
  });

export const setMyBookingEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ enabled: z.boolean() }).parse(input))
  .handler(async ({ data, context }) => {
    const businessId = await requireBusinessId(context.supabase);
    const { data: role, error } = await context.supabase.rpc("business_role", { _business_id: businessId });
    if (error) throw new Error(error.message);
    if (!can(role as MemberRole | null, "members.manage")) {
      throw new Error("Onlayn qabulni faqat egasi yoki admin yoqadi/o'chiradi.");
    }
    const { error: updateError } = await context.supabase
      .from("businesses")
      .update({ booking_enabled: data.enabled })
      .eq("id", businessId);
    if (updateError) throw new Error(updateError.message);
    return { ok: true };
  });
