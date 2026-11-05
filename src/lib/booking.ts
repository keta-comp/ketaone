export const APPOINTMENT_STATUSES = [
  "new",
  "confirmed",
  "arrived",
  "completed",
  "cancelled",
  "no_show",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that still hold an employee's calendar slot. */
export const BOOKED_STATUSES: ReadonlySet<AppointmentStatus> = new Set(["new", "confirmed", "arrived"]);

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  new: "Yangi",
  confirmed: "Tasdiqlangan",
  arrived: "Keldi",
  completed: "Xizmat yakunlandi",
  cancelled: "Bekor qilindi",
  no_show: "Kelmadi",
};

export function addMinutes(iso: string, minutes: number): string {
  return new Date(new Date(iso).getTime() + minutes * 60_000).toISOString();
}

export function appointmentEnd(startsAtIso: string, durationMinutes: number): string {
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    throw new Error("Davomiylik noto'g'ri.");
  }
  const start = new Date(startsAtIso);
  if (Number.isNaN(start.getTime())) throw new Error("Boshlanish vaqti noto'g'ri.");
  return addMinutes(startsAtIso, Math.round(durationMinutes));
}

/** Half-open interval overlap: touching edges (end === next start) do not conflict. */
export function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return new Date(aStart) < new Date(bEnd) && new Date(bStart) < new Date(aEnd);
}

/**
 * Mijozga akkauntsiz ko'rsatiladigan bitta bron: avval kelgusi (band holatdagi)
 * eng yaqin qabul, bo'lmasa — oxirgi yozilgan qabul. Telefon bo'yicha qidiruv
 * bir necha mijoz kartasiga tegishi mumkin, shuning uchun ro'yxatdan bittasi tanlanadi.
 */
export function pickRelevantAppointment<T extends { starts_at: string; status: string }>(
  rows: T[],
  nowMs: number,
): T | null {
  let upcoming: T | null = null;
  let latest: T | null = null;
  for (const row of rows) {
    const at = Date.parse(row.starts_at);
    if (Number.isNaN(at)) continue;
    if (latest === null || at > Date.parse(latest.starts_at)) latest = row;
    if (at >= nowMs && BOOKED_STATUSES.has(row.status as AppointmentStatus)) {
      if (upcoming === null || at < Date.parse(upcoming.starts_at)) upcoming = row;
    }
  }
  return upcoming ?? latest;
}

export type AppointmentLike = {
  id: string;
  employee_id: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
};

/** First scheduled appointment for the same employee overlapping the candidate window. */
export function findEmployeeConflict<T extends AppointmentLike>(
  candidate: { employee_id: string | null; starts_at: string; ends_at: string; id?: string },
  existing: T[],
): T | null {
  if (!candidate.employee_id) return null;
  for (const row of existing) {
    if (row.id === candidate.id) continue;
    if (!BOOKED_STATUSES.has(row.status as AppointmentStatus)) continue;
    if (row.employee_id !== candidate.employee_id) continue;
    if (overlaps(candidate.starts_at, candidate.ends_at, row.starts_at, row.ends_at)) return row;
  }
  return null;
}

/** Formats an ISO time as a datetime-local input value in the browser's timezone. */
export function toLocalInputValue(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** Converts a datetime-local input value (local time) to an ISO string. */
export function fromLocalInputValue(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("Sana noto'g'ri kiritildi.");
  return date.toISOString();
}

export function dayBoundsIso(dateIso: string): { from: string; to: string } {
  const day = new Date(`${dateIso}T00:00:00`);
  const from = new Date(day);
  const to = new Date(day);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

/* ------------------------- working-hours helpers ------------------------- */

export const DEFAULT_BUSINESS_TZ = "Asia/Tashkent";

export type WorkWindow = { start: number; end: number };

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

/** ISO weekday (1=Mon..7=Sun) and wall-clock minutes of an instant in a timezone. */
export function zonedParts(iso: string, timeZone: string): { weekday: number; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = WEEKDAY_MAP[get("weekday")] ?? 1;
  const hour = Number(get("hour")) % 24;
  return { weekday, minutes: hour * 60 + Number(get("minute")) };
}

export function timeToMinutes(value: string): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) throw new Error("Vaqt formati noto'g'ri.");
  return Number(match[1]) * 60 + Number(match[2]);
}

/** One day's schedule rows expanded into working windows with the break removed. */
export function dayWindows(
  rows: Array<{ start_time: string; end_time: string; break_start: string | null; break_end: string | null }>,
): WorkWindow[] {
  const windows: WorkWindow[] = [];
  for (const row of rows) {
    const start = timeToMinutes(row.start_time);
    const end = timeToMinutes(row.end_time);
    if (row.break_start && row.break_end) {
      const bs = timeToMinutes(row.break_start);
      const be = timeToMinutes(row.break_end);
      if (bs > start) windows.push({ start, end: Math.min(bs, end) });
      if (be < end) windows.push({ start: Math.max(be, start), end });
    } else {
      windows.push({ start, end });
    }
  }
  return windows;
}

/** True when the whole duration fits inside one window on the same day. */
export function fitsInWindows(startMinutes: number, durationMinutes: number, windows: WorkWindow[]): boolean {
  const end = startMinutes + durationMinutes;
  if (end > 24 * 60) return false;
  return windows.some((w) => startMinutes >= w.start && end <= w.end);
}

/** Daqiqadan soat ko'rinishi: 480 → "08:00". */
export function minutesToClock(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  return `${String(Math.floor(clamped / 60)).padStart(2, "0")}:${String(clamped % 60).padStart(2, "0")}`;
}

/** Oynalar bo'yicha umumiy chegara: "08:00–20:00". Bo'sh ro'yxat — bo'sh satr. */
export function windowRangeLabel(windows: WorkWindow[]): string {
  if (windows.length === 0) return "";
  const start = Math.min(...windows.map((window) => window.start));
  const end = Math.max(...windows.map((window) => window.end));
  if (end <= start) return "";
  return `${minutesToClock(start)}–${end === 24 * 60 ? "24:00" : minutesToClock(end)}`;
}

/**
 * Xodimlar bo'yicha shu kunning ish oynalari yig'indisi — bron sahifasidagi
 * «ish vaqti» shundan chiqadi va slotlar ham shu oynalardan hisoblanadi.
 *
 * Qoida bir xil bo'lishi shart: aks holda sahifa birinchi bo'yalganda bitta
 * soniya boshqa raqam ko'rsatadi (sozlamadagi «00:00-00:00» kabi xom matn
 * o'qilganda). Jadvali bor xodim — jadvali; yo'q xodim — biznes oynasi; butun
 * kun bo'sh xodim hisobga olinmaydi; xodim bo'lmasa — biznes oynasi.
 */
export function staffDayWindows(
  staff: Array<{ id: string }>,
  scheduleRows: Array<{
    employee_id: string;
    start_time: string;
    end_time: string;
    break_start: string | null;
    break_end: string | null;
  }>,
  timeOffRows: Array<{ employee_id: string; starts_at: string; ends_at: string }>,
  businessWindows: WorkWindow[],
  dayStartIso: string,
  dayEndIso: string,
): WorkWindow[] {
  if (staff.length === 0) return businessWindows;
  const windows: WorkWindow[] = [];
  for (const employee of staff) {
    const offs = timeOffRows.filter((row) => row.employee_id === employee.id);
    if (offs.length > 0 && isWithinTimeOff(dayStartIso, dayEndIso, offs)) continue;
    const rows = scheduleRows.filter((row) => row.employee_id === employee.id);
    windows.push(...(rows.length > 0 ? dayWindows(rows) : businessWindows));
  }
  return windows;
}

/**
 * Shu matndan ish oynasi — slotlar qaysi vaqtlar ichida hisoblanishi uchun.
 * «Ish vaqti» sozlamasi o'zgarib bron sahifasida ko'rinmasligi aynan shu
 * bog'lanish yo'qligidan edi. Ikki soat aniq o'qilsa — bitta oyna;
 * "00:00-00:00" sutka bo'yi ochiq deb olinadi; o'qilmasa `null`, chaqiruvchi
 * xodim jadvali yoki preset soatlariga qaytadi.
 */
export function parseWorkingHours(value: string | null | undefined): WorkWindow[] | null {
  const times = value?.match(/\d{1,2}:\d{2}/g) ?? [];
  if (times.length !== 2) return null;
  const start = timeToMinutes(times[0]!);
  const end = timeToMinutes(times[1]!);
  if (start >= 24 * 60 || end > 24 * 60) return null;
  if (start === 0 && end === 0) return [{ start: 0, end: 24 * 60 }];
  return end > start ? [{ start, end }] : null;
}

export function isWithinTimeOff(
  startsAtIso: string,
  endsAtIso: string,
  timeOff: Array<{ starts_at: string; ends_at: string }>,
): boolean {
  return timeOff.some((off) => overlaps(startsAtIso, endsAtIso, off.starts_at, off.ends_at));
}

/* ---------------------- slot arithmetic (business wall clock) ---------------------- */

/** Business timezone is Asia/Tashkent (UTC+5, no DST) per product defaults. */
export const BUSINESS_TZ_OFFSET_MINUTES = -300;

/** ISO weekday (1=Mon..7=Sun) of a `YYYY-MM-DD` day. */
export function isoWeekdayOf(dateIso: string): number {
  const day = new Date(`${dateIso}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Wall-clock `minutes` of `dateIso` in the business timezone, as an ISO instant. */
export function slotInstant(dateIso: string, minutes: number): string {
  return new Date(Date.parse(`${dateIso}T00:00:00Z`) + (minutes + BUSINESS_TZ_OFFSET_MINUTES) * 60_000).toISOString();
}
