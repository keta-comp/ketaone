import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { supabaseAdmin } from "@/lib/platform.server";
import { avansFor, depositState } from "./deposit";
import {
  checkReceiptFile,
  cleanDepositLink,
  depositPaymentInfo,
  issueReceiptToken,
  readDepositCollection,
  readDepositReceipt,
  readStoredDepositCollection,
  receiptPath,
  receiptTokenMatches,
  withReceiptToken,
  withReceiptUpload,
  type DepositCollection,
  type DepositPaymentInfo,
} from "./deposit-collection.server";
import { resolvePresetId } from "./presets";
import { can, type MemberRole } from "./roles";
import { requireBusinessId } from "./tenant.server";
import { canonicalPhone, phoneCore, phoneVariants } from "./phone";
import { callerKey, rateLimited, resetHits } from "./rate-limit.server";
import { bookingDayWindows, businessWorkWindows } from "./work-hours.server";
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
  staffDayWindows,
  windowRangeLabel,
  type AppointmentStatus,
} from "./booking";

/**
 * Public booking (brief 5.3). These server functions run WITHOUT user auth: they
 * read/write through the service-role client and expose only the minimum fields of
 * one business identified by its booking slug. Availability is always re-checked
 * server-side at insert time, and the DB exclusion constraint is the final guard.
 */

/**
 * Slug mavjud emas yoki onlayn qabul yopilgan. Bu server xatosi emas — sahifaning
 * javobi: ommaviy sahifa uni darhol «topilmadi» paneliga aylantiradi, mijoz esa
 * cheksiz «Yuklanmoqda…»da qolmaydi.
 */
class BookingUnavailable extends Error {}

async function resolveBusiness(slug: string): Promise<{ id: string; name: string }> {
  const { data: business } = await supabaseAdmin
    .from("businesses")
    .select("id, name, booking_enabled, status")
    .eq("booking_slug", slug)
    .maybeSingle();
  if (!business || !business.booking_enabled || business.status !== "active") {
    throw new BookingUnavailable("Bu biznes uchun onlayn qabul mavjud emas.");
  }
  return { id: business.id, name: business.name };
}

/** Slot arithmetic lives in booking.ts — the dashboard form must offer the same instants. */
const isoWeekday = isoWeekdayOf;
const localSlotIso = slotInstant;

/**
 * Biznes soati bo'yicha bugun (Toshkent, UTC+5): ommaviy sahifa birinchi
 * bo'yalganda kunlik ish oynasini shu kundan oladi.
 */
function businessTodayIso(): string {
  return new Date(Date.now() - BUSINESS_TZ_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

type PublicEmployee = { id: string; full_name: string; position: string };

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
      return { name: business.name, available: true };
    } catch (error) {
      // «Bunday havola yo'q» — sarlavhaning holati, tizim xatosi emas. Shu
      // farq sahifani darhol «topilmadi» paneliga chiqaradi.
      if (error instanceof BookingUnavailable) return { name: "", available: false };
      throw new Error("Bu biznes uchun onlayn qabul mavjud emas.");
    }
  });

export const getPublicBookingPage = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().min(3).max(40) }).parse(input))
  .handler(async ({ data }) => {
    // Never leak infrastructure details on a public page.
    try {
      const business = await resolveBusiness(data.slug);
      const [{ data: services }, { data: employees }, { data: settings }, { data: crmConfig }, avans] =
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
          .select("phone, logo_path")
          .eq("business_id", business.id)
          .maybeSingle(),
        // Klubda xizmat katalogi «Qurilma va stollar» — ommaviy sahifa shu nomni ko'rsatishi uchun soha kerak.
        supabaseAdmin
          .from("crm_configs")
          .select("industry, config")
          .eq("business_id", business.id)
          .maybeSingle(),
        // Xizmatda depozit qoidasi bo'lmasa sahifa biznesning umumiy avans
        // summasini hisobga oladi. Ustunlar yo'q bazada «o'chiq» qaytadi.
        readDepositCollection(business.id),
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
        // Ish vaqti xom sozlama matni emas, slotlar bilan bir xil qoidadan
        // chiqqan oyna: sahifa yuklanishi davomida raqam o'zgarmaydi.
        workWindow: windowRangeLabel(await bookingDayWindows(supabaseAdmin, business.id, businessTodayIso())),
        logoUrl: settings?.logo_path ? await signedDownloadUrl("branding", settings.logo_path, 3600) : "",
        // Mijoz tanlov qilayotgan vaqtda qancha avans to'lashini bilishi uchun.
        // Karta raqami bu yerda yo'q — u faqat bron yaratilgandan keyin beriladi.
        depositEnabled: avans.enabled,
        depositAmount: avans.amount,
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

    const [{ data: scheduleRows }, { data: timeOffRows }, { data: appointmentRows }, workWindows] =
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
      businessWorkWindows(supabaseAdmin, business.id),
    ]);

    const slots: Array<{ starts_at: string; ends_at: string; employee_id: string; employee_name: string }> = [];
    // Sahifadagi ish vaqti shu oynalardan chiqadi: slotlar hisoblanmaydigan
    // vaqtni yozib qo'ymaslik uchun (mijoz 18:00 deyilgan joyda 19:30 ko'radi).
    // Bitta qoida (staffDayWindows) sahifaning birinchi bo'yalishida ham
    // ishlatiladi — shuning uchun raqam keyin o'zgarmaydi.
    const usedWindows = staffDayWindows(
      scoped,
      (scheduleRows ?? []) as Parameters<typeof staffDayWindows>[1],
      (timeOffRows ?? []) as Parameters<typeof staffDayWindows>[2],
      workWindows,
      localSlotIso(data.date, 0),
      dayEndIso,
    );
    if (scoped.length === 0) {
      // Business without staff (or none capable): offer default-window slots, unassigned.
      const bookedUnassigned = (appointmentRows ?? []).filter(
        (row) =>
          !row.employee_id &&
          BOOKED_STATUSES.has(row.status as AppointmentStatus) &&
          Number(row.duration_minutes ?? 0) > 0,
      );
      for (const win of workWindows) {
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
      // Jadval sozlanmagan xodim — biznesning ish vaqti (sozlama yoki preset).
      const windows = employeeSchedule.length > 0 ? dayWindows(employeeSchedule) : workWindows;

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

    // Spam chegarasi IKKI tomonlama: bitta telefon soatiga 5 urinishdan
    // oshmasin (mijoz internet uzilib qolsa takror bosib tiylab qolmasin) va
    // biznesning o'zi soatiga 200 urinishni yig'masin — raqamni almashtirib
    // bron yozish shu bilan to'xtaydi. Kichik salon uchun soatiga 200 urinish
    // erishib bo'lmaydigan son, avtomatik urinish uchun esa darvoza.
    const since = new Date(Date.now() - 60 * 60_000).toISOString();
    const [{ count: phoneAttempts }, { count: businessAttempts }] = await Promise.all([
      supabaseAdmin
        .from("booking_requests")
        .select("id", { count: "exact", head: true })
        .eq("business_id", business.id)
        .eq("phone", phone)
        .gte("created_at", since),
      supabaseAdmin
        .from("booking_requests")
        .select("id", { count: "exact", head: true })
        .eq("business_id", business.id)
        .gte("created_at", since),
    ]);
    if ((phoneAttempts ?? 0) >= 5 || (businessAttempts ?? 0) >= 200) {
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
    // Xizmatda qoida bo'lmasa biznesning umumiy avans summasi ishlatiladi, shuning
    // uchun sozlama bu yerda bir marta o'qiladi va pastda qayta ishlatiladi.
    const avans = await readDepositCollection(business.id);
    const depositAmount = avansFor(service, Number(service.price), avans);

    // Server-side re-check: pick the requested (or first free) employee whose
    // schedule, time off and existing bookings allow this slot.
    const dateIso = data.starts_at.slice(0, 10);
    const weekday = isoWeekday(dateIso);
    const candidates = data.employeeId ? employees.filter((employee) => employee.id === data.employeeId) : employees;
    if (data.employeeId && candidates.length === 0) throw new Error("Xodim topilmadi.");

    const [{ data: scheduleRows }, { data: timeOffRows }, { data: appointmentRows }, workWindows] =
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
      businessWorkWindows(supabaseAdmin, business.id),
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
            const windows = rows.length > 0 ? dayWindows(rows) : workWindows;
            if (!fitsInWindows(slotMinutes, service.duration_minutes, windows)) return false;
            return !overlapsAny(data.starts_at, endsAt, bookedBy.get(employee.id) ?? []);
          }) ?? null;
    if (data.employeeId && !chosen) throw new Error("Bu xodim tanlangan vaqtda band — boshqa vaqtni tanlang.");
    if (!data.employeeId && candidates.length === 0) {
      // Staff-less business: still guard against two customers booked at once.
      if (!fitsInWindows(slotMinutes, service.duration_minutes, workWindows)) {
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

    // Avans qadami faqat egasi «saytda avans yig'ish» tugmasini yoqqan biznesda
    // ochiladi. Bayroq o'chiq yoki ustun hali bazada yo'q bo'lsa bu blok mijozni
    // eskichacha yo'lga qoyadi — bron yaratish hamisha birinchi bo'lib ishlaydi.
    const depositPayment = await attachDepositToken(business.id, appointmentId, depositAmount, avans);

    return {
      ok: true,
      starts_at: data.starts_at,
      ends_at: endsAt,
      employee_name: chosen?.full_name ?? "",
      deposit_amount: depositAmount,
      deposit: depositPayment,
    };
  });

/**
 * Bron yaratilgandan keyingi ixtiyoriy qadam: avans yig'ish yoqilgan bo'lsa,
 * mijozga bir martalik kalit (token) va to'lov ma'lumoti beriladi, kalitning
 * hashi esa broning `data` jsonb'ida qoladi. Skrinshot keyin shu kalit bilan
 * yuklanadi — kalitsiz begona broniga rasm joylab bo'lmaydi.
 *
 * `avans` — broni yaratishdan oldin o'qilgan sozlama: summa ham shundan
 * hisoblangan, ikkinchi marta o'qib bir-biriga mos kelmaydigan qiymat
 * chiqmasligi kerak.
 *
 * Xato bo'lsa bron bekor qilinmaydi: `null` qaytadi va sahifa avans qadamisiz
 * oldingidek yopiladi.
 */
async function attachDepositToken(
  businessId: string,
  appointmentId: string | null,
  amount: number,
  avans: DepositCollection,
): Promise<DepositPaymentInfo | null> {
  if (!appointmentId || amount <= 0) return null;
  if (!avans.enabled) return null;
  try {
    const token = issueReceiptToken();
    const { error } = await supabaseAdmin
      .from("appointments")
      .update({ data: withReceiptToken(null, token) })
      .eq("business_id", businessId)
      .eq("id", appointmentId);
    if (error) return null;
    return depositPaymentInfo(avans, amount, appointmentId, token);
  } catch {
    return null;
  }
}

/* ---------------------------- avans skrinshoti ---------------------------- */

/**
 * Skrinshot yuklash — sessiyasiz, lekin kalitsiz emas. Chegara ikki tomonlama:
 * bitta bron soatiga 5 marta (mijoz faylni qayta-qayta yuborib yubormasin) va
 * bitta IP soatiga 20 marta (raqamni almashtirib begona bronlarni skanerlash).
 */
const RECEIPT_WINDOW_MS = 60 * 60_000;
const RECEIPT_LIMIT_PER_BOOKING = 5;
const RECEIPT_LIMIT_PER_CALLER = 20;

type ReceiptAppointment = {
  id: string;
  status: string;
  deposit_amount: string | number | null;
  deposit_paid_at: string | null;
  data: unknown;
  starts_at: string;
  service_name: string | null;
  customers: { full_name: string; phone: string | null } | null;
  employees: { full_name: string } | null;
};

export const uploadDepositReceipt = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        slug: z.string().min(3).max(40),
        appointmentId: z.string().min(8).max(64),
        token: z.string().min(16).max(64),
        contentType: z.string().min(1).max(80),
        // 2 MB'liq rasm base64'da ~2,8 MB bo'ladi — zod chegarasi shunga qarata.
        image: z.string().min(32).max(3_000_000),
      })
      .parse(input),
  )
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const business = await publicReadBusiness(data.slug);
    const bookingKey = `${business.id}:${data.appointmentId}`;
    if (
      rateLimited(bookingKey, RECEIPT_LIMIT_PER_BOOKING, RECEIPT_WINDOW_MS) ||
      rateLimited(callerKey("deposit-receipt"), RECEIPT_LIMIT_PER_CALLER, RECEIPT_WINDOW_MS)
    ) {
      throw new Error("Juda ko'p urinish — birozdan so'ng qayta urinib ko'ring.");
    }

    const { data: rowResult } = await supabaseAdmin
      .from("appointments")
      .select(
        "id, status, deposit_amount, deposit_paid_at, data, starts_at, service_name, customers:customer_id(full_name, phone), employees:employee_id(full_name)",
      )
      .eq("business_id", business.id)
      .eq("id", data.appointmentId)
      .maybeSingle();
    const row = (rowResult ?? null) as unknown as ReceiptAppointment | null;
    // Kalit tekshiruvi birinchi: noto'g'ri token bilan broning holatini
    // so'rovlar orqali aniqlab bo'lmasligi kerak — begona `id` ham xuddi shu
    // xabarni oladi, shuning uchun bron mavjudligini tekshirib bo'lmaydi.
    const receipt = readDepositReceipt(row?.data);
    if (!row || !receiptTokenMatches(data.token, receipt.tokenHash)) {
      throw new Error("Bu bron uchun to'lov havolasi eskirgan — sahifani yangilab qayta yozilib ko'ring.");
    }
    if (row.status === "cancelled" || row.status === "no_show") {
      throw new Error("Bu bron bekor qilingan — boshqa vaqtga yoziling.");
    }
    if (depositState(row) !== "pending") {
      throw new Error("Bu bron uchun avans skrinshoti yuborilmaydi.");
    }

    const bytes = Buffer.from(data.image, "base64");
    const check = checkReceiptFile(bytes, data.contentType);
    if ("error" in check) throw new Error(check.error);

    const path = receiptPath(business.id, row.id, check.kind);
    const { writeChunk } = await import("./storage.server");
    await writeChunk({
      bucket: "crm_attachments",
      path,
      contentType: data.contentType,
      offset: 0,
      total: bytes.length,
      chunk: bytes,
    });

    const uploadedAt = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("appointments")
      .update({
        data: withReceiptUpload(row.data, {
          path,
          contentType: data.contentType,
          bytes: bytes.length,
          uploadedAt,
        }),
      })
      .eq("business_id", business.id)
      .eq("id", row.id);
    if (error) throw new Error("Skrinshot saqlanmadi — qayta urinib ko'ring.");

    resetHits(bookingKey);

    // Rasm egasining Telegram'iga foto bo'lib boradi. Bildirishnoma bron uchun
    // xavf emas: barcha xato yutiladi va yuklash baribir muvaffaqiyatli hisoblanadi.
    try {
      const { sendDepositReceiptPhoto } = await import("./telegram-appointments.server");
      await sendDepositReceiptPhoto(business.id, {
        appointmentId: row.id,
        startsAt: row.starts_at,
        serviceName: row.service_name ?? "Xizmat",
        employeeName: row.employees?.full_name ?? null,
        customerName: row.customers?.full_name ?? "Nomaʼlum mijoz",
        customerPhone: row.customers?.phone ?? "—",
        amount: Number(row.deposit_amount ?? 0),
        path,
        contentType: data.contentType,
      });
    } catch {
      // Bildirishnoma bor-masligi skrinshotni yo'q qilmaydi.
    }
    return { ok: true };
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
 *
 * IKKI mustaqil kalit: «kim haqida» (biznes + telefon) va «kim so'rayotgan»
 * (IP). Bittasi bilan cheklansak ikkinchisi aylanib o'tiladi — telefonni
 * almashtirib yozuvlar ro'yxatini tekshirish yoki bitta raqamni turli
 * manzillardan qidirish shu tarzda cheklanadi.
 */
const STATUS_WINDOW_MS = 10 * 60_000;
const STATUS_LIMIT_PER_TARGET = 10;
const STATUS_LIMIT_PER_CALLER = 120;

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
    if (
      rateLimited(
        `${business.id}:${phoneCore(data.phone)}`,
        STATUS_LIMIT_PER_TARGET,
        STATUS_WINDOW_MS,
      ) ||
      rateLimited(callerKey("booking-status"), STATUS_LIMIT_PER_CALLER, STATUS_WINDOW_MS)
    ) {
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
    // Avans bayrog'i `business_settings`da. `select("*")`: ustunlar hali
    // migratsiya qilinmagan bazada so'rov xato bermaydi va qatlam «o'chiq» qaytadi.
    const { data: settingsRow } = await context.supabase
      .from("business_settings")
      .select("*")
      .eq("business_id", businessId)
      .limit(1)
      .maybeSingle();
    return {
      slug,
      enabled: business?.booking_enabled ?? false,
      businessName: business?.name ?? "",
      activeStaff,
      // `null` — migratsiya hali qo'llanilmagan: sozlama maydoni ko'rsatilmaydi.
      leadMinutes: await readLeadMinutes(businessId),
      deposit: readStoredDepositCollection(settingsRow as Record<string, unknown> | null),
      // Ustunlarning biri hali qo'shilmagan bazada tugma ko'rsatilmaydi: sozlama
      // yarim yozilib, saqlash xato bermaydi — egasi «nima bo'ldi?» deb qolmaydi.
      depositReady:
        Boolean(settingsRow) &&
        Object.hasOwn(settingsRow as object, "deposit_enabled") &&
        Object.hasOwn(settingsRow as object, "deposit_amount"),
    };
  });

/**
 * «Saytda avans yig'ish» tugmasi, karta raqami, to'lov havolasi va umumiy suma.
 *
 * Manzil faqat tugma yoqilganda tekshiriladi: avans so'ralib, to'lov joyi
 * bo'lmasa mijoz pul o'tkaza olmaydi. Tugma o'chiq bo'lsa ham saqlangan karta
 * va suma ko'rinib turadi — o'chirib turib «Saqlash»'ni bosish ularni yo'q
 * qilmaydi. O'chiq holatda hech qaysi mijozga ta'sir qilmaydi.
 */
export const saveDepositCollection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        enabled: z.boolean(),
        card: z.string().max(40),
        link: z.string().max(300),
        amount: z.number().min(0).max(1_000_000_000_000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: true }> => {
    const businessId = await requireBusinessId(context.supabase);
    const { data: role, error: roleError } = await context.supabase.rpc("business_role", {
      _business_id: businessId,
    });
    if (roleError) throw new Error(roleError.message);
    if (!can(role as MemberRole | null, "members.manage")) {
      throw new Error("To'lov sozlamalarini faqat egasi yoki admin o'zgartiradi.");
    }
    const card = data.card.trim().slice(0, 40);
    const link = cleanDepositLink(data.link.trim());
    const amount = Math.round(data.amount);
    if (data.enabled && !card && !link) {
      throw new Error("Avansni yoqish uchun karta raqami yoki to'lov havolasi kerak.");
    }
    const { error } = await context.supabase
      .from("business_settings")
      .update({
        deposit_enabled: data.enabled,
        deposit_card: card,
        deposit_link: link,
        deposit_amount: amount,
      })
      .eq("business_id", businessId);
    if (error) throw new Error(error.message);
    return { ok: true };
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
