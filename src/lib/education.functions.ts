import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { todayIso } from "./attendance";
import { attendanceDayCounts, enrolledStudentCount, tuitionTotals, type TuitionTotals } from "./education";
import { hasLessonOn, isoWeekday, monthKey } from "./groups";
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
