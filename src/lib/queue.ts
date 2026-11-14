/**
 * Elektron navbat — bugungi qabullardan navbat ro'yxatini chiqaradigan sof hisob.
 *
 * Manzil — qabulxonadagi yoki devordagi ekran: raqam, vaqt, xizmat va usta/shifokor.
 * Tashxis yoki bemorning shaxsiy ma'lumoti bu yerga kirmaydi, shuning uchun ro'yxat
 * odam ko'z oldida turadi.
 *
 * Manba — `appointments` jadvali: bekor qilingan va kelmagan yozuvlar navbatga
 * sanalmaydi, qolganlari boshlanish vaqti bo'yicha 1…N raqam oladi.
 */

/** Ekranda ko'rinadigan holatlar: «Bekor qilindi» va «Kelmadi» navbat emas. */
const QUEUE_STATUSES: ReadonlySet<string> = new Set(["new", "confirmed", "arrived", "completed"]);

export type QueueState = "waiting" | "serving" | "done";

/** `appointments`dan olingan xom qator — faqat ekranga kerakli ustunlar. */
export interface QueueSourceRow {
  id: string;
  starts_at: string;
  status: string;
  /** Bog'langan obyektlar `listAppointments` tanlamasidagi nomlar (`services`, `customers`…). */
  services?: { name?: string | null } | null;
  customers?: { full_name?: string | null } | null;
  employees?: { full_name?: string | null } | null;
}

export interface QueueTicket {
  id: string;
  /** Navbat raqami — kun bo'yicha tartib raqami (1 dan boshlanadi). */
  number: number;
  /** Raqamning ekrandagi ko'rinishi: `07` — bittalik raqam chaqmasdan turadi. */
  label: string;
  time: string;
  person: string;
  service: string;
  staff: string;
  state: QueueState;
}

export interface QueueBoard {
  /** Hozir ichkarida turganlar («Keldi»). */
  serving: QueueTicket[];
  /** Kutayotganlar — yaqinlashish tartibida. */
  waiting: QueueTicket[];
  /** Bajarilganlar — ekranda faqat soni ko'rinadi. */
  done: number;
  /** Navbatda turgan umumiy son (kutilayotgan + ichkaridagi). */
  pending: number;
  /** Keyingi chiqadigan raqam — bo'lim boshlig'i «kim navbatda» ni bir qarashda biladi. */
  next: QueueTicket | null;
}

function personNameOf(row: QueueSourceRow): string {
  return (row.customers?.full_name ?? "").trim();
}

function staffNameOf(row: QueueSourceRow): string {
  return (row.employees?.full_name ?? "").trim();
}

function serviceNameOf(row: QueueSourceRow): string {
  return (row.services?.name ?? "").trim();
}

function stateOf(status: string): QueueState {
  if (status === "arrived") return "serving";
  if (status === "completed") return "done";
  return "waiting";
}

/** Soatni biznes soat mintaqasida o'qish mumkin bo'lgan vaqtga aylantiradi. */
function timeLabel(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit" }).format(date);
}

/**
 * Bugungi qabullardan navbat to'plami. Raqam vaqt tartibidan chiqadi, shuning uchun
 * qatorlar kelib tushishiga qaramay bir xil kun bir xil raqamlarni beradi.
 */
export function buildQueueBoard(rows: QueueSourceRow[], timeZone = "Asia/Tashkent"): QueueBoard {
  const inQueue = rows
    .filter((row) => QUEUE_STATUSES.has(row.status))
    .slice()
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const tickets: QueueTicket[] = inQueue.map((row, index) => ({
    id: row.id,
    number: index + 1,
    label: String(index + 1).padStart(2, "0"),
    time: timeLabel(row.starts_at, timeZone),
    person: personNameOf(row),
    service: serviceNameOf(row),
    staff: staffNameOf(row),
    state: stateOf(row.status),
  }));

  const serving = tickets.filter((ticket) => ticket.state === "serving");
  const waiting = tickets.filter((ticket) => ticket.state === "waiting");
  const done = tickets.filter((ticket) => ticket.state === "done").length;

  return {
    serving,
    waiting,
    done,
    pending: serving.length + waiting.length,
    next: waiting[0] ?? null,
  };
}
