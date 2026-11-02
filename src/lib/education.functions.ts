import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { todayIso } from "./attendance";
import {
  dayWindow,
  monthsInWindow,
  nameMap,
  summariseEducationReport,
  type EducationReport,
  type ReportGroupRow,
  type ReportMarkRow,
  type ReportMemberRow,
  type ReportNameRow,
  type ReportTuitionRow,
} from "./education-report";
import {
  attendanceDayCounts,
  attendanceRate,
  enrolledStudentCount,
  studentMonthStatus,
  tuitionTotals,
  type AttendanceDayCounts,
  type TuitionRow,
  type TuitionTotals,
} from "./education";
import { hasLessonOn, isoWeekday, lessonDaysLabel, monthKey, tuitionPrice } from "./groups";
import { requireBusinessId } from "./tenant.server";

type GroupRow = {
  id: string;
  name: string;
  status: string;
  lesson_days: string | null;
  starts_on: string | null;
  ends_on: string | null;
  capacity: number | null;
  course_id: string | null;
  teacher_id: string | null;
};
type RosterRow = { group_id: string; student_id: string };
type NameRow = { id: string; name?: string | null; full_name?: string | null };
type MoneyRow = { status: string; amount: string | number | null };
type MarkRow = { status: string };

export interface LessonToday {
  id: string;
  name: string;
  courseName: string;
  teacherName: string;
  members: number;
  capacity: number;
}

export interface EducationOverview {
  /** Oy hisobi qaysi davrga tegishli ("2026-11"). */
  period: string;
  date: string;
  /** Mijoz kartasidagi faol + VIP o‘quvchilar. */
  students: number;
  /** Shu oyda ro‘yxatdan o‘tgan o‘quvchilar. */
  newStudents: number;
  /** Kamida bitta faol guruhda yurgan o‘quvchilar. */
  enrolled: number;
  activeGroups: number;
  collectingGroups: number;
  lessonsToday: LessonToday[];
  attendance: { marked: number; present: number; absent: number; late: number; excused: number };
  tuition: TuitionTotals;
}

/**
 * O‘quv markazi ish ekrani. Barcha raqamlar haqiqiy yadro jadvallaridan
 * (`study_groups`, `group_members`, `attendance`, `payments`) olinadi: erkin
 * matn CRM modullari yashirilgan, ularning yozuvlari hech qachon to‘lmaydi.
 * Tushum, xarajat va sof foyda umumiy KPI so‘rovida — bu yerda takrorlanmaydi.
 */
export const getEducationOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<EducationOverview> => {
    const sb = context.supabase;
    const businessId = await requireBusinessId(sb);
    const date = data.date ?? todayIso();
    const period = monthKey(new Date(`${date}T12:00:00`));
    const monthStart = `${period}-01`;

    const [
      groupsResult,
      rosterResult,
      studentsResult,
      newStudentsResult,
      marksResult,
      tuitionResult,
      coursesResult,
      teachersResult,
    ] = await Promise.all([
      sb
        .from("study_groups")
        .select("id, name, status, lesson_days, starts_on, ends_on, capacity, course_id, teacher_id")
        .eq("business_id", businessId)
        .neq("status", "archived")
        .order("name", { ascending: true }),
      sb
        .from("group_members")
        .select("group_id, student_id")
        .eq("business_id", businessId)
        .eq("status", "active"),
      sb
        .from("customers")
        .select("id", { count: "exact", head: true })
        .eq("business_id", businessId)
        .in("status", ["active", "vip"]),
      sb
        .from("customers")
        .select("id", { count: "exact", head: true })
        .eq("business_id", businessId)
        .in("status", ["active", "vip"])
        .gte("created_at", monthStart),
      sb
        .from("attendance")
        .select("status")
        .eq("business_id", businessId)
        .eq("lesson_date", date),
      sb
        .from("payments")
        .select("status, amount")
        .eq("business_id", businessId)
        .eq("period_month", period)
        .not("group_id", "is", null)
        .limit(5000),
      sb.from("services").select("id, name").eq("business_id", businessId),
      sb.from("employees").select("id, full_name").eq("business_id", businessId),
    ]);
    if (groupsResult.error) throw new Error(groupsResult.error.message);

    const groups = (groupsResult.data ?? []) as GroupRow[];
    const roster = (rosterResult.data ?? []) as RosterRow[];
    const marks = (marksResult.data ?? []) as MarkRow[];
    const nameById = new Map<string, string>();
    for (const row of (coursesResult.data ?? []) as NameRow[]) {
      if (row.name) nameById.set(row.id, row.name);
    }
    for (const row of (teachersResult.data ?? []) as NameRow[]) {
      if (row.full_name) nameById.set(row.id, row.full_name);
    }
    const membersByGroup = new Map<string, number>();
    for (const row of roster) {
      membersByGroup.set(row.group_id, (membersByGroup.get(row.group_id) ?? 0) + 1);
    }

    const weekday = isoWeekday(new Date(`${date}T12:00:00`));
    const counts = attendanceDayCounts(marks);

    return {
      period,
      date,
      students: studentsResult.count ?? 0,
      newStudents: newStudentsResult.count ?? 0,
      enrolled: enrolledStudentCount(roster),
      activeGroups: groups.filter((group) => group.status === "active").length,
      collectingGroups: groups.filter((group) => group.status === "collecting").length,
      lessonsToday: groups
        .filter((group) => hasLessonOn(group, date, weekday))
        .map((group) => ({
          id: group.id,
          name: group.name,
          courseName: nameById.get(group.course_id ?? "") ?? "",
          teacherName: nameById.get(group.teacher_id ?? "") ?? "",
          members: membersByGroup.get(group.id) ?? 0,
          capacity: Number(group.capacity) || 0,
        })),
      attendance: { marked: marks.length, ...counts },
      tuition: tuitionTotals((tuitionResult.data ?? []) as MoneyRow[]),
    };
  });

type MemberRow = { group_id: string; monthly_price: string | number | null; joined_at: string };
type GroupDetailRow = {
  id: string;
  name: string;
  status: string;
  lesson_days: string | null;
  monthly_price: string | number | null;
  course_id: string | null;
  teacher_id: string | null;
};
type TuitionDetailRow = {
  id: string;
  amount: string | number | null;
  status: string;
  period_month: string | null;
  group_id: string | null;
  paid_at: string | null;
  due_date: string | null;
  note: string | null;
};
type MarkDetailRow = { lesson_date: string; group_name: string | null; status: string; note: string | null };
/** Kurs qatori — `services.price` o‘quv markazida oylik to‘lov hisoblanadi. */
type CourseRow = { id: string; name: string | null; price: string | number | null };

export interface StudentGroupStudy {
  id: string;
  name: string;
  status: string;
  courseName: string;
  teacherName: string;
  /** "Du,Se,Ch" — guruhning dars kunlari. */
  lessonDays: string;
  /** A'zo narxi > guruh narxi > kurs narxi tartibida hisoblangan oylik. */
  price: number;
  joinedAt: string;
}

export interface StudentStudyProfile {
  period: string;
  groups: StudentGroupStudy[];
  /** Shu oy: hisoblangan oylik, yig‘ilgan va qoldiq. */
  month: { price: number; paid: number; balance: number; invoiced: boolean };
  /** Oylik yozuvlarining umumiy tarozisi (barcha davrlar). */
  totals: TuitionTotals;
  tuition: StudentTuitionRow[];
  attendance: { marked: number; rate: number } & AttendanceDayCounts;
  marks: StudentAttendanceRow[];
}

export interface StudentTuitionRow {
  id: string;
  period: string;
  groupName: string;
  amount: number;
  status: string;
  paidAt: string | null;
  dueDate: string | null;
  note: string;
}

export interface StudentAttendanceRow {
  date: string;
  groupName: string;
  status: string;
  note: string;
}

/**
 * Bitta o‘quvchining o‘qish profili: guruhi va kursi, shu oyning to‘lov holati,
 * to‘lovlar va davomat tarixi. Hammasi yadro jadvallaridan o‘qiladi va
 * `business_id` bo‘yicha qisqartiriladi — begona mijoz ID-si bo‘sh profil qaytaradi.
 */
export const getStudentStudyProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ studentId: z.string().uuid() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }): Promise<StudentStudyProfile> => {
    const sb = context.supabase;
    const businessId = await requireBusinessId(sb);
    const period = monthKey();

    const membershipResult = await sb
      .from("group_members")
      .select("group_id, monthly_price, joined_at")
      .eq("business_id", businessId)
      .eq("student_id", data.studentId)
      .eq("status", "active");
    if (membershipResult.error) throw new Error(membershipResult.error.message);

    const memberships = (membershipResult.data ?? []) as MemberRow[];
    const groupIds = memberships.map((row) => row.group_id);

    const [groupsResult, tuitionResult, marksResult] = await Promise.all([
      groupIds.length
        ? sb
            .from("study_groups")
            .select("id, name, status, lesson_days, monthly_price, course_id, teacher_id")
            .eq("business_id", businessId)
            .in("id", groupIds)
        : Promise.resolve({ data: [] as GroupDetailRow[], error: null }),
      sb
        .from("payments")
        .select("id, amount, status, period_month, group_id, paid_at, due_date, note")
        .eq("business_id", businessId)
        .eq("customer_id", data.studentId)
        .order("created_at", { ascending: false })
        .limit(200),
      sb
        .from("attendance")
        .select("lesson_date, group_name, status, note")
        .eq("business_id", businessId)
        .eq("student_id", data.studentId)
        .order("lesson_date", { ascending: false })
        .limit(240),
    ]);
    if (groupsResult.error) throw new Error(groupsResult.error.message);
    if (tuitionResult.error) throw new Error(tuitionResult.error.message);
    if (marksResult.error) throw new Error(marksResult.error.message);

    const groups = (groupsResult.data ?? []) as GroupDetailRow[];
    const groupById = new Map<string, GroupDetailRow>();
    for (const group of groups) groupById.set(group.id, group);

    const courseIds = groups.map((group) => group.course_id).filter((id): id is string => Boolean(id));
    const teacherIds = groups.map((group) => group.teacher_id).filter((id): id is string => Boolean(id));
    const [coursesResult, teachersResult] = await Promise.all([
      courseIds.length
        ? sb.from("services").select("id, name, price").eq("business_id", businessId).in("id", courseIds)
        : Promise.resolve({ data: [] as CourseRow[], error: null }),
      teacherIds.length
        ? sb.from("employees").select("id, full_name").eq("business_id", businessId).in("id", teacherIds)
        : Promise.resolve({ data: [] as NameRow[], error: null }),
    ]);

    const nameById = new Map<string, string>();
    const coursePriceById = new Map<string, string | number | null>();
    for (const row of (coursesResult.data ?? []) as CourseRow[]) {
      if (row.name) nameById.set(row.id, row.name);
      coursePriceById.set(row.id, row.price);
    }
    for (const row of (teachersResult.data ?? []) as NameRow[]) {
      if (row.full_name) nameById.set(row.id, row.full_name);
    }

    const studyGroups: StudentGroupStudy[] = memberships.flatMap((member) => {
      const group = groupById.get(member.group_id);
      if (!group) return [];
      return [
        {
          id: group.id,
          name: group.name,
          status: group.status,
          courseName: nameById.get(group.course_id ?? "") ?? "",
          teacherName: nameById.get(group.teacher_id ?? "") ?? "",
          lessonDays: lessonDaysLabel(group.lesson_days),
          price: tuitionPrice({
            memberPrice: member.monthly_price,
            groupPrice: group.monthly_price,
            coursePrice: coursePriceById.get(group.course_id ?? "") ?? null,
          }),
          joinedAt: member.joined_at,
        },
      ];
    });

    const tuitionRows = (tuitionResult.data ?? []) as TuitionDetailRow[];
    // Oylik hisob-kitabi — guruhga yoki oyga bog‘langan yozuvlar. Buyurtma to‘lovi
    // bu ro‘yxatga kirmaydi: u profilning «To‘lovlar» bo‘limida allaqachon bor.
    const invoiced = tuitionRows.filter((row) => row.period_month || row.group_id);
    const monthRows = invoiced.filter((row) => row.period_month === period) as TuitionRow[];
    const monthPrice = studyGroups.reduce((sum, group) => sum + group.price, 0);
    const monthStatus = studentMonthStatus(monthRows, monthPrice);

    const marks = (marksResult.data ?? []) as MarkDetailRow[];
    const counts = attendanceDayCounts(marks);

    return {
      period,
      groups: studyGroups,
      month: { price: monthPrice, ...monthStatus },
      totals: tuitionTotals(invoiced as TuitionRow[]),
      tuition: invoiced.map((row) => ({
        id: row.id,
        period: row.period_month ?? "",
        groupName: groupById.get(row.group_id ?? "")?.name ?? "",
        amount: Math.max(Number(row.amount) || 0, 0),
        status: row.status,
        paidAt: row.paid_at,
        dueDate: row.due_date,
        note: row.note ?? "",
      })),
      attendance: { marked: counts.present + counts.absent + counts.late + counts.excused, rate: attendanceRate(counts), ...counts },
      marks: marks.slice(0, 60).map((row) => ({
        date: row.lesson_date,
        groupName: row.group_name ?? "",
        status: row.status,
        note: row.note ?? "",
      })),
    };
  });

/* --------------------------------- hisobot ---------------------------------- */

const REPORT_SELECT = "group_id, customer_id, amount, status, paid_at, created_at, period_month";
const MAX_REPORT_ROWS = 20_000;

/**
 * O‘quv markazi hisoboti — tanlangan davr (kun/hafta/oy) uchun yig‘ilgan oylik,
 * qolgan qarz, davomat va guruhlar kesimi. `payments` qatorlari ikki xil
 * mezon bilan o‘qiladi: yig‘ilgan pul `paid_at` sanasi bo‘yicha, qoldiq esa
 * `period_month` oy nomeri bo‘yicha. Shunda dekabrda to‘langan sentabr oyligi
 * dekabr hisobotiga tushadi, sentabr qarzdorligi esa o‘rnida qoladi.
 *
 * Pul qatorlari chekkaga tiyilsa hisobot noto‘g‘ri ko‘rinadi va buni ekrandan
 * bilib bo‘lmaydi — shuning uchun chekka to‘lganda xato beramiz.
 */
export const getEducationReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        from: z.string().datetime(),
        to: z.string().datetime(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<EducationReport> => {
    const sb = context.supabase;
    const businessId = await requireBusinessId(sb);
    if (data.to <= data.from) throw new Error("Davr noto‘g‘ri: tugash sanasi boshlanishidan oldin.");
    const days = dayWindow(data.from, data.to);
    const months = monthsInWindow(data.from, data.to);

    const money = (
      build: () => PromiseLike<{ data: unknown; error: { message: string } | null }>,
    ): Promise<ReportTuitionRow[]> =>
      Promise.resolve(build()).then((result) => {
        if (result.error) throw new Error(result.error.message);
        const rows = (result.data ?? []) as ReportTuitionRow[];
        if (rows.length >= MAX_REPORT_ROWS) {
          throw new Error(
            "Davr juda katta — oyliklarni to‘liq sanab bo‘lmadi. Davrni qisqartirib qayta urinib ko‘ring.",
          );
        }
        return rows;
      });

    const [
      groupsResult,
      membersResult,
      marksResult,
      paidRows,
      undatedRows,
      pendingRows,
      newStudentsResult,
    ] = await Promise.all([
      sb
        .from("study_groups")
        .select("id, name, status, course_id, teacher_id, capacity")
        .eq("business_id", businessId)
        .neq("status", "archived")
        .order("name", { ascending: true })
        .limit(2000),
      sb
        .from("group_members")
        .select("group_id, student_id")
        .eq("business_id", businessId)
        .eq("status", "active")
        .limit(MAX_REPORT_ROWS),
      sb
        .from("attendance")
        .select("student_id, group_name, lesson_date, status")
        .eq("business_id", businessId)
        .gte("lesson_date", days.from)
        .lte("lesson_date", days.to)
        .limit(MAX_REPORT_ROWS),
      money(() =>
        sb
          .from("payments")
          .select(REPORT_SELECT)
          .eq("business_id", businessId)
          .not("group_id", "is", null)
          .in("status", ["paid", "partial"])
          .gte("paid_at", data.from)
          .lt("paid_at", data.to)
          .limit(MAX_REPORT_ROWS),
      ),
      money(() =>
        sb
          .from("payments")
          .select(REPORT_SELECT)
          .eq("business_id", businessId)
          .not("group_id", "is", null)
          .in("status", ["paid", "partial"])
          .is("paid_at", null)
          .gte("created_at", data.from)
          .lt("created_at", data.to)
          .limit(MAX_REPORT_ROWS),
      ),
      months.length
        ? money(() =>
            sb
              .from("payments")
              .select(REPORT_SELECT)
              .eq("business_id", businessId)
              .not("group_id", "is", null)
              .eq("status", "pending")
              .in("period_month", months)
              .limit(MAX_REPORT_ROWS),
          )
        : Promise.resolve([] as ReportTuitionRow[]),
      sb
        .from("customers")
        .select("id", { count: "exact", head: true })
        .eq("business_id", businessId)
        .in("status", ["active", "vip"])
        .gte("created_at", data.from)
        .lt("created_at", data.to),
    ]);
    if (groupsResult.error) throw new Error(groupsResult.error.message);
    if (membersResult.error) throw new Error(membersResult.error.message);
    if (marksResult.error) throw new Error(marksResult.error.message);
    if (newStudentsResult.error) throw new Error(newStudentsResult.error.message);

    const groups = (groupsResult.data ?? []) as ReportGroupRow[];
    const tuition = [...paidRows, ...undatedRows, ...pendingRows];

    // Nomlar faqat hisobotda ko'rinadigan ID'lar uchun o'qiladi: katta
    // markazda butun mijozlar ro'yxatini tortish hisobotni sekinlashtiradi.
    const courseIds = [...new Set(groups.map((group) => group.course_id).filter((id): id is string => Boolean(id)))];
    const teacherIds = [...new Set(groups.map((group) => group.teacher_id).filter((id): id is string => Boolean(id)))];
    const debtorIds = [
      ...new Set(
        pendingRows
          .filter((row) => row.status === "pending" && row.customer_id)
          .map((row) => row.customer_id as string),
      ),
    ].slice(0, 500);

    const [coursesResult, teachersResult, debtorsResult] = await Promise.all([
      courseIds.length
        ? sb.from("services").select("id, name").eq("business_id", businessId).in("id", courseIds)
        : Promise.resolve({ data: [] as ReportNameRow[], error: null }),
      teacherIds.length
        ? sb.from("employees").select("id, full_name").eq("business_id", businessId).in("id", teacherIds)
        : Promise.resolve({ data: [] as ReportNameRow[], error: null }),
      debtorIds.length
        ? sb.from("customers").select("id, full_name").eq("business_id", businessId).in("id", debtorIds)
        : Promise.resolve({ data: [] as ReportNameRow[], error: null }),
    ]);

    return summariseEducationReport({
      from: data.from,
      to: data.to,
      groups,
      members: (membersResult.data ?? []) as ReportMemberRow[],
      tuition,
      marks: (marksResult.data ?? []) as ReportMarkRow[],
      names: nameMap(
        (coursesResult.data ?? []) as ReportNameRow[],
        (teachersResult.data ?? []) as ReportNameRow[],
        (debtorsResult.data ?? []) as ReportNameRow[],
      ),
      newStudents: newStudentsResult.count ?? 0,
    });
  });
