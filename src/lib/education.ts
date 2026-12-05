/**
 * O‘quv markazi ko‘rsatkichlarining sof hisob-kitobi.
 *
 * Oylik to‘lovlar alohida jadvalga yozilmaydi — `payments` jadvalida `group_id`
 * va `period_month` bilan yuritilgan yozuv shu oyning hisob-kitabidir, shuning
 * uchun bu funksiyalar shu jadval qatorlarini hisoblaydi.
 */

import { ATTENDANCE_STATUSES, type AttendanceStatus } from "./attendance";

export type TuitionRow = { status: string; amount: string | number | null };
export type TuitionTotals = {
  /** Yig‘ilgan pul: to‘langan va qisman to‘lovlar. */
  collected: number;
  /** To‘lanmagan qoldiq (o‘quvchilar qarzdorligi). */
  debt: number;
  /** Qoldiq yozuvlari soni — nechta o‘quvchi hali to‘lamagani. */
  debtCount: number;
  /** Rejalashgan oylik: yig‘ilgan + qoldiq. */
  planned: number;
};

/**
 * `refunded` qaytarilgan pul — u ham yig‘ilgan emas, shuning uchun ikkala
 * tomondan ham chiqarib tashlanadi. `cancelled` — bekor qilingan hisob: u necha
 * yig‘ilgan, necha kutilayotgan daromad hisoblanadi (mijoz ma'lumotlari
 * o'chirilganda shu holatga o'tkaziladi). Noma'lum holatdagi qator qoldiq
 * hisoblanadi: xavfsiz tomon — egasi to‘lanmagan deb ko‘radi, to‘langan deb
 * ko‘rmaydi.
 */
export function tuitionTotals(rows: TuitionRow[]): TuitionTotals {
  let collected = 0;
  let debt = 0;
  let debtCount = 0;
  for (const row of rows) {
    const amount = Math.max(Number(row.amount) || 0, 0);
    if (row.status === "refunded" || row.status === "cancelled") continue;
    if (row.status === "paid" || row.status === "partial") {
      collected += amount;
      continue;
    }
    debt += amount;
    debtCount += 1;
  }
  return { collected, debt, debtCount, planned: collected + debt };
}

export type GroupRosterRow = { group_id: string; student_id: string };

/** Necha o‘quvchi kamida bitta faol guruhda yurgani — a'zolik takrorlanmasligi kerak. */
export function enrolledStudentCount(rows: GroupRosterRow[]): number {
  return new Set(rows.map((row) => row.student_id)).size;
}

export type AttendanceDayRow = { status: string };

export type AttendanceDayCounts = {
  present: number;
  absent: number;
  late: number;
  excused: number;
};

/**
 * Bugungi belgilarning tarozisi. Belgilanmagan qatorlar (holati noma'lum)
 * hisobga olinmaydi — ular hisobotni buzmasligi kerak.
 */
export function attendanceDayCounts(rows: AttendanceDayRow[]): AttendanceDayCounts {
  const counts: AttendanceDayCounts = { present: 0, absent: 0, late: 0, excused: 0 };
  for (const row of rows) {
    const status = row.status as AttendanceStatus;
    if ((ATTENDANCE_STATUSES as readonly string[]).includes(status)) counts[status] += 1;
  }
  return counts;
}

/**
 * Davomat fo'izi: kelgan + kechikkan qatorlarning belgilangan qatorlarga nisbati.
 * Belgisi yo'q o'quvchida 0 qaytadi — "barchasiga kelgan" deb ko'rsatish xato.
 */
export function attendanceRate(counts: AttendanceDayCounts): number {
  const marked = counts.present + counts.absent + counts.late + counts.excused;
  if (!marked) return 0;
  return Math.round(((counts.present + counts.late) / marked) * 100);
}

export type StudentMarkRow = { student_id: string; status: string };

/**
 * Hisobot uchun o'quvchi bo'yicha belgilar. Har qator bitta dars — shuning uchun
 * sanalgan `marked` shu davrdagi o'quvchi qatnashgan darslar soniga teng.
 */
export function attendanceCountsByStudent(
  rows: StudentMarkRow[],
): Map<string, AttendanceDayCounts> {
  const counts = new Map<string, AttendanceDayCounts>();
  for (const row of rows) {
    const current = counts.get(row.student_id) ?? { present: 0, absent: 0, late: 0, excused: 0 };
    const status = row.status as AttendanceStatus;
    if ((ATTENDANCE_STATUSES as readonly string[]).includes(status)) current[status] += 1;
    counts.set(row.student_id, current);
  }
  return counts;
}

export type StudentMonthStatus = { paid: number; balance: number; invoiced: boolean };

/**
 * O‘quvchining bir guruhdagi shu oy holati: oylik hisoblanganmi, qancha yig‘ilgan
 * va qancha qoldiq. Qoldiq narxdan yig‘ilganni ayiradi, lekin nolga tushiriladi —
 * ortiqcha to‘lov boshqa oyning qarzin yopmaydi.
 */
export function studentMonthStatus(rows: TuitionRow[], price: number): StudentMonthStatus {
  const totals = tuitionTotals(rows);
  return {
    paid: totals.collected,
    balance: Math.max(price - totals.collected, 0),
    invoiced: totals.collected + totals.debt > 0,
  };
}

export type TuitionLedgerRow = { id: string; status: string; amount: number };

export type TuitionPaymentPlan = {
  /** Xato bo‘lsa hech qanday yozuv ishlanmaydi. */
  error: "no_price" | "no_amount" | "over" | null;
  collected: number;
  outstanding: number;
  /** Shu oyga ochilgan hisob yozuvi (`pending`) — bo‘lmasa null. */
  openId: string | null;
  /** Hisob to‘liq yopiladimi (qisman to‘lovda `reduceTo` ishlatiladi). */
  settle: boolean;
  /** Qisman to‘lovda ochiq hisobning qolgan summasi; hisobsiz to‘lovda null. */
  reduceTo: number | null;
  /** Yig‘ilgan pulni yozish kerak bo‘lgan yangi `paid` qator summasi (0 — kerak emas). */
  paidRowAmount: number;
};

/**
 * Oylik to‘lovni hisob kitobga qo‘shish rejasi.
 *
 * `payments`dagi oylik yozuvi ikki xil bo‘lishi mumkin: `pending` — hali to‘lanmagan
 * hisob (summasi qarz), `paid`/`partial` — yig‘ilgan pul. Shuning uchun qisman
 * to‘lov hisob yozuvini qisqartiradi va yig‘ilganini alohida `paid` qatoriga yozadi;
 * to‘liq to‘lov hisobni `paid` holatiga o‘tkazadi. Bitta (guruh, o‘quvchi, oy) uchun
 * ochiq hisob bitta — bazadagi unikal indeks shuni kafolatlaydi, shuning uchun
 * ro‘yxatdagi birinchi ochiq qatorga tayanamiz. `cancelled` — bekor qilingan hisob:
 * u ochiq hisob emas, keyin to‘lov qilingancha pul oddiy `paid` qatoriga yoziladi.
 */
export function planTuitionPayment(
  rows: TuitionLedgerRow[],
  price: number,
  amount: number,
): TuitionPaymentPlan {
  const collected = rows
    .filter((row) => row.status === "paid" || row.status === "partial")
    .reduce((sum, row) => sum + Math.max(Math.round(row.amount), 0), 0);
  const open = rows.find(
    (row) =>
      row.status !== "paid" &&
      row.status !== "partial" &&
      row.status !== "refunded" &&
      row.status !== "cancelled",
  );
  const monthly = Math.round(Number(price) || 0);
  const outstanding = Math.max(monthly - collected, 0);
  const plan: Omit<TuitionPaymentPlan, "error"> = {
    collected,
    outstanding,
    openId: open?.id ?? null,
    settle: false,
    reduceTo: null,
    paidRowAmount: 0,
  };

  if (monthly <= 0) return { ...plan, error: "no_price" };
  const payment = Math.round(Number(amount) || 0);
  if (payment <= 0) return { ...plan, error: "no_amount" };
  if (payment > outstanding) return { ...plan, error: "over" };
  if (!open) return { ...plan, error: null, paidRowAmount: payment };

  const openAmount = Math.max(Math.round(Number(open.amount) || 0), 0);
  if (payment < openAmount) {
    return { ...plan, error: null, reduceTo: openAmount - payment, paidRowAmount: payment };
  }
  return { ...plan, error: null, settle: true, paidRowAmount: payment - openAmount };
}
