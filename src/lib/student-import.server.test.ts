// @ts-nocheck
import { describe, expect, test } from "bun:test";
import * as XLSX from "xlsx";

import { IMPORT_MAX_FILE_BYTES, readStudentSheet } from "./student-import.server";

function workbookBase64(rows: unknown[][]): string {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "O‘quvchilar");
  return XLSX.write(workbook, { type: "base64", bookType: "xlsx", cellDates: true });
}

function csvBase64(text: string): string {
  return Buffer.from(text, "utf8").toString("base64");
}

describe("import faylini o‘qish", () => {
  test("xlsx: sarlavha, matn, son va sana katakchalari", () => {
    const sheet = readStudentSheet(
      workbookBase64([
        ["Ism", "Telefon", "Guruh", "Oylik narx", "Tug‘ilgan sana"],
        ["Aliyev Vali", 998901234567, "Ingliz tili A1", 350000, new Date(2010, 4, 14)],
        ["Karimova Dilnoza", "+998 90 111 22 33", "Matematika", 400000, "2011-01-02"],
      ]),
    );
    expect(sheet.errors).toEqual([]);
    expect(sheet.students).toHaveLength(2);
    expect(sheet.students[0].phone).toBe("+998901234567");
    expect(sheet.students[0].monthly_price).toBe(350_000);
    expect(sheet.students[0].birth_date).toBe("2010-05-14");
    expect(sheet.students[0].group_name).toBe("Ingliz tili A1");
    expect(sheet.students[1].birth_date).toBe("2011-01-02");
  });

  test("csv: BOM, vergulli manzil va bo‘sh qatorlar", () => {
    const sheet = readStudentSheet(
      csvBase64(
        '\uFEFFIsm,Telefon,Manzil,Oylik narx\r\nAliyev Vali,901234567,"Nukus, Berdaq 12",350000\r\n\r\nKarimova Dilnoza,901112233,Chimboy,400000\r\n',
      ),
    );
    expect(sheet.errors).toEqual([]);
    expect(sheet.students.map((student) => student.full_name)).toEqual([
      "Aliyev Vali",
      "Karimova Dilnoza",
    ]);
    expect(sheet.students[0].location).toBe("Nukus, Berdaq 12");
    expect(sheet.students[0].line).toBe(2);
    expect(sheet.students[1].line).toBe(4);
  });

  test("bo‘sh va o‘qilmaydigan fayl aniq xabar qaytaradi", () => {
    expect(readStudentSheet("").errors).toEqual(["Fayl bo‘sh"]);
    expect(readStudentSheet(csvBase64("")).errors).toEqual(["Fayl bo‘sh"]);
    const garbage = readStudentSheet(Buffer.from([0x50, 0x4b, 0x00, 0x01]).toString("base64"));
    expect(garbage.students).toEqual([]);
    expect(garbage.errors[0]).toContain("Fayl o‘qilmadi");
  });

  test("2 MB dan katta fayl o‘qilmaydi", () => {
    const huge = Buffer.alloc(IMPORT_MAX_FILE_BYTES + 1, 0x41).toString("base64");
    const sheet = readStudentSheet(huge);
    expect(sheet.students).toEqual([]);
    expect(sheet.errors[0]).toContain("2 MB");
  });

  test("«Ism» ustuni yo‘q fayl import qilinmaydi", () => {
    const sheet = readStudentSheet(workbookBase64([["Telefon", "Guruh"], ["901234567", "A1"]]));
    expect(sheet.students).toEqual([]);
    expect(sheet.errors[0]).toContain("«Ism»");
  });

  test("birinchi varaq o‘qiladi, qolgani e'tiborsiz", () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Izoh"], ["kerak emas"]]), "Yordam");
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([["Ism"], ["Aliyev Vali"]]),
      "O‘quvchilar",
    );
    const sheet = readStudentSheet(XLSX.write(workbook, { type: "base64", bookType: "xlsx" }));
    expect(sheet.errors[0]).toContain("«Ism»");
  });
});