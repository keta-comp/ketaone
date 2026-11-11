/**
 * O'quvchilarni fayldan ommaviy kiritish: sarlavhalarni tanish va qatorlarni
 * tekshirish shu yerda. Faylni o'qish serverda (XLSX), yozuv yaratish esa
 * `student-import.functions.ts`da — bu modul hech narsa o'qimaydi va yozmaydi,
 * shuning uchun hisob brauzerda test bilan tekshiriladi.
 */

import { canonicalPhone, phoneCore, phoneDigits } from "./phone";

/** Bitta importda shuncha qator: undan kattasi fayl emas, ko'chirma bo'ladi. */
export const IMPORT_MAX_ROWS = 1000;

export type StudentImportField =
  | "full_name"
  | "phone"
  | "email"
  | "location"
  | "notes"
  | "birth_date"
  | "group_name"
  | "monthly_price";

/**
 * Sarlavha ko'rinishlari: o'zbek, rus va inglizcha, qisqartmalar bilan.
 * Taqqoslashdan oldin harflar/raqamlardan boshqa hammasi olib tashlanadi,
 * shuning uchun "F.I.Sh", "O‘quvchi ismi" va "oquvchi_ismi" bir xil tushuniladi.
 */
const HEADER_ALIASES: Record<StudentImportField, string[]> = {
  full_name: [
    "ism",
    "ismi",
    "ismfamilya",
    "ismfamiliya",
    "fish",
    "fio",
    "oquvchi",
    "oquvchiismi",
    "ўқувчиисми",
    "oquvshı",
    "oquvshıatı",
    "student",
    "studentname",
    "name",
    "fullname",
    "имя",
    "фио",
    "фамилияимя",
    "студент",
    "ученик",
    "atı",
  ],
  phone: [
    "telefon",
    "tel",
    "raqam",
    "telefonraqami",
    "oquvchitelefoni",
    "oquvchitelefonraqami",
    "phone",
    "mobile",
    "telnumber",
    "phonenumber",
    "телефон",
    "номер",
    "мобильный",
    "telefonnomeri",
  ],
  email: ["email", "mail", "pochta", "elektronpochta", "электроннаяпочта", "почта", "emailmanzil"],
  location: ["manzil", "uymanzili", "address", "location", "адрес", "мекенжайы"],
  notes: [
    "izoh",
    "note",
    "notes",
    "otaona",
    "otaonaismi",
    "otaonanismi",
    "otaonatelefoni",
    "otaonaismivatelefoni",
    "комментарий",
    "примечание",
    "атаана",
    "eslatma",
  ],
  birth_date: [
    "tugilgansana",
    "tugilgan",
    "tugilgankun",
    "birthdate",
    "dob",
    "dateofbirth",
    "датаРождения",
    "datarojdeniya",
    "туўилғансәне",
  ],
  group_name: ["guruh", "guruhnomi", "group", "groupname", "sinf", "class", "группа", "класс", "gruppa"],
  monthly_price: [
    "oylik",
    "oyliknarx",
    "oyliksumma",
    "narx",
    "summa",
    "tolov",
    "price",
    "monthlyprice",
    "amount",
    "цена",
    "оплата",
    "сумма",
    "суммаоплаты",
    "aylıq",
  ],
};

export type ParsedStudent = {
  /** Fayldagi haqiqiy qator raqami (sarlavha = 1) — xato xabarida ko'rsatiladi. */
  line: number;
  full_name: string;
  phone: string;
  email: string;
  location: string;
  notes: string;
  birth_date: string;
  group_name: string;
  monthly_price: number | null;
  /** Shu faylning o'zida bu raqam oldin uchragan. */
  repeatInFile: boolean;
  errors: string[];
};

export type StudentSheet = {
  students: ParsedStudent[];
  /** Fayl darajasidagi xatolar (sarlavha yo'q, qator chegarasi). */
  errors: string[];
  /** Chegaradan ortiq qatorlar o'qilmadi. */
  dropped: number;
};

/** Harf/raqamdan boshqasini tashlaydi: "O‘quvchi ismi *" → "oquvchiismi". */
export function normalizeHeader(value: string): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

const HEADER_INDEX = new Map<string, StudentImportField>();
for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [StudentImportField, string[]][]) {
  for (const alias of aliases) {
    const key = normalizeHeader(alias);
    if (key && !HEADER_INDEX.has(key)) HEADER_INDEX.set(key, field);
  }
}

/** Sarlavha qatoridagi ustunlar → maydon indeksi. Noma'lum ustunlar tashlanadi. */
export function mapHeaders(header: readonly string[]): Map<StudentImportField, number> {
  const map = new Map<StudentImportField, number>();
  header.forEach((cell, index) => {
    const field = HEADER_INDEX.get(normalizeHeader(cell));
    if (field && !map.has(field)) map.set(field, index);
  });
  return map;
}

function cell(row: readonly string[], index: number | undefined): string {
  if (index === undefined) return "";
  return String(row[index] ?? "").trim();
}

/** "350 000", "350000,50", "350.000" → son; bo'sh → null; o'qilmagan matn → NaN. */
const GROUPED_THOUSANDS = /^\d{1,3}([.,]\d{3})+$/;

export function parseImportPrice(value: string): number | null {
  const compacted = value.replace(/[\s\u00a0]/g, "");
  if (!compacted) return null;
  // "350.000" minglik ajratgich bilan yozilgan — uni 350 so'm deb o'qish
  // oylikni 1000 barobar kichraytirib yuboradi.
  const cleaned = GROUPED_THOUSANDS.test(compacted)
    ? compacted.replace(/[.,]/g, "")
    : compacted.replace(/,/g, ".");
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? amount : Number.NaN;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATE = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/;

/** Sana YYYY-MM-DD ga keltiriladi; noto'g'ri yoki bo'sh sana bo'sh satr qaytaradi. */
export function parseImportDate(value: string): string {
  const text = value.trim();
  if (!text) return "";
  const iso = ISO_DATE.exec(text);
  const local = LOCAL_DATE.exec(text);
  const parts: [number, number, number] | null = iso
    ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
    : local
      ? [Number(local[3]), Number(local[2]), Number(local[1])]
      : null;
  if (!parts) return "";
  const [year, month, day] = parts;
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return "";
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return "";
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Bitta qatorni tekshiradi — server import oldidan shu bilan qayta tekshiradi. */
export function validateStudent(input: {
  line: number;
  full_name: string;
  phone: string;
  email: string;
  location: string;
  notes: string;
  birth_date: string;
  group_name: string;
  monthly_price: number | null;
}): ParsedStudent {
  const errors: string[] = [];
  const full_name = input.full_name.trim().slice(0, 120);
  if (!full_name) errors.push("Ism bo‘sh");

  const rawPhone = input.phone.trim();
  const phone = rawPhone ? canonicalPhone(rawPhone) : "";
  const digitCount = phoneDigits(rawPhone).length;
  if (rawPhone && (digitCount < 9 || digitCount > 15)) {
    errors.push("Telefon raqami noto‘g‘ri");
  }

  const email = input.email.trim().slice(0, 160);
  if (email && !EMAIL.test(email)) errors.push("Email noto‘g‘ri");

  const birth_date = parseImportDate(input.birth_date);
  if (input.birth_date.trim() && !birth_date) errors.push("Tug‘ilgan sana noto‘g‘ri");

  let monthly_price = input.monthly_price;
  if (monthly_price !== null) {
    if (!Number.isFinite(monthly_price) || monthly_price < 0 || monthly_price > 1_000_000_000) {
      errors.push("Oylik narx noto‘g‘ri");
      monthly_price = null;
    }
  }

  return {
    line: input.line,
    full_name,
    phone,
    email,
    location: input.location.trim().slice(0, 200),
    notes: input.notes.trim().slice(0, 1000),
    birth_date,
    group_name: input.group_name.trim().slice(0, 80),
    monthly_price,
    repeatInFile: false,
    errors,
  };
}

/**
 * Jadval qatorlari (birinchi qator — sarlavha) → tekshirilgan o'quvchilar.
 * Bo'sh qatorlar tashlanadi; bir xil raqamli qayta qatorlar belgilanadi, lekin
 * o'chirilmaydi — oila a'zolari bitta raqamdan foydalanishi mumkin.
 */
export function parseStudentSheet(rows: readonly (readonly string[])[]): StudentSheet {
  const errors: string[] = [];
  const first = rows.findIndex((row) => row.some((value) => String(value ?? "").trim()));
  if (first < 0) return { students: [], errors: ["Fayl bo‘sh"], dropped: 0 };

  const columns = mapHeaders(rows[first] ?? []);
  if (!columns.has("full_name")) {
    return {
      students: [],
      errors: ["Sarlavhada «Ism» ustuni topilmadi — namunadagi ko‘rinishdan foydalaning."],
      dropped: 0,
    };
  }

  const body = rows.slice(first + 1);
  const students: ParsedStudent[] = [];
  const seen = new Map<string, number>();
  let dropped = 0;

  for (const [offset, row] of body.entries()) {
    if (!row.some((value) => String(value ?? "").trim())) continue;
    if (students.length >= IMPORT_MAX_ROWS) {
      dropped += 1;
      continue;
    }
    const priceText = cell(row, columns.get("monthly_price"));
    const parsedPrice = parseImportPrice(priceText);
    const student = validateStudent({
      line: first + offset + 2,
      full_name: cell(row, columns.get("full_name")),
      phone: cell(row, columns.get("phone")),
      email: cell(row, columns.get("email")),
      location: cell(row, columns.get("location")),
      notes: cell(row, columns.get("notes")),
      birth_date: cell(row, columns.get("birth_date")),
      group_name: cell(row, columns.get("group_name")),
      monthly_price: parsedPrice,
    });
    if (parsedPrice !== null && Number.isNaN(parsedPrice)) student.monthly_price = null;
    const key = phoneCore(student.phone);
    if (key.length >= 9) {
      if (seen.has(key)) student.repeatInFile = true;
      else seen.set(key, student.line);
    }
    students.push(student);
  }

  if (dropped > 0) {
    errors.push(
      `Faylda ${IMPORT_MAX_ROWS} tadan ko‘p qator bor — birinchi ${IMPORT_MAX_ROWS} tasi olindi, ${dropped} tasi o‘qilmadi.`,
    );
  }
  return { students, errors, dropped };
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Namuna fayl: sarlavha + bitta namuna qator. Excel UTF-8 ni BOM bilan o'qiydi. */
export function studentImportTemplate(): string {
  const header = [
    "Ism",
    "Telefon",
    "Guruh",
    "Oylik narx",
    "Manzil",
    "Ota-ona ismi va telefoni",
    "Tug‘ilgan sana",
  ];
  const sample = [
    "Namuna O‘quvchi",
    "+998900000000",
    "Ingliz tili A1",
    "350000",
    "Nukus, Berdaq ko‘chasi 12",
    "Ota-onasi: Valiyeva M., +998901112233",
    "2010-05-14",
  ];
  return `\uFEFF${header.map(csvCell).join(",")}\r\n${sample.map(csvCell).join(",")}\r\n`;
}