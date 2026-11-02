/**
 * O‘qituvchi uchun ko‘rish chegarasi (sof, brauzerda tekshiriladi).
 *
 * Rol modeli `can()` faqat ruxsatni aytadi, lekin «o‘qituvchi faqat o‘z
 * guruhlarini ko‘radi» degani qatorlarni ham qisqartirishni talab qiladi.
 * Bu yerda server funksiyasi topib kelgan ID to‘plami saqlanadi; qaysi guruh
 * ko‘rinishi shu yerda hal qilinadi, shuning uchun mantiq unit-test bilan
 * qoplanadi. Boshqa rollar `unrestricted` — ular uchun bu funksiya hech narsani
 * o‘zgartirmaydi va boshqa biznes yo‘nalishlariga tegizmaydi.
 */
export type StudyScope =
  | { readonly unrestricted: true }
  | { readonly unrestricted: false; readonly groupIds: ReadonlySet<string> };

/** Egasi/admin/menejer/kassir/qabul: butun biznes ko‘rinadi. */
export function fullScope(): StudyScope {
  return { unrestricted: true };
}

/** O‘qituvchi: faqat sanab o‘tilgan guruh ID‘lari. */
export function ownGroupScope(groupIds: Iterable<string>): StudyScope {
  return { unrestricted: false, groupIds: new Set(groupIds) };
}

export function scopeAllows(scope: StudyScope, groupId: string | null | undefined): boolean {
  if (scope.unrestricted) return true;
  return Boolean(groupId && scope.groupIds.has(groupId));
}

/**
 * `requireScope` uchun xabar matni — o‘qituvchi begona guruhlarni so‘rasa
 * «topilmadi» deyiladi, chunki RLS ham shunday ko‘rsatadi: biz begona ma'lumot
 * borligini ochmaymiz.
 */
export function scopeDeniedMessage(): string {
  return "Guruh topilmadi — sahifani yangilang.";
}

export function filterScopedGroups<T extends { id: string }>(scope: StudyScope, groups: T[]): T[] {
  if (scope.unrestricted) return groups;
  return groups.filter((group) => scope.groupIds.has(group.id));
}

/**
 * Chegaradagi o‘quvchi ID‘lari to‘plami. `null` — cheklov yo‘q (butun biznes).
 * Bo‘sh to‘plam — o‘qituvchining guruhi yo‘q, hech kim ko‘rinmaydi.
 */
export function scopedStudentIds(
  scope: StudyScope,
  roster: readonly { group_id: string; student_id: string }[],
): Set<string> | null {
  if (scope.unrestricted) return null;
  const students = new Set<string>();
  for (const row of roster) {
    if (scope.groupIds.has(row.group_id)) students.add(row.student_id);
  }
  return students;
}
