/**
 * Qayta kelish eslatmasini yuborish tarafi (cron skanerining bir bo'limi).
 *
 * Eslatma iloji boricha bemorning o'ziga ketadi — buning uchun bemor bot bilan
 * allaqachon suhbatlashgan bo'lishi shart (chat identifikatori `conversations`da).
 * Yetmagan yoki umuman bog'lanmagan har bir yozuv qabulxona ro'yxati bilan qoplanadi,
 * shunda klinika ogohlantirilmadan qolmaydi.
 */
import { localDateKey } from "./reminders";
import {
  RECALL_DATE_FIELD,
  RECALL_SCAN_LIMIT,
  localHour,
  patientRecallText,
  recallDue,
  recallOf,
  recallSendWindowOpen,
  staffRecallLine,
  staffRecallText,
  withRecallMark,
} from "./recall";
import { escapeHtml } from "./telegram.server";
import type { DbClient } from "./pg-rest.server";

export interface RecallScanResult {
  /** Bemorning o'ziga yetib borgan eslatmalar. */
  patient: number;
  /** Qabulxona ro'yxati orqali qoplangan yozuvlar. */
  staff: number;
  /** Manzil bo'lmagani uchun belgi qo'ymay qoldirilgan yozuvlar. */
  skipped: number;
}

type DataRecord = Record<string, unknown>;

interface RecallRow {
  id: string;
  business_id: string;
  data: DataRecord | null;
}

function groupByBusiness<T extends { business_id: string }>(rows: T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.business_id);
    if (list) list.push(row);
    else map.set(row.business_id, [row]);
  }
  return map;
}

function patientIdsOf(rows: RecallRow[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    const id = recallOf(row.data).patientId;
    if (id) ids.add(id);
  }
  return [...ids];
}

/** Bemor bot bilan suhbatlashgan bo'lsa — oxirgi suhbatining chat identifikatori. */
async function chatIdsByPatient(db: DbClient, ids: string[]) {
  const empty = new Map<string, string>();
  if (!ids.length) return empty;
  const { data, error } = await db
    .from("conversations")
    .select("customer_id, telegram_chat_id")
    .eq("channel", "telegram")
    .in("customer_id", ids)
    .order("last_message_at", { ascending: false })
    .limit(RECALL_SCAN_LIMIT);
  if (error) {
    console.error("[recall-scan] conversations", error.message);
    return empty;
  }
  const map = new Map<string, string>();
  for (const row of (data ?? []) as unknown as { customer_id: string; telegram_chat_id: string | null }[]) {
    if (row.telegram_chat_id && !map.has(row.customer_id)) map.set(row.customer_id, row.telegram_chat_id);
  }
  return map;
}

/**
 * Ushbu biznesning haqiqiy bemorlari — `crm_records.data`dagi identifikator mijoz
 * tomonidan yozilgani uchun uni bazada tasdiqlamaymiz. `conversations` biznes ustuni
 * yo'q jadval, shuning uchun chat qidiruvi shu tasdiqlangan ro'yxat bo'yicha boradi.
 */
async function ownedPatients(db: DbClient, businessId: string, ids: string[]) {
  const owned = new Set<string>();
  const erased = new Set<string>();
  if (!ids.length) return { owned, erased };
  const { data, error } = await db
    .from("customers")
    .select("id, erased_at")
    .eq("business_id", businessId)
    .in("id", ids)
    .limit(RECALL_SCAN_LIMIT);
  if (error) {
    console.error("[recall-scan] customers", error.message);
    return { owned, erased };
  }
  for (const row of (data ?? []) as unknown as { id: string; erased_at: string | null }[]) {
    if (row.erased_at) erased.add(row.id);
    else owned.add(row.id);
  }
  return { owned, erased };
}

async function clinicName(db: DbClient, businessId: string): Promise<string> {
  const { data, error } = await db.from("businesses").select("name").eq("id", businessId).maybeSingle();
  if (error) return "klinika";
  const name = (data as { name?: string | null } | null)?.name;
  return name && name.trim() ? name.trim() : "klinika";
}

/**
 * Belgini `data` ustuniga qo'yadi. Butun ustun yozilgani uchun yozuv avval qayta
 * o'qiladi — aks holda skaner ishlayotgan zahoti shifokor to'ldirgan maydon o'chib ketadi.
 */
async function markSent(db: DbClient, row: RecallRow, dateKey: string, sentAt: string): Promise<boolean> {
  const { data: fresh, error: readError } = await db
    .from("crm_records")
    .select("data")
    .eq("id", row.id)
    .maybeSingle();
  if (readError) return false;
  const current = (fresh as { data?: DataRecord } | null)?.data ?? row.data;
  const { error } = await db
    .from("crm_records")
    .update({ data: withRecallMark(current, dateKey, sentAt) })
    .eq("id", row.id)
    .eq("business_id", row.business_id);
  return !error;
}

export async function runRecallScan(db: DbClient, now: Date = new Date()): Promise<RecallScanResult> {
  const todayKey = localDateKey(now);
  // Bemorni tunu yarim tuni uyg'otmaymiz: oyna yopiq bo'lsa skaner hech narsa qilmaydi.
  if (!recallSendWindowOpen(localHour(now))) return { patient: 0, staff: 0, skipped: 0 };

  const { data, error } = await db
    .from("crm_records")
    .select("id, business_id, module_key, data")
    .not(`data->>${RECALL_DATE_FIELD}`, "is", null)
    .limit(RECALL_SCAN_LIMIT);
  if (error) {
    console.error("[recall-scan]", error.message);
    return { patient: 0, staff: 0, skipped: 0 };
  }
  const due = ((data ?? []) as unknown as RecallRow[]).filter((row) => recallDue(row.data, todayKey));
  if (!due.length) return { patient: 0, staff: 0, skipped: 0 };

  const [{ notifyBusiness }, single, bot] = await Promise.all([
    import("./telegram-notify.server"),
    import("./single-bot.server"),
    import("./telegram-report.server"),
  ]);
  let token = "";
  try {
    token = single.singleBotToken();
  } catch {
    // Bot kaliti sozlanmagan — bemorga yozib bo'lmaydi, qabulxona ro'yxati ishlaydi.
  }
  const sentAt = now.toISOString();

  let patient = 0;
  let staff = 0;
  let skipped = 0;

  for (const [businessId, rows] of groupByBusiness(due)) {
    const ids = patientIdsOf(rows);
    const { owned } = await ownedPatients(db, businessId, ids);
    const chats = await chatIdsByPatient(db, [...owned]);
    const clinic = escapeHtml(await clinicName(db, businessId));
    const fallback: { row: RecallRow; name: string; date: string }[] = [];

    for (const row of rows) {
      const info = recallOf(row.data);
      const date = info.date;
      if (!date) continue;
      const chat = info.patientId && owned.has(info.patientId) ? chats.get(info.patientId) : undefined;
      if (!token || !chat) {
        fallback.push({ row, name: info.patientName, date });
        continue;
      }
      try {
        await bot.sendMessage(token, chat, patientRecallText(clinic, date));
      } catch (sendError) {
        console.error("[recall-scan] patient send failed", sendError);
        fallback.push({ row, name: info.patientName, date });
        continue;
      }
      if (await markSent(db, row, date, sentAt)) patient += 1;
    }

    if (!fallback.length) continue;
    const lines = fallback.map((entry) => staffRecallLine(entry.date, escapeHtml(entry.name)));
    const delivered = await notifyBusiness(businessId, "booking", staffRecallText(lines));
    if (!delivered) {
      skipped += fallback.length;
      continue;
    }
    for (const entry of fallback) {
      if (await markSent(db, entry.row, entry.date, sentAt)) staff += 1;
    }
  }

  return { patient, staff, skipped };
}
