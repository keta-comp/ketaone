// Ustoz hisoblari: egasi ochadi, ustoz o'z havolasi orqali kiradi.
//
// Ikkala to'siq ham serverda: hisob ochish `members.manage` (ega yoki admin),
// kirish esa parol to'g'riligidan tashqari yadroning o'zi qaytargan ish joyidagi
// rolni ham tekshiradi. Shuning uchun boshqa roldagi hisob bu sahifaga kirmaydi,
// xatto parolini bilsa ham.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { requirePermission } from "./guards.server";
import { teacherLoginOutcome, type TeacherLoginOutcome } from "./teacher-account";
import { ROLE_LABELS, type MemberRole } from "./roles";

const emailSchema = z.string().trim().email().max(200);

/** Ustozning kirish manzili — egasi shu havolani beradi, asosiy `/auth` emas. */
export const TEACHER_SIGN_IN_PATH = "/ustoz";

function refusalMessage(outcome: TeacherLoginOutcome): string {
  if (outcome.status === "no_workspace")
    return "Bu hisob hech qanday jamoaga ulanmagan — egangizdan so'rab qayta urinling.";
  if (outcome.status === "other_role") {
    const label = outcome.role ? ROLE_LABELS[outcome.role] : null;
    return label
      ? `Bu hisob «${label}» roli uchun — unda KetaOne kabinasidan kiring.`
      : "Bu hisob ustoz roli uchun emas — KetaOne kabinasidan kiring.";
  }
  return "Kirishga ruxsat yo'q.";
}

/**
 * Ustoz uchun kirish hisobi ochish.
 *
 * Ro'yxatdan o'tish triggeri har yangi hisobga bo'sh biznes ochadi va yadro
 * eng birinchi yozuvni ish joyi deb oladi — bo'sh biznes qolsa, ustoz o'zini
 * egasi bo'lgan bo'sh kabinaga tushardi. Shuning uchun u yozuv o'chiriladi,
 * so'ng ustoz egasining biznesiga `teacher` a'zosiga aylanadi.
 */
export const createTeacherAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        fullName: z.string().trim().min(2).max(120),
        email: emailSchema,
        password: z.string().min(8).max(200),
        employeeId: z.string().uuid().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "members.manage",
      "Ustoz hisobini faqat egasi yoki admin ochadi.",
    );
    const email = data.email.trim().toLowerCase();
    const { authUserExists, attachTeacherMember, clearAutoFoundedBusinesses } =
      await import("./teacher-account.server");
    if (await authUserExists(email))
      throw new Error("Bu email allaqachon KetaOne'da — ustozga boshqa email bering.");

    const { createSessionBySignUp, dropSession } = await import("./auth.server");
    const account = await createSessionBySignUp({
      email,
      password: data.password,
      name: data.fullName,
    });
    if (!account.userId) throw new Error("Hisob ochilmadi — qayta urinib ko'ring.");
    // Ochilgan sessiya egasining brauzeriga tushmasligi kerak: uni darhol yopamiz.
    await dropSession(account.cookie);

    try {
      await clearAutoFoundedBusinesses(account.userId);
      await attachTeacherMember(businessId, account.userId);
    } catch (error) {
      const { deleteAccount } = await import("./super-admin.server");
      await deleteAccount(account.userId).catch(() => undefined);
      throw error;
    }

    // Bog'langan xodim — ustozning guruhlari shu yozuv orqali topiladi.
    if (data.employeeId) {
      const { data: staff, error: staffError } = await context.supabase
        .from("employees")
        .select("id")
        .eq("business_id", businessId)
        .eq("id", data.employeeId)
        .maybeSingle();
      if (staffError) throw new Error(staffError.message);
      if (!staff) throw new Error("Xodim topilmadi — ro'yxatdan qayta tanlang.");
      const { error } = await context.supabase
        .from("employees")
        .update({ user_id: account.userId })
        .eq("id", data.employeeId)
        .eq("business_id", businessId);
      if (error)
        throw new Error(
          error.code === "23505" ? "Bu xodim allaqachon boshqa hisobga bog'langan." : error.message,
        );
    }

    const { logActivity } = await import("./activity.server");
    await logActivity(context.supabase, {
      entityType: "member",
      entityId: account.userId,
      action: "teacher_account_created",
      detail: `${email} — ${ROLE_LABELS.teacher}`,
      actorUserId: context.userId,
    });
    return { ok: true, email, signInPath: TEACHER_SIGN_IN_PATH };
  });

/**
 * Ustozlarning alohida kirishi.
 *
 * Parol tekshiruvidan keyin sessiya hali brauzerga yozilmaydi: avval yadroning
 * o'zi qaysi ish joyini berishi va u yerda rol `teacher`-mi tekshiriladi. Rad
 * etilsa ochilgan sessiya yopiladi — token qo'lda qolmaydi.
 */
export const teacherSignIn = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        email: emailSchema,
        password: z.string().min(1).max(200),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { adoptSession, dropSession, resolveSessionByPassword } = await import("./auth.server");
    const session = await resolveSessionByPassword({
      email: data.email.trim().toLowerCase(),
      password: data.password,
    });

    let outcome: TeacherLoginOutcome;
    try {
      const { userClient } = await import("./pg-rest.server");
      const db = userClient(session.userId);
      const { requireBusinessId } = await import("./tenant.server");
      const businessId = await requireBusinessId(db);
      const { data: role, error } = await db.rpc("business_role", { _business_id: businessId });
      if (error) throw new Error(error.message);
      outcome = teacherLoginOutcome(businessId, (role ?? null) as MemberRole | null);
    } catch (error) {
      await dropSession(session.cookie);
      throw error;
    }

    if (outcome.status !== "allowed") {
      await dropSession(session.cookie);
      throw new Error(refusalMessage(outcome));
    }
    adoptSession(session.cookie);
    return { ok: true as const };
  });
