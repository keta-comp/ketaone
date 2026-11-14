// @ts-nocheck
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";
import { treatmentSummary } from "./dental";
import { buildReceipt, receiptNumber, toReceiptLines } from "./receipt";

const HERE = import.meta.dir;
const PLAN_FILE = join(HERE, "..", "components", "app", "TreatmentPlan.tsx");
const SHEET_FILE = join(HERE, "..", "components", "app", "ReceiptSheet.tsx");
const STYLES_FILE = join(HERE, "..", "styles.css");
const MODULE_FILE = join(HERE, "receipt.ts");

/** `toTreatmentStage` qaytaradigan obyekt shakli — hisob shu ustunlar ustida. */
const stage = (overrides = {}) => ({
  id: "s1",
  service: "Konsultatsiya",
  tooth: "",
  stage: "Rejalashtirildi",
  done: false,
  doctor: "Dilshod Karimov",
  doctorId: "",
  patientId: "p-1",
  start: "",
  due: "2026-11-20",
  price: 300000,
  paid: 100000,
  debt: 200000,
  credit: 0,
  note: "",
  createdAt: "2026-11-01T09:00:00Z",
  ...overrides,
});

describe("kvitansiya raqami", () => {
  test("raqam kun va mijoz ID'sining oxirgi to'rt belgisidan chiqadi", () => {
    expect(receiptNumber("9f2c-1aB", "2026-11-14")).toBe("KV-20261114-C1AB");
  });

  test("bir xil mijoz va kun — bir xil raqam: qayta chop etish raqamni o'zgartirmaydi", () => {
    expect(receiptNumber("p-1", "2026-11-14T09:30:00Z")).toBe(
      receiptNumber("p-1", "2026-11-14T18:00:00Z"),
    );
  });

  test("qisqa ID noll bilan to'ldiriladi, ISO sanasining kuni olinadi", () => {
    expect(receiptNumber("x", "2026-11-14T23:59:59Z")).toBe("KV-20261114-000X");
  });
});

describe("kvitansiya hisobi", () => {
  const stages = [
    stage({ id: "s1" }),
    stage({
      id: "s2",
      service: " ",
      price: 500000,
      paid: 500000,
      debt: 0,
      done: true,
      start: "2026-11-10",
      due: "",
    }),
    stage({ id: "s3", price: 200000, paid: 250000, debt: 0, credit: 50000 }),
  ];
  const receipt = buildReceipt({
    business: "  Oq Ko'z Stomatologiya  ",
    patient: "Aziza Rahimova",
    customerId: "p-1",
    stages,
    issueDate: "2026-11-14T08:00:00Z",
  });

  test("nomlar qirqib olinadi, raqam varaqa sanasi bilan bog'lanadi", () => {
    expect(receipt.business).toBe("Oq Ko'z Stomatologiya");
    expect(receipt.patient).toBe("Aziza Rahimova");
    expect(receipt.issueDate).toBe("2026-11-14");
    expect(receipt.number).toBe(receiptNumber("p-1", receipt.issueDate));
  });

  test("jami, to'langan, qoldiq va avans — panel hisobi bilan aynan bir xil", () => {
    const summary = treatmentSummary(stages);
    expect(receipt.total).toBe(summary.price);
    expect(receipt.paid).toBe(summary.paid);
    expect(receipt.debt).toBe(summary.debt);
    expect(receipt.credit).toBe(summary.credit);
    expect([receipt.total, receipt.paid, receipt.debt, receipt.credit]).toEqual([
      1000000, 850000, 200000, 50000,
    ]);
  });

  test("qator tartibi saqlanadi, bo'sh xizmat nomi «Muolaja» bo'ladi", () => {
    expect(receipt.lines.map((line) => line.no)).toEqual([1, 2, 3]);
    expect(receipt.lines[1].service).toBe("Muolaja");
    expect(receipt.lines[2]).toMatchObject({ price: 200000, paid: 250000, debt: 0 });
  });

  test("yopilgan bosqichda sana boshlanishdan, ochiq bosqichda muddatdan olinadi", () => {
    expect(toReceiptLines([stage({ done: true, start: "2026-11-10", due: "" })])[0].date).toBe(
      "2026-11-10",
    );
    expect(toReceiptLines([stage({ done: true, start: "", due: "2026-11-11" })])[0].date).toBe(
      "2026-11-11",
    );
    expect(toReceiptLines([stage({ due: "2026-11-20" })])[0].date).toBe("2026-11-20");
    expect(toReceiptLines([stage({ due: "", start: "" })])[0].date).toBe("");
  });

  test("bo'sh reja — varaqa bo'sh, nollar, panic yo'q", () => {
    const empty = buildReceipt({ business: "", patient: "", customerId: "p-2", stages: [] });
    expect(empty.lines).toEqual([]);
    expect(empty.total).toBe(0);
    expect(empty.debt).toBe(0);
    expect(empty.business).toBe("");
  });
});

describe("kvitansiyaning ulanishi", () => {
  const plan = readFileSync(PLAN_FILE, "utf8");
  const sheet = readFileSync(SHEET_FILE, "utf8");
  const styles = readFileSync(STYLES_FILE, "utf8");
  const moduleSource = readFileSync(MODULE_FILE, "utf8");

  test("tugma faqat rejasi bor bemor panelida, varaqa shu qatorlardan yig'iladi", () => {
    expect(plan).toContain('t("Kvitansiya chop etish")');
    expect(plan).toContain("stages.length === 0");
    expect(plan).toContain("buildReceipt({");
    expect(plan).toContain("business: businessName");
    expect(plan).toContain("<ReceiptSheet");
  });

  test("biznes nomi CRM konfiguratsiyasidagi javobdan keladi — yangi so'rov qo'shilmaydi", () => {
    expect(readFileSync(join(HERE, "section-visibility.ts"), "utf8")).toContain(
      "businessName: config.data?.businessName",
    );
  });

  test("chop etish faqat CSS orqali: yangi PDF bog'liqligi yoki server funksiyasi yo'q", () => {
    expect(moduleSource).not.toContain("createServerFn");
    expect(moduleSource).not.toContain("supabase");
    expect(sheet).toContain("window.print()");
    expect(sheet).not.toContain("jspdf");
    expect(styles).toContain("@media print");
    expect(styles).toContain(".keta-print-root");
    expect(styles).toContain(".keta-no-print");
    expect(styles).toContain("@page");
  });

  test("varaqada shaxsiy ma'lumot yo'q — telefon va izoh chiqmaydi", () => {
    expect(sheet).not.toContain("phone");
    expect(sheet).not.toContain("t(\"Izoh\")");
  });

  test("varaqadagi va paneldagi har bir t() kaliti uchta lug'atda ham bor", () => {
    const tables = { en, ru, kaa };
    const re = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
    let seen = 0;
    for (const file of [plan, sheet]) {
      let match;
      while ((match = re.exec(file))) {
        const key = JSON.parse(`"${match[1]}"`);
        for (const [lang, table] of Object.entries(tables)) {
          expect(
            Object.prototype.hasOwnProperty.call(table, key),
            `${lang} yetishmaydi: ${key}`,
          ).toBe(true);
        }
        seen += 1;
      }
    }
    expect(seen).toBeGreaterThan(14);
  });

  test("yangi atamalar uchta lug'atda ham satr", () => {
    for (const table of [en, ru, kaa]) {
      expect(typeof table["Kvitansiya chop etish"]).toBe("string");
      expect(typeof table["Imzo"]).toBe("string");
      expect(typeof table["Kvitansiya № {v0}"]).toBe("string");
    }
    expect(kaa["Chop etish"]).toBe("Basıp shıǵarıw");
  });
});
