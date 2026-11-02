import type { DbClient } from "./pg-rest.server";
import type { MemberRole } from "./roles";
import { fullScope, ownGroupScope, type StudyScope } from "./teacher-scope";

/**
 * Kelgan so‘rovning ko‘rish chegarasi: `teacher` roliga tushilsa — faqat o‘sha
 * xodim yuritadigan guruhlar, aks holda butun biznes.
 *
 * Zanjir: login (`user_id`) → `employees.user_id` → `study_groups.teacher_id`.
 * Ikkala bog‘lam ham `business_id` ichida qidiriladi. O‘qituvchi xodimga bog‘lanmagan
 * bo‘lsa (yoki uning guruhi bo‘lmasa) bo‘sh to‘plam qaytadi — fail-closed, ya'ni
 * bog‘lanmagan hisob hech qanday guruh/ma'lumotni ko‘rmaydi.
 */
export async function resolveStudyScope(
  supabase: DbClient,
  businessId: string,
  userId: string,
  role: MemberRole | null,
): Promise<StudyScope> {
  if (role !== "teacher") return fullScope();

  const { data: employee, error: employeeError } = await supabase
    .from("employees")
    .select("id")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .maybeSingle();
  if (employeeError) throw new Error(employeeError.message);
  if (!employee) return ownGroupScope([]);

  const { data: groups, error: groupsError } = await supabase
    .from("study_groups")
    .select("id")
    .eq("business_id", businessId)
    .eq("teacher_id", (employee as { id: string }).id);
  if (groupsError) throw new Error(groupsError.message);
  return ownGroupScope(((groups ?? []) as { id: string }[]).map((group) => group.id));
}

/** Rolni o‘qib, chegarani bir bosishda qaytaradi — GET funksiyalar uchun. */
export async function studyScopeFor(
  supabase: DbClient,
  businessId: string,
  userId: string,
): Promise<StudyScope> {
  const { data: role, error } = await supabase.rpc("business_role", { _business_id: businessId });
  if (error) throw new Error(error.message);
  return resolveStudyScope(supabase, businessId, userId, (role ?? null) as MemberRole | null);
}

/**
 * Chegaradagi o‘quvchilar ID ro‘yxati — CRM ro‘yxatlari shu qatorga qisqartiriladi.
 *
 * `null` — cheklov yo‘q (egasi/admin/menejer/kassir/qabul), ya'ni so‘rov eski
 * holicha butun biznesni qaytaradi. Ro‘yxat `in()` parametri SQL bag‘lamiga
 * tushadi, shuning uchun uzunligi so‘rov URL‘iga ta'sir qilmaydi.
 */
export async function studyStudentIds(
  supabase: DbClient,
  businessId: string,
  scope: StudyScope,
): Promise<string[] | null> {
  if (scope.unrestricted) return null;
  if (!scope.groupIds.size) return [];

  const { data, error } = await supabase
    .from("group_members")
    .select("student_id")
    .eq("business_id", businessId)
    .in("group_id", [...scope.groupIds])
    .eq("status", "active")
    .limit(5000);
  if (error) throw new Error(error.message);
  return [...new Set(((data ?? []) as { student_id: string }[]).map((row) => row.student_id))];
}
