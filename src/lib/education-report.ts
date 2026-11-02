/**
 * O‘quv markazi hisobotining sof hisob-kitobi (brif 12: kun/hafta/oy).
 *
 * Barcha raqamlar yadro jadvallaridan olinadi: oylik yig‘ilgani `payments`
 * (`group_id` bilan), davomat `attendance`, a'zolar `group_members`. Bu funksiya
 * ma'lumot o'qimaydi — server funksiyasi qatorlarni tortib keladi, bu yerda esa
 * faqat yig'iladi, shuning uchun hisob brauzerda tekshirib ko'rilishi mumkin.
 *
 * To'langan va kutilayotgan oyliklarni bir xil hisoblamaymiz: yig'ilgan pul
 * `paid_at` sanasi bo'yicha davrga tushadi, qoldiq esa `period_month` bo'yicha —
 * aks holda dekabrda to'langan sentabr oyligi dekabr hisobotiga yozilib,
 * qarzdorlik yo'qolgan bo'lib ko'rinadi.
 */

import { localDay, roundMoney } from "./payroll";
import { attendanceRate, type AttendanceDayCounts } from "./education";

export type ReportGroupRow = {
  id: string;
  name: string;
  status: string;
  course_id: string | null;
  teacher_id: string | null;
  capacity: string | number | null;
};
export type ReportMemberRow = { group_id: string; student_id: string };
export type ReportTuitionRow = {
  group_id: string | null;
  customer_id: string | null;
  amount: string | number | null;
  status: string;
  paid_at: string | null;
  created_at: string | null;
  period_month: string | null;
};
export type ReportMarkRow = {
  student_id: string;
  group_name: string;
  lesson_date: string;
  status: string;
};

export type EducationReportGroup = {
  id: string;
  name: string;
  courseName: string;
  teacherName: string;
  members: number;
  capacity: number;
  collected: number;
  debt: number;
  marked: number;
  /** Kelgan + kechikkan belgilar; belgi bo'lmagan guruhda `null`. */
  rate: number | null;
};

export type EducationReportTeacher = {
  id: string;
  name: string;
  groups: number;
  students: number;
  collected: number;
  marked: number;
  rate: number | null;
};

export type EducationReportDebtor = { id: string; name: string; amount: number; rows: number };

export type EducationReportInput = {
  /** [from, to) — ISO datetime, `dateRangeFromPreset` qaytargan chegara. */
  from: string;
  to: string;
  groups: ReportGroupRow[];
  members: ReportMemberRow[];
  tuition: ReportTuitionRow[];
  marks: ReportMarkRow[];
  names: Map<string, string>;
  /** Shu davrda ro‘yxatdan o‘tgan o‘quvchilar — sanovni server qiladi. */
  newStudents: number;
};

export type EducationReport = {
  from: string;
  to: string;
  kpis: {
    collected: number;
    debt: number;
    /** nechta o‘quvchida to‘lanmagan oylik bor */
    debtors: number;
    lessons: number;
    marked: number;
    attendanceRate: number;
    newStudents: number;
    enrolled: number;
    activeGroups: number;
    collectingGroups: number;
    seats: number;
  };
  byDay: { date: string; collected: number }[];
  byGroup: EducationReportGroup[];
  byTeacher: EducationReportTeacher[];
  debtors: EducationReportDebtor[];
};

const emptyCounts = (): AttendanceDayCounts => ({ present: 0, absent: 0, late: 0, excused: 0 });

/**
 * `rate` belgisiz guruhda `null`: nol foiz «hammasi tashlab ketgan» degani emas,
 * u «hech kim belgilamagan» degani — hisobotda ikkalasi bir xil ko'rinmasligi kerak.
 */
function rateOf(counts: AttendanceDayCounts): number | null {
  const marked = counts.present + counts.absent + counts.late + counts.excused;
  return marked > 0 ? attendanceRate(counts) : null;
}

function amountOf(row: ReportTuitionRow): number {
  return Math.max(Math.round(Number(row.amount) || 0), 0);
}

export function summariseEducationReport(input: EducationReportInput): EducationReport {
  const fromMs = Date.parse(input.from);
  const toMs = Date.parse(input.to);
  const days = dayWindow(input.from, input.to);
  const firstMonth = days.from.slice(0, 7);
  const lastMonth = days.to.slice(0, 7);

  const groupById = new Map(input.groups.map((group) => [group.id, group]));
  const membersByGroup = new Map<string, number>();
  const studentsByGroup = new Map<string, Set<string>>();
  for (const row of input.members) {
    membersByGroup.set(row.group_id, (membersByGroup.get(row.group_id) ?? 0) + 1);
    const set = studentsByGroup.get(row.group_id) ?? new Set<string>();
    set.add(row.student_id);
    studentsByGroup.set(row.group_id, set);
  }

  const collectedByGroup = new Map<string, number>();
  const debtByGroup = new Map<string, number>();
  const countsByGroup = new Map<string, AttendanceDayCounts>();
  const collectedByDay = new Map<string, number>();
  const debtByStudent = new Map<string, { amount: number; rows: number }>();
  const lessonDays = new Set<string>();

  for (const row of input.tuition) {
    const groupId = row.group_id;
    if (!groupId || !groupById.has(groupId)) continue;
    const amount = amountOf(row);
    if (amount <= 0) continue;
    if (row.status === "paid" || row.status === "partial") {
      const paidMs = Date.parse(row.paid_at ?? row.created_at ?? "");
      if (!Number.isFinite(paidMs) || paidMs < fromMs || paidMs >= toMs) continue;
      collectedByGroup.set(groupId, (collectedByGroup.get(groupId) ?? 0) + amount);
      const day = localDay(row.paid_at ?? row.created_at ?? input.from);
      collectedByDay.set(day, (collectedByDay.get(day) ?? 0) + amount);
      continue;
    }
    if (row.status === "refunded") continue;
    if (row.status !== "pending") continue;
    const month = row.period_month ?? "";
    if (!month || month < firstMonth || month > lastMonth) continue;
    debtByGroup.set(groupId, (debtByGroup.get(groupId) ?? 0) + amount);
    if (row.customer_id) {
      const entry = debtByStudent.get(row.customer_id) ?? { amount: 0, rows: 0 };
      entry.amount += amount;
      entry.rows += 1;
      debtByStudent.set(row.customer_id, entry);
    }
  }

  // Davomat qatori `group_name` bilan yuritiladi (eski belgilar `group_id`
  // siz qolgan), nom esa biznes ichida unikal — shuning uchun bog‘lash ishonchli.
  for (const mark of input.marks) {
    const counts = countsByGroup.get(mark.group_name) ?? emptyCounts();
    if (mark.status === "present" || mark.status === "absent" || mark.status === "late" || mark.status === "excused") {
      counts[mark.status] += 1;
    }
    countsByGroup.set(mark.group_name, counts);
    lessonDays.add(`${mark.group_name}|${mark.lesson_date}`);
  }

  const byGroup: EducationReportGroup[] = input.groups.map((group) => {
    const counts = countsByGroup.get(group.name) ?? emptyCounts();
    const capacity = Math.max(Number(group.capacity) || 0, 0);
    return {
      id: group.id,
      name: group.name,
      courseName: input.names.get(group.course_id ?? "") ?? "",
      teacherName: input.names.get(group.teacher_id ?? "") ?? "",
      members: membersByGroup.get(group.id) ?? 0,
      capacity,
      collected: collectedByGroup.get(group.id) ?? 0,
      debt: debtByGroup.get(group.id) ?? 0,
      marked: counts.present + counts.absent + counts.late + counts.excused,
      rate: rateOf(counts),
    };
  });

  const teacherAgg = new Map<string, { groups: number; students: number; collected: number; counts: AttendanceDayCounts }>();
  for (const row of byGroup) {
    const group = groupById.get(row.id);
    const teacherId = group?.teacher_id;
    if (!teacherId) continue;
    const entry = teacherAgg.get(teacherId) ?? {
      groups: 0,
      students: 0,
      collected: 0,
      counts: emptyCounts(),
    };
    entry.groups += 1;
    entry.students += row.members;
    entry.collected += row.collected;
    const counts = countsByGroup.get(row.name) ?? emptyCounts();
    entry.counts.present += counts.present;
    entry.counts.absent += counts.absent;
    entry.counts.late += counts.late;
    entry.counts.excused += counts.excused;
    teacherAgg.set(teacherId, entry);
  }

  const byTeacher: EducationReportTeacher[] = [...teacherAgg.entries()]
    .map(([id, entry]) => ({
      id,
      name: input.names.get(id) ?? "",
      groups: entry.groups,
      students: entry.students,
      collected: roundMoney(entry.collected),
      marked:
        entry.counts.present + entry.counts.absent + entry.counts.late + entry.counts.excused,
      rate: rateOf(entry.counts),
    }))
    .sort((a, b) => b.collected - a.collected || a.name.localeCompare(b.name));

  const totals = emptyCounts();
  for (const counts of countsByGroup.values()) {
    totals.present += counts.present;
    totals.absent += counts.absent;
    totals.late += counts.late;
    totals.excused += counts.excused;
  }

  const debtors: EducationReportDebtor[] = [...debtByStudent.entries()]
    .map(([id, entry]) => ({
      id,
      name: input.names.get(id) ?? "",
      amount: roundMoney(entry.amount),
      rows: entry.rows,
    }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

  const collected = [...collectedByGroup.values()].reduce((sum, value) => sum + value, 0);
  const debt = [...debtByGroup.values()].reduce((sum, value) => sum + value, 0);

  return {
    from: input.from,
    to: input.to,
    kpis: {
      collected: roundMoney(collected),
      debt: roundMoney(debt),
      debtors: debtors.length,
      lessons: lessonDays.size,
      marked: totals.present + totals.absent + totals.late + totals.excused,
      attendanceRate: attendanceRate(totals),
      newStudents: input.newStudents,
      enrolled: new Set(input.members.map((row) => row.student_id)).size,
      activeGroups: input.groups.filter((group) => group.status === "active").length,
      collectingGroups: input.groups.filter((group) => group.status === "collecting").length,
      seats: input.groups.reduce((sum, group) => sum + Math.max(Number(group.capacity) || 0, 0), 0),
    },
    byDay: [...collectedByDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, collected: roundMoney(value) })),
    byGroup: byGroup
      .map((row) => ({ ...row, collected: roundMoney(row.collected), debt: roundMoney(row.debt) }))
      .sort((a, b) => b.collected - a.collected || a.name.localeCompare(b.name)),
    byTeacher,
    debtors,
  };
}

/**
 * Ro'yxatni telefon ekranida sig'im ichida ushlab turish uchun cheklov.
 * Qisqartirilgan qatorlar soni ko'rsatiladi — hisobot "hammasi shu" deb
 * o'qilmasligi kerak.
 */
export function capRows<T>(rows: T[], limit: number): { rows: T[]; hidden: number } {
  return { rows: rows.slice(0, limit), hidden: Math.max(rows.length - limit, 0) };
}

export type ReportNameRow = { id: string; name?: string | null; full_name?: string | null };

/**
 * Kurs, o'qituvchi va o'quvchi nomlari bitta xaritada: hisobot qatorlari ID
 * qaytaradi, nom esa panelga kerak. Bo'sh nom yozilmaydi — bo'sh nom ustiga
 * haqiqiy nom yozilib qolishi mumkin.
 */
export function nameMap(
  courses: ReportNameRow[],
  teachers: ReportNameRow[],
  students: ReportNameRow[],
): Map<string, string> {
  const names = new Map<string, string>();
  for (const row of courses) if (row.name) names.set(row.id, row.name);
  for (const row of teachers) if (row.full_name) names.set(row.id, row.full_name);
  for (const row of students) if (row.full_name) names.set(row.id, row.full_name);
  return names;
}

/**
 * [from, to) chegarasining kunlari — tugash kuniga kiruvchi sana.
 * Soat 00:00 da tugagan davr oxirgi kunga kirmaydi, shuning uchun bir
 * millisekund orqaga suriladi: aks holda 1-dekabr kuni noyabr hisobotiga
 * qo'shilib, o'si kuni belgilangan darslar ikki marta sanalardi.
 */
export function dayWindow(from: string, to: string): { from: string; to: string } {
  const toMs = Date.parse(to);
  const endMs = Number.isFinite(toMs) ? toMs - 1 : Date.parse(from);
  return { from: localDay(from), to: localDay(new Date(endMs)) };
}

/**
 * Davrdagi oy hisoblari (`YYYY-MM`). Qoldiq oyliklar `period_month` bo'yicha
 * qidiriladi, shuning uchun ro'yxatni server tomonida ham bermoqchimiz: butun
 * `payments` jadvalini tortib kelish hisobotni sekinlashtiradi.
 */
export function monthsInWindow(from: string, to: string): string[] {
  const days = dayWindow(from, to);
  const start = days.from.slice(0, 7);
  const end = days.to.slice(0, 7);
  const months: string[] = [];
  let cursor = start;
  // 24 oy — 370 kunlik cheklov bilan bir xil deraza; cheksiz sikl bo'lmasin.
  while (cursor <= end && months.length < 24) {
    months.push(cursor);
    const [year, month] = cursor.split("-").map(Number);
    cursor =
      month === 12
        ? `${(year ?? 1970) + 1}-01`
        : `${year}-${String((month ?? 1) + 1).padStart(2, "0")}`;
  }
  return months;
}
