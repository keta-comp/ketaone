import type { DbClient } from "./pg-rest.server";
import { SHIPPED_WORKING_HOURS } from "./crm-config.functions";
import { isoWeekdayOf, parseWorkingHours, slotInstant, staffDayWindows, timeToMinutes, type WorkWindow } from "./booking";
import { PRESETS, resolvePresetId } from "./presets";

/**
 * Biznesning ish oynasi — slotlar hisoblanadigan vaqtlar. Dashboard'dagi bo'sh
 * vaqt tanlagichi va ommaviy bron sahifasi shu bitta manbadan foydalanadi.
 *
 * Birinchi bo'lib sozlamadagi «Ish vaqti» matni o'qiladi: egasi kunni shu
 * maydondan boshqaradi, ular esa bron sahifasida o'zgarmay qolgan (xodim
 * jadvali yo'q biznesda slotlar preset soatlari bilan hisoblanardi).
 *
 * Sahifani birinchi ochilganda turgan standart yozuv («09:00 - 20:00») hech
 * kimsining tuzatmasi emas — uni hisobga olmaymiz, aks holda klub 12:00–23:00
 * oche olmasligi mumkin edi.
 */
export async function businessWorkWindows(
  supabase: DbClient,
  businessId: string,
): Promise<WorkWindow[]> {
  const [settingsResult, configResult] = await Promise.all([
    supabase
      .from("business_settings")
      .select("working_hours")
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase
      .from("crm_configs")
      .select("industry, config")
      .eq("business_id", businessId)
      .maybeSingle(),
  ]);
  const stored = (settingsResult.data as { working_hours?: string | null } | null)?.working_hours?.trim();
  if (stored && stored !== SHIPPED_WORKING_HOURS) {
    const fromSettings = parseWorkingHours(stored);
    if (fromSettings) return fromSettings;
  }

  const config = configResult.data as { industry?: string; config?: { presetId?: string } } | null;
  const preset = PRESETS[resolvePresetId(config?.industry, config?.config?.presetId)] ?? undefined;
  const start = timeToMinutes(preset?.defaults.workStart ?? "09:00");
  const end = timeToMinutes(preset?.defaults.workEnd ?? "18:00");
  return end > start ? [{ start, end }] : [{ start: 9 * 60, end: 18 * 60 }];
}

/**
 * Ommaviy bron sahifasi birinchi bo'yalganda ham ish vaqtini to'g'ri ko'rsatishi
 * uchun: oynalar slotlar bilan bir xil qoidadan (`staffDayWindows`) chiqadi,
 * shuning uchun raqam ma'lumot kelganda o'zgarmaydi — avval «00:00-00:00» bo'lib
 * bir soniyaga chetlanib turardi.
 */
export async function bookingDayWindows(
  supabase: DbClient,
  businessId: string,
  dateIso: string,
): Promise<WorkWindow[]> {
  const dayStart = slotInstant(dateIso, 0);
  const dayEnd = slotInstant(dateIso, 24 * 60);
  const [{ data: employees }, { data: scheduleRows }, { data: timeOffRows }, businessWindows] =
    await Promise.all([
      supabase
        .from("employees")
        .select("id")
        .eq("business_id", businessId)
        .eq("is_active", true),
      supabase
        .from("work_schedules")
        .select("employee_id, start_time, end_time, break_start, break_end")
        .eq("business_id", businessId)
        .eq("weekday", isoWeekdayOf(dateIso)),
      supabase
        .from("time_off")
        .select("employee_id, starts_at, ends_at")
        .eq("business_id", businessId)
        .lt("starts_at", dayEnd)
        .gt("ends_at", dayStart),
      businessWorkWindows(supabase, businessId),
    ]);

  return staffDayWindows(
    (employees ?? []) as Array<{ id: string }>,
    (scheduleRows ?? []) as Parameters<typeof staffDayWindows>[1],
    (timeOffRows ?? []) as Parameters<typeof staffDayWindows>[2],
    businessWindows,
    dayStart,
    dayEnd,
  );
}
