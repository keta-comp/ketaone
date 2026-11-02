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
 * tomondan ham chiqarib tashlanadi. Noma'lum holatdagi qator qoldiq hisoblanadi:
 * xavfsiz tomon — egasi to‘lanmagan deb ko‘radi, to‘langan deb ko‘rmaydi.
 */
export function tuitionTotals(rows: TuitionRow[]): TuitionTotals {
  let collected = 0;
  let debt = 0;
  let debtCount = 0;
  for (const row of rows) {
    const amount = Math.max(Number(row.amount) || 0, 0);
    if (row.status === "refunded") continue;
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
