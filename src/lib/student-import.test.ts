// @ts-nocheck
import { describe, expect, test } from "bun:test";

import {
  IMPORT_MAX_ROWS,
  mapHeaders,
  normalizeHeader,
  parseImportDate,
  parseImportPrice,
  parseStudentSheet,
  studentImportTemplate,
  validateStudent,
} from "./student-import";

const BLANK = {
  line: 2,
  full_name: "",
  phone: "",
  email: "",
  location: "",
  notes: "",
  birth_date: "",
  group_name: "",
  monthly_price: null,
};

describe("sarlavhalarni tanish", () => {
  test("tinish belgilari, bo‘sh joy va apostrof farq qilmaydi", () => {
    expect(normalizeHeader("F.I.Sh")).toBe("fish");
    expect(normalizeHeader("O‘quvchi ismi *")).toBe("oquvchiismi");
    expect(normalizeHeader("oquvchi_ismi")).toBe("oquvchiismi");
    expect(normalizeHeader("  Telefon raqami ")).toBe("telefonraqami");
    expect(normalizeHeader("")).toBe("");
    expect(normalizeHeader(null)).toBe("");
  });

  test("o‘zbek, rus, ingliz va qoraqalpoq sarlavhalari bir xil maydonga tushadi", () => {
    const columns = mapHeaders([
      "Фамилия Имя",
      "Телефон",
      "E-mail",
      "Адрес",
      "Комментарий",
      "Дата рождения",
      "Группа",
      "Сумма",
    ]);
    expect(columns.get("full_name")).toBe(0);
    expect(columns.get("phone")).toBe(1);
    expect(columns.get("email")).toBe(2);
    expect(columns.get("location")).toBe(3);
    expect(columns.get("notes")).toBe(4);
    expect(columns.get("birth_date")).toBe(5);
    expect(columns.get("group_name")).toBe(6);
    expect(columns.get("monthly_price")).toBe(7);
  });

  test("namuna fayl sarlavhasi to‘liq o‘qiladi", () => {
    const columns = mapHeaders([
      "Ism",
      "Telefon",
      "Guruh",
      "Oylik narx",
      "Manzil",
      "Ota-ona ismi va telefoni",
      "Tug‘ilgan sana",
    ]);
    expect(columns.size).toBe(7);
    expect(columns.get("notes")).toBe(5);
    expect(columns.get("birth_date")).toBe(6);
  });

  test("ilovadagi «Yangi o‘quvchi» formasi sarlavhalari ham taniladi", () => {
    const columns = mapHeaders([
      "O‘quvchi ismi *",
      "O‘quvchi telefoni",
      "Uy manzili",
      "Ota-ona ismi va telefoni",
    ]);
    expect(columns.get("full_name")).toBe(0);
    expect(columns.get("phone")).toBe(1);
    expect(columns.get("location")).toBe(2);
    expect(columns.get("notes")).toBe(3);
  });

  test("noma'lum ustun tashlanadi, birinchi ustun ustunlik qiladi", () => {
    const columns = mapHeaders(["Izohsiz ustun", "Ism", "Telefon", "Telefon"]);
    expect(columns.size).toBe(2);
    expect(columns.get("full_name")).toBe(1);
    expect(columns.get("phone")).toBe(2);
    expect(mapHeaders(["Lavozim", "Ish haqi"]).size).toBe(0);
  });
});

describe("oylik narxni o‘qish", () => {
  test("bo‘sh joy, vergul va nuqta bilan yozilgan summa", () => {
    expect(parseImportPrice("350000")).toBe(350_000);
    expect(parseImportPrice("350 000")).toBe(350_000);
    expect(parseImportPrice("350\u00a0000")).toBe(350_000);
    expect(parseImportPrice("350000,50")).toBe(350_000.5);
    expect(parseImportPrice("350000.00")).toBe(350_000);
  });

  test("minglik ajratgich 1000 barobar xatoga olib kelmasin", () => {
    expect(parseImportPrice("350.000")).toBe(350_000);
    expect(parseImportPrice("350,000")).toBe(350_000);
    expect(parseImportPrice("1.234.567")).toBe(1_234_567);
    expect(parseImportPrice("12.34")).toBe(12.34);
  });

  test("bo‘sh — null, o‘qilmagan matn — NaN", () => {
    expect(parseImportPrice("")).toBeNull();
    expect(parseImportPrice("   ")).toBeNull();
    expect(Number.isNaN(parseImportPrice("bepul"))).toBe(true);
    expect(parseImportPrice("0")).toBe(0);
  });
});

describe("tug‘ilgan sana", () => {
  test("ISO va mahalliy ko‘rinish YYYY-MM-DD ga keladi", () => {
    expect(parseImportDate("2010-05-14")).toBe("2010-05-14");
    expect(parseImportDate("14.05.2010")).toBe("2010-05-14");
    expect(parseImportDate("4/5/2010")).toBe("2010-05-04");
    expect(parseImportDate("  2010-5-4  ")).toBe("");
  });

  test("mavjud bo‘lmagan sana va bo‘sh qiymat bo‘sh satr", () => {
    expect(parseImportDate("31.02.2010")).toBe("");
    expect(parseImportDate("2010-13-01")).toBe("");
    expect(parseImportDate("1899-01-01")).toBe("");
    expect(parseImportDate("kecha")).toBe("");
    expect(parseImportDate("")).toBe("");
  });
});

describe("bitta qatorni tekshirish", () => {
  test("to‘g‘ri qator xatosiz, telefon kanonik ko‘rinishda", () => {
    const student = validateStudent({
      ...BLANK,
      full_name: "  Aliyev Vali  ",
      phone: "901234567",
      email: "vali@example.com",
      birth_date: "14.05.2010",
      group_name: "Ingliz tili A1",
      monthly_price: 350_000,
    });
    expect(student.errors).toEqual([]);
    expect(student.full_name).toBe("Aliyev Vali");
    expect(student.phone).toBe("+998901234567");
    expect(student.birth_date).toBe("2010-05-14");
    expect(student.monthly_price).toBe(350_000);
    expect(student.repeatInFile).toBe(false);
  });

  test("ism bo‘sh bo‘lsa qator o‘tmaydi", () => {
    expect(validateStudent({ ...BLANK, full_name: "   " }).errors).toEqual(["Ism bo‘sh"]);
  });

  test("telefon qisqa yoki juda uzun bo‘lsa xato", () => {
    expect(validateStudent({ ...BLANK, full_name: "Ali", phone: "12345" }).errors).toEqual([
      "Telefon raqami noto‘g‘ri",
    ]);
    expect(
      validateStudent({ ...BLANK, full_name: "Ali", phone: "1234567890123456" }).errors,
    ).toEqual(["Telefon raqami noto‘g‘ri"]);
    expect(validateStudent({ ...BLANK, full_name: "Ali", phone: "" }).errors).toEqual([]);
  });

  test("email, sana va narx xatolari bir qatorda yig‘iladi", () => {
    const student = validateStudent({
      ...BLANK,
      full_name: "Ali",
      email: "ali@@example",
      birth_date: "32.13.2010",
      monthly_price: -5,
    });
    expect(student.errors).toEqual([
      "Email noto‘g‘ri",
      "Tug‘ilgan sana noto‘g‘ri",
      "Oylik narx noto‘g‘ri",
    ]);
    expect(student.monthly_price).toBeNull();
    expect(student.birth_date).toBe("");
  });

  test("haddan katta narx va NaN qabul qilinmaydi", () => {
    expect(validateStudent({ ...BLANK, full_name: "Ali", monthly_price: 2_000_000_000 }).errors).toEqual([
      "Oylik narx noto‘g‘ri",
    ]);
    expect(validateStudent({ ...BLANK, full_name: "Ali", monthly_price: Number.NaN }).errors).toEqual([
      "Oylik narx noto‘g‘ri",
    ]);
    expect(validateStudent({ ...BLANK, full_name: "Ali", monthly_price: 0 }).monthly_price).toBe(0);
  });

  test("uzun matnlar bazadagi chegara bilan qisqartiriladi", () => {
    const student = validateStudent({
      ...BLANK,
      full_name: "A".repeat(200),
      email: `${"b".repeat(200)}@example.com`,
      location: "C".repeat(300),
      notes: "D".repeat(1500),
      group_name: "E".repeat(120),
    });
    expect(student.full_name.length).toBe(120);
    expect(student.email.length).toBe(160);
    expect(student.location.length).toBe(200);
    expect(student.notes.length).toBe(1000);
    expect(student.group_name.length).toBe(80);
  });
});

describe("jadvalni o‘qish", () => {
  test("bo‘sh fayl va «Ism» ustuni yo‘qligi fayl darajasida xato", () => {
    expect(parseStudentSheet([])).toEqual({ students: [], errors: ["Fayl bo‘sh"], dropped: 0 });
    expect(parseStudentSheet([["", "  "], []]).errors).toEqual(["Fayl bo‘sh"]);
    const noName = parseStudentSheet([["Telefon", "Guruh"], ["901234567", "A1"]]);
    expect(noName.students).toEqual([]);
    expect(noName.errors[0]).toContain("«Ism»");
  });

  test("sarlavhadan oldingi bo‘sh qatorlar tashlanadi, qator raqami haqiqiy", () => {
    const sheet = parseStudentSheet([
      [],
      ["O‘quvchi ismi", "Telefon", "Oylik narx"],
      ["Aliyev Vali", "901234567", "350 000"],
      [],
      ["Karimova Dilnoza", "+998 90 111 22 33", "400000"],
    ]);
    expect(sheet.errors).toEqual([]);
    expect(sheet.students.map((student) => student.line)).toEqual([3, 5]);
    expect(sheet.students[0].monthly_price).toBe(350_000);
    expect(sheet.students[1].phone).toBe("+998901112233");
  });

  test("fayl ichidagi takror raqam belgilanadi, lekin o‘chirilmaydi", () => {
    const sheet = parseStudentSheet([
      ["Ism", "Telefon"],
      ["Ali", "901234567"],
      ["Vali", "+998901234567"],
      ["Dilnoza", "901112233"],
      ["Telefonsiz", ""],
    ]);
    expect(sheet.students.map((student) => student.repeatInFile)).toEqual([false, true, false, false]);
    expect(sheet.students).toHaveLength(4);
  });

  test("xato qatorlar ro‘yxatda qoladi — foydalanuvchi tuzatib ko‘radi", () => {
    const sheet = parseStudentSheet([
      ["Ism", "Telefon", "Oylik narx"],
      ["", "901234567", "350000"],
      ["Ali", "901234567", "bepul"],
    ]);
    expect(sheet.students[0].errors).toEqual(["Ism bo‘sh"]);
    expect(sheet.students[1].errors).toEqual(["Oylik narx noto‘g‘ri"]);
    expect(sheet.students[1].monthly_price).toBeNull();
  });

  test(`${IMPORT_MAX_ROWS} qatordan ortig‘i o‘qilmaydi va hisobi ko‘rsatiladi`, () => {
    const rows = [["Ism", "Telefon"]];
    for (let index = 0; index < IMPORT_MAX_ROWS + 7; index += 1) {
      rows.push([`O‘quvchi ${index}`, `90${String(index).padStart(7, "0")}`]);
    }
    const sheet = parseStudentSheet(rows);
    expect(sheet.students).toHaveLength(IMPORT_MAX_ROWS);
    expect(sheet.dropped).toBe(7);
    expect(sheet.errors[0]).toContain("7 tasi o‘qilmadi");
  });
});

/** Namuna CSV ni o‘qish uchun kichik ajratgich — test ichida, kodda emas. */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

describe("namuna fayl", () => {
  test("BOM bilan boshlanadi va o‘z parseridan o‘tadi", () => {
    const template = studentImportTemplate();
    expect(template.startsWith("\uFEFF")).toBe(true);
    const lines = template.replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(lines).toHaveLength(2);
    const sheet = parseStudentSheet(lines.map(splitCsvLine));
    expect(sheet.errors).toEqual([]);
    expect(sheet.students).toHaveLength(1);
    const sample = sheet.students[0];
    expect(sample.full_name).toBe("Namuna O‘quvchi");
    expect(sample.phone).toBe("+998900000000");
    expect(sample.group_name).toBe("Ingliz tili A1");
    expect(sample.monthly_price).toBe(350_000);
    expect(sample.location).toBe("Nukus, Berdaq ko‘chasi 12");
    expect(sample.notes).toBe("Ota-onasi: Valiyeva M., +998901112233");
    expect(sample.birth_date).toBe("2010-05-14");
  });

  test("vergul va qo‘shtirnoq CSV qoidasi bo‘yicha qoplanadi", () => {
    const template = studentImportTemplate();
    expect(template).toContain('"Nukus, Berdaq ko‘chasi 12"');
    expect(template).toContain('"Ota-onasi: Valiyeva M., +998901112233"');
  });
});