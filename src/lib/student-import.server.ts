/**
 * Import faylini o'qish: .xlsx, .xls va .csv bir xil jadvalga aylanadi.
 * Faqat serverda ishlaydi — `xlsx` kutubxonasi mijoz bundle'iga tushmasin.
 */
import * as XLSX from "xlsx";

import { IMPORT_MAX_ROWS, parseStudentSheet, type StudentSheet } from "./student-import";

export const IMPORT_MAX_FILE_BYTES = 2 * 1024 * 1024;

/** Excel sana katakchasi Date bo'lib keladi; uni ISO matnga aylantiramiz. */
function cellText(value: unknown): string {
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return String(value ?? "").trim();
}

function emptySheet(message: string): StudentSheet {
  return { students: [], errors: [message], dropped: 0 };
}

/**
 * Varaq chegarasini qisqartiradi: `!ref` millionlab qatorni ko'rsatishi mumkin
 * (bo'sh Excel faylida ham), uni to'liq o'qish xotirani tugatadi.
 */
function clampRange(worksheet: XLSX.WorkSheet): void {
  if (!worksheet["!ref"]) return;
  const range = XLSX.utils.decode_range(worksheet["!ref"]);
  const lastRow = Math.min(range.e.r, range.s.r + IMPORT_MAX_ROWS + 50);
  const lastCol = Math.min(range.e.c, range.s.c + 63);
  if (lastRow === range.e.r && lastCol === range.e.c) return;
  worksheet["!ref"] = XLSX.utils.encode_range({ s: range.s, e: { r: lastRow, c: lastCol } });
}

export function readStudentSheet(fileBase64: string): StudentSheet {
  let buffer: Buffer;
  try {
    buffer = Buffer.from(fileBase64, "base64");
  } catch {
    return emptySheet("Fayl o‘qilmadi — .xlsx, .xls yoki .csv yuklang.");
  }
  if (!buffer.length) return emptySheet("Fayl bo‘sh");
  if (buffer.length > IMPORT_MAX_FILE_BYTES) {
    return emptySheet("Fayl 2 MB dan katta — o‘quvchilarni bir nechta faylga bo‘lib yuklang.");
  }

  let workbook: XLSX.WorkBook;
  try {
    // ZIP (xlsx) yoki OLE (xls) — binary; qolgani matnli CSV.
    const binary =
      (buffer[0] === 0x50 && buffer[1] === 0x4b) || (buffer[0] === 0xd0 && buffer[1] === 0xcf);
    workbook = binary
      ? XLSX.read(buffer, { type: "buffer", cellDates: true })
      : XLSX.read(buffer.toString("utf8").replace(/^\uFEFF/, ""), { type: "string", cellDates: true });
  } catch {
    return emptySheet("Fayl o‘qilmadi — .xlsx, .xls yoki .csv yuklang.");
  }

  const worksheet = workbook.Sheets[workbook.SheetNames[0] ?? ""];
  if (!worksheet) return emptySheet("Faylda varaqlar topilmadi.");
  clampRange(worksheet);

  const rows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: true,
    defval: "",
    blankrows: true,
  });
  return parseStudentSheet(rows.map((row) => (Array.isArray(row) ? row.map(cellText) : [])));
}