import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { logActivity } from "./activity.server";
import { requirePermission } from "./guards.server";
import { seatsLeft } from "./groups";
import type { DbClient } from "./pg-rest.server";
import { phoneCore } from "./phone";
import { IMPORT_MAX_ROWS, validateStudent, type ParsedStudent } from "./student-import";

type Client = DbClient;

const ID = z.string().uuid();
const DENIED = "O‘quvchilarni import faqat mijoz bilan ishlaydigan xodim qiladi.";

/** Bir vaqtning o'zida shuncha yozuv: 1000 qatorni ketma-ket yozish sessiyani cho'zadi. */
const CONCURRENCY = 10;
const PAGE_SIZE = 1000;
const MAX_CUSTOMER_PAGES = 20;

type GroupRow = { id: string; name: string; capacity: number | string | null; status: string };
type PhoneEntry = { id: string; full_name: string | null };

export type StudentImportPreviewRow = ParsedStudent & {
  /** Bazada shu raqamli mijoz bor — yangi yozuv ochilmaydi, o'sha bog'lanadi. */
  duplicate_of: string | null;
  group_id: string | null;
  /** Faylda guruh nomi yozilgan, lekin biznesda bunday guruh yo'q. */
  group_missing: boolean;
};

export type StudentImportIssue = {
  line: number;
  full_name: string;
  /** Tarjima kaliti; dinamik qiymatlar `params`da — matn serverda yig'ilmaydi. */
  message: string;
  params?: Record<string, string | number>;
};

function groupNameKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

async function inBatches<T, R>(
  items: readonly T[],
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (let start = 0; start < items.length; start += CONCURRENCY) {
    const chunk = items.slice(start, start + CONCURRENCY);
    out.push(...(await Promise.all(chunk.map((item, offset) => worker(item, start + offset)))));
  }
  return out;
}

/**
 * Takrorlarni telefon yadrosi bo'yicha topamiz. Bitta `in` so'rovi 1000 raqamning
 * barcha ko'rinishini sig'dirmaydi, shuning uchun biznes mijozlari sahifalab o'qiladi.
 */
async function loadPhoneIndex(supabase: Client, businessId: string): Promise<Map<string, PhoneEntry>> {
  const index = new Map<string, PhoneEntry>();
  for (let page = 0; page < MAX_CUSTOMER_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data, error } = await supabase
      .from("customers")
      .select("id, full_name, phone")
      .eq("business_id", businessId)
      .is("erased_at", null)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { id: string; full_name: string | null; phone: string | null }[];
    for (const row of rows) {
      const core = phoneCore(row.phone);
      if (core.length >= 9 && !index.has(core)) index.set(core, { id: row.id, full_name: row.full_name });
    }
    if (rows.length < PAGE_SIZE) break;
  }
  return index;
}

async function loadGroups(supabase: Client, businessId: string): Promise<GroupRow[]> {
  const { data, error } = await supabase
    .from("study_groups")
    .select("id, name, capacity, status")
    .eq("business_id", businessId)
    .neq("status", "archived")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []) as GroupRow[];
}

async function loadActiveCounts(supabase: Client, businessId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("business_id", businessId)
    .eq("status", "active")
    .limit(20_000);
  if (error) throw new Error(error.message);
  const counts = new Map<string, number>();
  for (const row of (data ?? []) as { group_id: string }[]) {
    counts.set(row.group_id, (counts.get(row.group_id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Import ko'rinishi: fayl o'qiladi, har bir qator tekshiriladi va bazadagi
 * takrorlar/guruhlar belgilanadi. Hech narsa yozilmaydi — foydalanuvchi
 * ro'yxatni ko'rib, keyin tasdiqlaydi.
 */
export const previewStudentImport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ file: z.string().min(1).max(3_000_000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(context.supabase, "sales.manage", DENIED);
    const { readStudentSheet } = await import("./student-import.server");
    const sheet = readStudentSheet(data.file);

    const [phoneIndex, groups, counts] = await Promise.all([
      loadPhoneIndex(context.supabase, businessId),
      loadGroups(context.supabase, businessId),
      loadActiveCounts(context.supabase, businessId),
    ]);
    const groupByKey = new Map(groups.map((group) => [groupNameKey(group.name), group]));

    const students: StudentImportPreviewRow[] = sheet.students.map((student) => {
      const match = student.group_name ? groupByKey.get(groupNameKey(student.group_name)) : undefined;
      const core = phoneCore(student.phone);
      const duplicate = core.length >= 9 ? phoneIndex.get(core) : undefined;
      return {
        ...student,
        duplicate_of: duplicate ? (duplicate.full_name ?? "Mavjud mijoz") : null,
        group_id: match?.id ?? null,
        group_missing: Boolean(student.group_name) && !match,
      };
    });

    return {
      students,
      errors: sheet.errors,
      dropped: sheet.dropped,
      groups: groups.map((group) => ({
        id: group.id,
        name: group.name,
        seats_left: seatsLeft(group.capacity, counts.get(group.id) ?? 0),
      })),
      totals: {
        total: students.length,
        ready: students.filter((row) => !row.errors.length && !row.duplicate_of).length,
        existing: students.filter((row) => !row.errors.length && row.duplicate_of).length,
        invalid: students.filter((row) => row.errors.length > 0).length,
        repeats: students.filter((row) => row.repeatInFile).length,
      },
    };
  });

const rowInput = z.object({
  full_name: z.string().max(200),
  phone: z.string().max(40).default(""),
  email: z.string().max(200).default(""),
  location: z.string().max(300).default(""),
  notes: z.string().max(1500).default(""),
  birth_date: z.string().max(40).default(""),
  group_name: z.string().max(120).default(""),
  monthly_price: z.number().nullable().default(null),
});

/**
 * Tasdiqlangan ro'yxatni yozish. Har bir qator serverda qayta tekshiriladi —
 * mijozdan kelgan matnga ishonilmaydi. Tranzaksiya yo'q: qator-qator yoziladi,
 * xatolar yig'ilib, natijada aniq hisobot qaytariladi.
 */
export const importStudents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        rows: z.array(rowInput).min(1).max(IMPORT_MAX_ROWS),
        /** Faylda guruh ko'rsatilmagan qatorlar shu guruhga tushadi. */
        groupId: ID.optional(),
        /** Bir raqamli ikkinchi yozuvga ijozat (oila a'zolari). */
        includeDuplicates: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const businessId = await requirePermission(sb, "sales.manage", DENIED);

    const [phoneIndex, groups, counts] = await Promise.all([
      loadPhoneIndex(sb, businessId),
      loadGroups(sb, businessId),
      loadActiveCounts(sb, businessId),
    ]);
    const groupByKey = new Map(groups.map((group) => [groupNameKey(group.name), group]));
    const fallbackGroup = data.groupId ? groups.find((group) => group.id === data.groupId) : undefined;
    if (data.groupId && !fallbackGroup) throw new Error("Guruh topilmadi — ro‘yxatdan qayta tanlang.");

    const issues: StudentImportIssue[] = [];
    const noteIssue = (
      line: number,
      full_name: string,
      message: string,
      params?: Record<string, string | number>,
    ) => {
      if (issues.length < 50) issues.push({ line, full_name, message, ...(params ? { params } : {}) });
    };

    type Ready = { student: ParsedStudent; groupId: string | null; existingId: string | null };
    const ready: Ready[] = [];
    let failed = 0;

    for (const [index, row] of data.rows.entries()) {
      const line = index + 2;
      const student = validateStudent({ ...row, line });
      if (student.errors.length) {
        failed += 1;
        for (const message of student.errors) noteIssue(line, student.full_name, message);
        continue;
      }
      const core = phoneCore(student.phone);
      const duplicate = core.length >= 9 ? phoneIndex.get(core) : undefined;
      const match = student.group_name ? groupByKey.get(groupNameKey(student.group_name)) : undefined;
      const group = match ?? fallbackGroup;
      if (student.group_name && !match && !fallbackGroup) {
        noteIssue(line, student.full_name, "Guruh topilmadi: {group}", { group: student.group_name });
      }
      // Mavjud o'quvchi qayta ochilmaydi: o'sha yozuv guruhga bog'lanadi.
      ready.push({
        student,
        groupId: group?.id ?? null,
        existingId: duplicate && !data.includeDuplicates ? duplicate.id : null,
      });
    }

    const now = new Date().toISOString();
    let created = 0;
    let existing = 0;

    const written = await inBatches(ready, async (entry) => {
      if (entry.existingId) {
        existing += 1;
        return { ...entry, studentId: entry.existingId };
      }
      const { student } = entry;
      const { data: inserted, error } = await sb
        .from("customers")
        .insert({
          business_id: businessId,
          full_name: student.full_name,
          phone: student.phone || null,
          email: student.email || null,
          location: student.location || null,
          notes: student.notes || null,
          birth_date: student.birth_date || null,
          status: "active",
          source: "manual",
        } as never)
        .select("id")
        .single();
      if (error || !inserted) {
        failed += 1;
        noteIssue(student.line, student.full_name, error?.message ?? "Yozuv yaratilmadi");
        return { ...entry, studentId: null };
      }
      created += 1;
      // Shu faylning keyingi qatorlari shu raqamni takror deb bilishi kerak.
      const core = phoneCore(student.phone);
      if (core.length >= 9 && !phoneIndex.has(core)) {
        phoneIndex.set(core, { id: inserted.id, full_name: student.full_name });
      }
      return { ...entry, studentId: inserted.id as string };
    });

    // Guruhga biriktirish: joy chegarasi oldindan hisoblanadi, keyin yoziladi.
    type Seat = { studentId: string; price: number | null; line: number; full_name: string };
    const byGroup = new Map<string, Seat[]>();
    for (const entry of written) {
      if (!entry.studentId || !entry.groupId) continue;
      const list = byGroup.get(entry.groupId) ?? [];
      if (!list.some((item) => item.studentId === entry.studentId)) {
        list.push({
          studentId: entry.studentId,
          price: entry.student.monthly_price,
          line: entry.student.line,
          full_name: entry.student.full_name,
        });
      }
      byGroup.set(entry.groupId, list);
    }

    let assigned = 0;
    for (const [groupId, list] of byGroup) {
      const group = groups.find((entry) => entry.id === groupId);
      if (!group) continue;
      const { data: memberRows, error } = await sb
        .from("group_members")
        .select("student_id, status")
        .eq("business_id", businessId)
        .eq("group_id", groupId);
      if (error) throw new Error(error.message);
      const known = new Map(
        ((memberRows ?? []) as { student_id: string; status: string }[]).map((row) => [
          row.student_id,
          row.status,
        ]),
      );
      const activeCount = [...known.values()].filter((status) => status === "active").length;
      const fresh = list.filter((item) => known.get(item.studentId) !== "active");
      const left = seatsLeft(group.capacity, activeCount);
      const fitting = left === null ? fresh : fresh.slice(0, Math.max(left, 0));
      for (const item of fresh.slice(fitting.length)) {
        noteIssue(item.line, item.full_name, "“{group}” guruhida joy qolmadi", { group: group.name });
      }

      await inBatches(fitting, async (item) => {
        const reactivating = known.has(item.studentId);
        // Arxivdan qaytayotgan a'zoning shaxsiy narxi faylda narx bo'lmasa saqlanadi.
        const payload = {
          status: "active",
          updated_at: now,
          ...(item.price !== null || !reactivating ? { monthly_price: item.price } : {}),
        };
        const query = reactivating
          ? sb
              .from("group_members")
              .update(payload as never)
              .eq("business_id", businessId)
              .eq("group_id", groupId)
              .eq("student_id", item.studentId)
          : sb.from("group_members").insert({
              ...payload,
              group_id: groupId,
              student_id: item.studentId,
              business_id: businessId,
              joined_at: now,
            } as never);
        const { error: writeError } = await query;
        if (writeError) {
          noteIssue(item.line, item.full_name, "Guruhga biriktirilmadi: {reason}", {
            reason: writeError.message,
          });
          return;
        }
        assigned += 1;
      });
    }

    await logActivity(sb, {
      entityType: "customer",
      action: "students_imported",
      detail: `Import: ${created} ta yangi o‘quvchi, ${existing} tasi mavjud, ${assigned} ta guruhga biriktirildi`,
      actorUserId: context.userId,
    });

    return { created, existing, failed, assigned, issues };
  });