/**
 * O‘quv markazi obyektlari: guruh holatlari, oylik narx ustuvorligi va dars kunlari.
 * Sof funksiyalar — server chaqiruvisiz testlanadi.
 */

export const GROUP_STATUSES = ["collecting", "active", "finished", "archived"] as const;
export type GroupStatus = (typeof GROUP_STATUSES)[number];

export const GROUP_STATUS_LABELS: Record<GroupStatus, string> = {
  collecting: "To‘planyapti",
  active: "Faol",
  finished: "Tugagan",
  archived: "Arxivlangan",
};

export const MEMBER_STATUSES = ["active", "archived"] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

/** 1=Dushanba ... 7=Yakshanba — `work_schedules.weekday` bilan bir xil tartib. */
export const WEEKDAY_LABELS = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

export type PriceSource = {
  /** group_members.monthly_price — shaxsiy chegirma. */
  memberPrice?: string | number | null | undefined;
  /** study_groups.monthly_price — 0 bo‘lsa kurs narxiga qaytadi. */
  groupPrice?: string | number | null | undefined;
  /** services.price — kurs narxi (o‘quv markazida bu oylik to‘lov). */
  coursePrice?: string | number | null | undefined;
};

/**
 * Oylik narx: a'zo narxi > guruh narxi > kurs narxi.
 * Har bir bosqichda 0 va null "belgilanmagan" hisoblanadi, chunki UI maydonni
 * bo‘sh qoldirganda 0 yuboradi va bu kurs narxini o‘chirib qo‘ymasligi kerak.
 */
export function tuitionPrice(source: PriceSource): number {
  for (const value of [source.memberPrice, source.groupPrice, source.coursePrice]) {
    const amount = Math.round(Number(value) || 0);
    if (amount > 0) return amount;
  }
  return 0;
}

/** "1,3,5" → "Du,Se,Ch". Noto‘g‘ri belgilar e'tiborga olinmaydi. */
export function lessonDaysLabel(days: string | null | undefined): string {
  return parseLessonDays(days)
    .map((day) => WEEKDAY_LABELS[day - 1] ?? "")
    .filter(Boolean)
    .join(", ");
}

export function parseLessonDays(days: string | null | undefined): number[] {
  const parsed = (days ?? "")
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((day) => Number.isInteger(day) && day >= 1 && day <= 7);
  return [...new Set(parsed)].sort((a, b) => a - b);
}

/** `date` kunining ISO tartibidagi raqami: 1=Dushanba ... 7=Yakshanba (`getDay()` 0 yakshanbani beradi). */
export function isoWeekday(date: Date = new Date()): number {
  const day = date.getDay();
  return day === 0 ? 7 : day;
}

export type LessonSchedule = {
  status: string;
  lesson_days: string | null | undefined;
  starts_on: string | null | undefined;
  ends_on: string | null | undefined;
};

/**
 * Bugun shu guruhda dars bormi: guruh arxivlanmagan, bugungi kun dars kunlari
 * ro'yxatida turadi va sana boshlanish/tugash oralig'ida. Sanalar bo'sh bo'lsa
 * oralig' cheklanmaydi — ko'p guruhlar «boshlanish sanasi»ni kiritmaydi.
 */
export function hasLessonOn(group: LessonSchedule, dayIso: string, weekday: number): boolean {
  if (group.status === "archived" || group.status === "finished") return false;
  if (!parseLessonDays(group.lesson_days).includes(weekday)) return false;
  if (group.starts_on && dayIso < group.starts_on) return false;
  if (group.ends_on && dayIso > group.ends_on) return false;
  return true;
}

/**
 * O'qituvchi yuklamasi — uning haqiqiy dars yuklagichini xodimlar sahifasida
 * ko'rsatish uchun. `finished` va `archived` guruhlar sanalmaydi: ular endi dars
 * talab qilmaydi, «nechta guruh yuritadi» savoli ishlaydigan guruhlariga javob
 * berishi kerak.
 */
export type TeacherGroupRow = {
  teacher_id: string | null | undefined;
  status: string;
  member_count: number;
  planned_sum?: string | number | null | undefined;
  lesson_days?: string | null | undefined;
};

export type TeacherLoad = { groups: number; students: number; planned: number; days: number[] };

export function teacherLoads(groups: readonly TeacherGroupRow[]): Map<string, TeacherLoad> {
  const accum = new Map<string, { groups: number; students: number; planned: number; days: Set<number> }>();
  for (const group of groups) {
    const teacherId = group.teacher_id;
    if (!teacherId || group.status === "finished" || group.status === "archived") continue;
    const current = accum.get(teacherId) ?? { groups: 0, students: 0, planned: 0, days: new Set<number>() };
    current.groups += 1;
    current.students += Math.max(Number(group.member_count) || 0, 0);
    current.planned += Math.max(Number(group.planned_sum) || 0, 0);
    for (const day of parseLessonDays(group.lesson_days)) current.days.add(day);
    accum.set(teacherId, current);
  }
  return new Map(
    [...accum].map(([teacherId, entry]) => [
      teacherId,
      {
        groups: entry.groups,
        students: entry.students,
        planned: entry.planned,
        days: [...entry.days].sort((a, b) => a - b),
      },
    ]),
  );
}

/**
 * Hisobot oralig‘idagi dars kunlari. `from`/`to` kiradi; sana `YYYY-MM-DD`
 * ko‘rinishida o‘qiladi va UTC bo‘yicha hisoblanadi — chunki kun raqami
 * foydalanuvchi vaqt mintaqasiga qarab siljimasligi kerak.
 * Oralig‘ida 400 darsdan ko‘p chiqsa hisob shu yerda to‘xtaydi: bunday so‘rov
 * xato kiritilgan sana, hisobot emas.
 */
export function lessonDatesInRange(group: LessonSchedule, from: string, to: string): string[] {
  const start = parseIsoDay(from);
  const end = parseIsoDay(to);
  if (!start || !end || start > end) return [];
  const days: string[] = [];
  for (let time = start; time <= end && days.length <= 400; time += 86_400_000) {
    const dayIso = toIsoDay(new Date(time));
    if (hasLessonOn(group, dayIso, isoWeekdayOfIso(dayIso))) days.push(dayIso);
  }
  return days;
}

/** Dars bo‘lishi kerak bo‘lgan, lekin birorta belgi tushmagan kunlar. */
export function unmarkedLessonDays(
  group: LessonSchedule,
  from: string,
  to: string,
  markedDays: Iterable<string>,
): string[] {
  const marked = new Set(markedDays);
  return lessonDatesInRange(group, from, to).filter((day) => !marked.has(day));
}

function parseIsoDay(dayIso: string): number | null {
  const parts = dayIso.split("-").map(Number);
  const year = parts[0];
  const month = parts[1];
  const day = parts[2];
  if (!year || !month || !day) return null;
  const time = Date.UTC(year, month - 1, day);
  return Number.isNaN(time) ? null : time;
}

function toIsoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** `YYYY-MM-DD` satridan ISO kun raqami (1=Dushanba ... 7=Yakshanba). */
function isoWeekdayOfIso(dayIso: string): number {
  const time = parseIsoDay(dayIso);
  if (time === null) return 0;
  const day = new Date(time).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Sig'im 0 bo‘lsa cheksiz; aks holda joy qolganini aynan shu yerdan bilamiz. */
export function seatsLeft(
  capacity: string | number | null | undefined,
  members: number,
): number | null {
  const limit = Number(capacity) || 0;
  if (limit <= 0) return null;
  return limit - members;
}

export function isFull(capacity: string | number | null | undefined, members: number): boolean {
  const left = seatsLeft(capacity, members);
  return left !== null && left <= 0;
}

/** "2026-10" + 0 → "2026-10"; oxirgi kun oylik muddati uchun (29-fevralga ham yaroqli). */
export function monthKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(period: string): string {
  const [year, month] = period.split("-");
  return `${month}/${year}`;
}

export function lastDayOfMonth(period: string): string {
  const parts = period.split("-").map(Number);
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${period}-${String(day).padStart(2, "0")}`;
}
