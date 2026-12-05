import { createServerFn } from "@tanstack/react-start";
import type { DbClient } from "./pg-rest.server";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { ATTENDANCE_STATUSES, shiftDayIso } from "./attendance";
import { attendanceCountsByStudent, attendanceDayCounts, attendanceRate } from "./education";
import { requirePermission } from "./guards.server";
import { lessonDatesInRange, unmarkedLessonDays } from "./groups";
import { filterScopedGroups, scopeAllows, scopeDeniedMessage, type StudyScope } from "./teacher-scope";
import { studyScopeFor } from "./teacher-scope.server";
import { requireBusinessId } from "./tenant.server";

const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Sana YYYY-MM-DD ko‘rinishida bo‘lsin");
const GROUP = z.string().trim().max(80);
const ID = z.string().uuid();
const CONFLICT = "business_id, student_id, lesson_date, group_name";
const GROUP_SELECT = "id, name";

type StudyGroup = { id: string; name: string };
/** Hisobot guruhning dars kunlari jadvaliga ham tayanadi — shu maydonlar kerak. */
type GroupSchedule = StudyGroup & {
  status: string;
  lesson_days: string | null;
  starts_on: string | null;
  ends_on: string | null;
};
type MarkRow = { student_id: string; lesson_date: string; status: string };
type StudentRow = { id: string; full_name: string | null; phone: string | null };
type Client = DbClient;

async function findStudyGroup(
  supabase: Client,
  businessId: string,
  groupId: string,
): Promise<StudyGroup | null> {
  const { data } = await supabase
    .from("study_groups")
    .select(GROUP_SELECT)
    .eq("id", groupId)
    .eq("business_id", businessId)
    .maybeSingle();
  return (data as StudyGroup | null) ?? null;
}

async function findStudyGroupByName(
  supabase: Client,
  businessId: string,
  name: string,
): Promise<StudyGroup | null> {
  if (!name) return null;
  const { data } = await supabase
    .from("study_groups")
    .select(GROUP_SELECT)
    .eq("name", name)
    .eq("business_id", businessId)
    .maybeSingle();
  return (data as StudyGroup | null) ?? null;
}

/**
 * Yozish uchun guruhni aniqlaydi va o‘qituvchi chegarasini tekshiradi.
 *
 * `groupId` bo‘lsa — shu guruh chegarada bo‘lishi shart (aks holda «topilmadi»:
 * begona guruh bormasligini ochmaymiz). Guruhsiz (eski, nom bo‘yicha) so‘rovga
 * faqat cheklovsiz rol yo‘l oladi; o‘qituvchi nom bersa ham u nom o‘z guruhlaridan
 * bo‘lishi kerak.
 */
async function resolveMarkGroup(
  supabase: Client,
  businessId: string,
  scope: StudyScope,
  groupId: string | undefined,
  groupName: string | undefined,
): Promise<StudyGroup | null> {
  if (groupId) {
    const group = await findStudyGroup(supabase, businessId, groupId);
    if (!group) throw new Error("Guruh topilmadi — sahifani yangilang.");
    if (!scopeAllows(scope, group.id)) throw new Error(scopeDeniedMessage());
    return group;
  }
  if (scope.unrestricted) return null;
  const byName = await findStudyGroupByName(supabase, businessId, groupName ?? "");
  if (byName && scopeAllows(scope, byName.id)) return byName;
  throw new Error(scopeDeniedMessage());
}

/**
 * Belgi bizning o'quvchimizga yoziladi. RLS begona qatorni ko'rsatmaydi, lekin
 * bizning davomatimizga begona mijoz ID'sini o'tkazishga to'shmaydi — shuning
 * uchun ro'yxatdagi har bir ID shu biznesning mijozidir deb tekshiramiz.
 */
async function assertOwnStudents(supabase: Client, businessId: string, studentIds: string[]) {
  const uniqueIds = [...new Set(studentIds)];
  const { data: ownStudents, error } = await supabase
    .from("customers")
    .select("id")
    .eq("business_id", businessId)
    .in("id", uniqueIds);
  if (error) throw new Error(error.message);
  if ((ownStudents ?? []).length !== uniqueIds.length) {
    throw new Error("O'quvchilardan biri topilmadi — sahifani yangilab qayta belgilang.");
  }
}

async function studyGroupsFor(supabase: Client, businessId: string): Promise<StudyGroup[]> {
  const { data } = await supabase
    .from("study_groups")
    .select(GROUP_SELECT)
    .eq("business_id", businessId)
    .neq("status", "archived")
    .order("name", { ascending: true });
  return (data ?? []) as StudyGroup[];
}

/**
 * Ro'yxat: guruh tanlansa — shu guruhning faol a'zolari (group_members),
 * tanlanmasa — faol/VIP o'quvchilarning barchasi. Lead'lar davomatga kirmaydi.
 */
export const getAttendanceDay = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ date: DAY, group: GROUP.optional(), groupId: ID.optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requireBusinessId(context.supabase);
    const scope = await studyScopeFor(context.supabase, businessId, context.userId);
    const from = shiftDayIso(data.date, -60);

    const group = data.groupId
      ? await findStudyGroup(context.supabase, businessId, data.groupId)
      : null;
    if (data.groupId && !group) throw new Error("Guruh topilmadi — sahifani yangilang.");
    if (group && !scopeAllows(scope, group.id)) throw new Error(scopeDeniedMessage());
    // O‘qituvchi tanlagan nomi o‘z guruhi bo‘lmasa — nomni boshamiz: begona
    // guruh nomini yuborib belgilarini o‘qib bo‘lmasin.
    const groupName = group?.name ?? (scope.unrestricted ? (data.group ?? "") : "");
    const groups = filterScopedGroups(scope, await studyGroupsFor(context.supabase, businessId));

    // Belgilar `group_name` bo'yicha o'qiladi: eski (qo'lda yozilgan) davomat ham
    // shu ustunda, yangi yozuvlarda esa nom guruhdan olinadi — ikkalasi bir ro'yxatda.
    const marksQuery = context.supabase
      .from("attendance")
      .select("student_id, group_name, status, note, lesson_date")
      .eq("business_id", businessId)
      .eq("group_name", groupName)
      .gte("lesson_date", from)
      .lte("lesson_date", data.date);

    const [membersResult, studentsResult, marksResult] = await Promise.all([
      group
        ? context.supabase
            .from("group_members")
            .select("student_id")
            .eq("group_id", group.id)
            .eq("status", "active")
        : Promise.resolve({ data: [] as { student_id: string }[], error: null }),
      context.supabase
        .from("customers")
        .select("id, full_name, phone, status")
        .eq("business_id", businessId)
        .is("erased_at", null)
        .in("status", ["active", "vip"])
        .order("full_name", { ascending: true })
        .limit(2000),
      marksQuery,
    ]);
    if (studentsResult.error) throw new Error(studentsResult.error.message);
    if (marksResult.error) throw new Error(marksResult.error.message);

    const memberIds = new Set(
      (membersResult.data ?? []).map((row: { student_id: string }) => row.student_id),
    );
    const students = (studentsResult.data ?? []) as StudentRow[];
    const dayMarks = (marksResult.data ?? []).filter(
      (row: { lesson_date: string }) => row.lesson_date === data.date,
    );
    const markedBy = new Map(dayMarks.map((row: { student_id: string }) => [row.student_id, row]));

    // Guruh tanlanmasa: cheklovsiz rol butun biznes ro'yxatini ko'radi, o'qituvchi
    // esa hech narsa — u avval o'z guruhini tanlashi kerak.
    const visibleStudents = group
      ? students.filter((student) => memberIds.has(student.id))
      : scope.unrestricted
        ? students
        : [];
    const roster = visibleStudents.map((student) => {
      const mark = markedBy.get(student.id) as
        { status: (typeof ATTENDANCE_STATUSES)[number]; note: string } | undefined;
      return {
        id: student.id,
        full_name: student.full_name ?? "",
        phone: student.phone ?? "",
        status: mark?.status ?? null,
        note: mark?.note ?? "",
      };
    });

    // Guruhnomasi bo'yicha qolgan eski belgilar ham tanlanishi uchun ular ro'yxatda qoladi.
    const legacyGroups = [
      ...new Set(
        (marksResult.data ?? [])
          .map((row: { group_name: string }) => row.group_name)
          .filter((name: string) => name && !groups.some((entry) => entry.name === name)),
      ),
    ].sort();

    return {
      roster,
      groups,
      legacyGroups,
      date: data.date,
      group: groupName,
      groupId: group?.id ?? null,
      // O‘qituvchi uchun «Barchasi» ro‘yxati ma'noga ega emas: u o‘z guruhlaridan
      // tashqaridagi hech qanday o‘quvchini ko'rmaydi — sahifa shu belgi bilan
      // birinchi guruhni o'zi tanlaydi.
      restricted: !scope.unrestricted,
    };
  });

/** Bir o'quvchining belgisi. `status: null` belgini o'chiradi (qayta o'ylab topilganda). */
export const setAttendanceMark = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        studentId: ID,
        date: DAY,
        group: GROUP.optional(),
        groupId: ID.optional(),
        status: z.enum(ATTENDANCE_STATUSES).nullable(),
        note: z.string().trim().max(200).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "attendance.manage",
      "Davomatni o‘qituvchi, qabul, menejer, admin yoki egasi belgilaydi.",
    );
    const scope = await studyScopeFor(context.supabase, businessId, context.userId);
    const group = await resolveMarkGroup(
      context.supabase,
      businessId,
      scope,
      data.groupId,
      data.group,
    );
    const groupName = group?.name ?? data.group ?? "";

    if (data.status === null) {
      let query = context.supabase
        .from("attendance")
        .delete()
        .eq("business_id", businessId)
        .eq("student_id", data.studentId)
        .eq("lesson_date", data.date)
        .eq("group_name", groupName);
      if (group) query = query.eq("group_id", group.id);
      const { error } = await query;
      if (error) throw new Error(error.message);
      return { ok: true as const };
    }

    const now = new Date().toISOString();
    await assertOwnStudents(context.supabase, businessId, [data.studentId]);
    const { error } = await context.supabase.from("attendance").upsert(
      {
        business_id: businessId,
        student_id: data.studentId,
        lesson_date: data.date,
        group_name: groupName,
        group_id: group?.id ?? null,
        status: data.status,
        note: data.note ?? "",
        marked_by: context.userId,
        updated_at: now,
      },
      { onConflict: CONFLICT },
    );
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** "Barchasini keldi" — ekrandagi ro'yxat bir bosishda yoziladi. */
export const setAttendanceMany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        date: DAY,
        group: GROUP.optional(),
        groupId: ID.optional(),
        status: z.enum(ATTENDANCE_STATUSES).nullable(),
        studentIds: z.array(ID).max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "attendance.manage",
      "Davomatni o‘qituvchi, qabul, menejer, admin yoki egasi belgilaydi.",
    );
    if (!data.studentIds.length) return { ok: true as const, count: 0 };

    const scope = await studyScopeFor(context.supabase, businessId, context.userId);
    const group = await resolveMarkGroup(
      context.supabase,
      businessId,
      scope,
      data.groupId,
      data.group,
    );
    const groupName = group?.name ?? data.group ?? "";

    if (data.status === null) {
      let query = context.supabase
        .from("attendance")
        .delete()
        .eq("business_id", businessId)
        .eq("lesson_date", data.date)
        .eq("group_name", groupName)
        .in("student_id", data.studentIds);
      if (group) query = query.eq("group_id", group.id);
      const { error } = await query;
      if (error) throw new Error(error.message);
      return { ok: true as const, count: data.studentIds.length };
    }

    const now = new Date().toISOString();
    await assertOwnStudents(context.supabase, businessId, data.studentIds);
    const { error } = await context.supabase.from("attendance").upsert(
      data.studentIds.map((studentId: string) => ({
        business_id: businessId,
        student_id: studentId,
        lesson_date: data.date,
        group_name: groupName,
        group_id: group?.id ?? null,
        status: data.status,
        marked_by: context.userId,
        updated_at: now,
      })),
      { onConflict: CONFLICT },
    );
    if (error) throw new Error(error.message);
    return { ok: true as const, count: data.studentIds.length };
  });

/** Haftalik jadval: 7 kun bo'yicha qisqa statistika (davomat ekrani ustidagi tasma). */
export const getAttendanceWeek = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ date: DAY, group: GROUP.optional(), groupId: ID.optional() }).parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requireBusinessId(context.supabase);
    const scope = await studyScopeFor(context.supabase, businessId, context.userId);
    const from = shiftDayIso(data.date, -6);

    const group = data.groupId
      ? await findStudyGroup(context.supabase, businessId, data.groupId)
      : null;
    if (group && !scopeAllows(scope, group.id)) throw new Error(scopeDeniedMessage());
    const groupName = group?.name ?? (scope.unrestricted ? (data.group ?? "") : "");

    const { data: rows, error } = await context.supabase
      .from("attendance")
      .select("lesson_date, status")
      .eq("business_id", businessId)
      .eq("group_name", groupName)
      .gte("lesson_date", from)
      .lte("lesson_date", data.date);
    if (error) throw new Error(error.message);

    const perDay: Record<string, { present: number; total: number }> = {};
    for (const row of rows ?? []) {
      const bucket = (perDay[row.lesson_date] ??= { present: 0, total: 0 });
      bucket.total += 1;
      if (row.status === "present" || row.status === "late") bucket.present += 1;
    }
    return perDay;
  });

/**
 * Davomat hisoboti — tanlangan davr bo'yicha har o'quvchining kelgan/kechikkan/
 * kelmagan/sababli sanog'i va davomat fo'izi.
 *
 * Guruh tanlansa belgilar `group_name` bo'yicha o'qiladi (eski qo'lda yozilgan
 * belgilar ham shu ustunda), tanlanmasa butun biznes bo'yicha yig'iladi — umumiy
 * hisobotda bir guruhga kirmagan belgilar yo'qolmasligi kerak. Guruh tanlanganda
 * qo'shimcha ravishda dars kunlari jadvalidan belgilanmagan darslar ko'rsatiladi:
 * o'qituvchi davomatni unutgan kunlar shu ro'yxatda qoladi.
 */
export const getAttendanceReport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        from: DAY,
        to: DAY,
        group: GROUP.optional(),
        groupId: ID.optional(),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requireBusinessId(context.supabase);
    const scope = await studyScopeFor(context.supabase, businessId, context.userId);
    if (data.from > data.to) throw new Error("Davr noto‘g‘ri: boshlanish sanasi tugashdan keyin bo‘ladi.");
    const daySpan = Math.round((Date.parse(`${data.to}T00:00:00Z`) - Date.parse(`${data.from}T00:00:00Z`)) / 86_400_000) + 1;
    if (daySpan > 370) throw new Error("Hisobot uchun 370 kundan uzun davr tanlamang.");

    const group = data.groupId
      ? await context.supabase
          .from("study_groups")
          .select("id, name, status, lesson_days, starts_on, ends_on")
          .eq("id", data.groupId)
          .eq("business_id", businessId)
          .maybeSingle()
      : null;
    if (group?.error) throw new Error(group.error.message);
    if (data.groupId && !group?.data) throw new Error("Guruh topilmadi — sahifani yangilang.");
    const schedule = (group?.data ?? null) as GroupSchedule | null;
    if (schedule && !scopeAllows(scope, schedule.id)) throw new Error(scopeDeniedMessage());
    const groupName = schedule?.name ?? (scope.unrestricted ? (data.group ?? "") : "");

    let marksQuery = context.supabase
      .from("attendance")
      .select("student_id, lesson_date, status")
      .eq("business_id", businessId)
      .gte("lesson_date", data.from)
      .lte("lesson_date", data.to)
      .limit(20_000);
    if (schedule) marksQuery = marksQuery.eq("group_name", groupName);
    else if (!scope.unrestricted) {
      // Umumiy hisobotda o‘qituvchi faqat o‘z guruhlari nomidagi belgilarni oladi;
      // guruh tanlanmagan cheklovsiz rol esa butun biznes bo‘yicha yig‘adi.
      const ownNames = filterScopedGroups(scope, await studyGroupsFor(context.supabase, businessId)).map(
        (entry) => entry.name,
      );
      marksQuery = marksQuery.in("group_name", ownNames);
    }
    const [marksResult, studentsResult, membersResult] = await Promise.all([
      marksQuery,
      context.supabase
        .from("customers")
        .select("id, full_name, phone")
        .eq("business_id", businessId)
        .is("erased_at", null)
        .limit(2000),
      schedule
        ? context.supabase
            .from("group_members")
            .select("student_id")
            .eq("group_id", schedule.id)
            .eq("status", "active")
            .limit(2000)
        : Promise.resolve({ data: [] as { student_id: string }[], error: null }),
    ]);
    if (marksResult.error) throw new Error(marksResult.error.message);
    if (studentsResult.error) throw new Error(studentsResult.error.message);
    if (membersResult.error) throw new Error(membersResult.error.message);

    const marks = (marksResult.data ?? []) as MarkRow[];
    const names = new Map(
      ((studentsResult.data ?? []) as StudentRow[]).map((student) => [
        student.id,
        { full_name: student.full_name ?? "", phone: student.phone ?? "" },
      ]),
    );
    const countsByStudent = attendanceCountsByStudent(marks);
    const studentIds = new Set<string>(countsByStudent.keys());
    for (const member of (membersResult.data ?? []) as { student_id: string }[]) {
      studentIds.add(member.student_id);
    }

    const markedDays = new Set(marks.map((mark) => mark.lesson_date));
    const totals = attendanceDayCounts(marks);
    const rows = [...studentIds]
      .map((studentId) => {
        const counts = countsByStudent.get(studentId) ?? { present: 0, absent: 0, late: 0, excused: 0 };
        const marked = counts.present + counts.absent + counts.late + counts.excused;
        return {
          student_id: studentId,
          full_name: names.get(studentId)?.full_name ?? "",
          phone: names.get(studentId)?.phone ?? "",
          ...counts,
          marked,
          rate: attendanceRate(counts),
        };
      })
      .sort(
        (a, b) =>
          a.rate - b.rate ||
          b.marked - a.marked ||
          b.absent - a.absent ||
          a.full_name.localeCompare(b.full_name),
      );

    return {
      from: data.from,
      to: data.to,
      group: groupName,
      groupId: schedule?.id ?? null,
      lessons: schedule ? lessonDatesInRange(schedule, data.from, data.to).length : null,
      markedDays: markedDays.size,
      unmarked: schedule
        ? unmarkedLessonDays(schedule, data.from, data.to, markedDays).slice(0, 14)
        : [],
      totals: { ...totals, marked: totals.present + totals.absent + totals.late + totals.excused, students: rows.length },
      rate: attendanceRate(totals),
      rows,
    };
  });
