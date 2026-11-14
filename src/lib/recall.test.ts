// @ts-nocheck
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  RECALL_LATE_DAYS,
  RECALL_SEND_FROM_HOUR,
  RECALL_SEND_TO_HOUR,
  dayDiff,
  formatRecallDate,
  localHour,
  patientRecallText,
  recallAlreadySent,
  recallDue,
  recallOf,
  recallSendWindowOpen,
  staffRecallLine,
  staffRecallText,
  withRecallMark,
} from "./recall";

const HERE = import.meta.dir;

/** Shifokor yozgan sana — «bugun» deb oladigan kun kaliti. */
const TODAY = "2026-11-14";

const row = (data) => ({ id: "r1", business_id: "b1", module_key: "koriklar", data });

describe("qayta kelish sanasi o'qilishi", () => {
  test("relation bo'lsa bemor identifikatori, bo'lmasa faqat ismi olinadi", () => {
    expect(
      recallOf({ qayta_korik: TODAY, bemor: "Aziza", bemor_id: "c1" }),
    ).toEqual({ date: TODAY, patientId: "c1", patientName: "Aziza" });
    expect(recallOf({ qayta_korik: TODAY, bemor: "Aziza" }).patientId).toBeNull();
  });

  test("sana bo'lmagan, bo'sh yoki buziq yozuv eslatmaydi", () => {
    for (const data of [{}, { qayta_korik: "" }, { qayta_korik: "14.11.2026" }, null, undefined]) {
      expect(recallDue(data, TODAY)).toBe(false);
    }
  });

  test("data jsonb satr ko'rinishida kelmasa ham sindirmaydi", () => {
    expect(recallOf(JSON.stringify({ qayta_korik: TODAY, bemor: "Aziza" })).date).toBe(TODAY);
  });
});

describe("eslatma qachon yuboriladi", () => {
  test("sana kelgan yoki RECALL_LATE_DAYS ichida kechikkan bo'lsa", () => {
    expect(recallDue({ qayta_korik: TODAY }, TODAY)).toBe(true);
    expect(recallDue({ qayta_korik: "2026-11-07" }, TODAY)).toBe(true);
    expect(recallDue({ qayta_korik: "2026-11-06" }, TODAY)).toBe(false);
  });

  test("sana kelagani uchun oz bo'lsa — hali eslatmaymiz", () => {
    expect(recallDue({ qayta_korik: "2026-11-15" }, TODAY)).toBe(false);
  });

  test("shu sana uchun bir marta: belgi qo'yilgandan keyin takrorlamaydi", () => {
    const marked = withRecallMark({ qayta_korik: TODAY }, TODAY, "2026-11-14T04:00:00.000Z");
    expect(recallAlreadySent(marked, TODAY)).toBe(true);
    expect(recallDue(marked, TODAY)).toBe(false);
  });

  test("sana o'zgartirilsa eslatma qayta faollashadi", () => {
    const marked = withRecallMark({ qayta_korik: TODAY }, TODAY, "2026-11-14T04:00:00.000Z");
    const moved = { ...marked, qayta_korik: "2026-11-20" };
    expect(recallAlreadySent(moved, "2026-11-20")).toBe(false);
    expect(recallDue(moved, "2026-11-20")).toBe(true);
  });

  test("belgi qo'yilganda mitti maydonlar saqlanadi", () => {
    const marked = withRecallMark({ qayta_korik: TODAY, tashxis: "Gipertoniya" }, TODAY, "sent");
    expect(marked.tashxis).toBe("Gipertoniya");
    expect(marked.recall_sent_for).toBe(TODAY);
    expect(marked.recall_sent_at).toBe("sent");
  });
});

describe("yuborish oynasi", () => {
  test("tunu yarim tuni eslatmaymiz", () => {
    expect(recallSendWindowOpen(RECALL_SEND_FROM_HOUR)).toBe(true);
    expect(recallSendWindowOpen(RECALL_SEND_TO_HOUR)).toBe(false);
    expect(recallSendWindowOpen(3)).toBe(false);
  });

  test("soat Toshkent soati bo'yicha o'qiladi", () => {
    expect(localHour(new Date("2026-11-14T04:00:00.000Z"))).toBe(9);
    expect(localHour(new Date("2026-11-14T19:00:00.000Z"))).toBe(0);
  });
});

describe("xabar matnlari", () => {
  test("bemor xabari klinika nomini va sanani ko'rsatadi", () => {
    const text = patientRecallText("Oq Qo‘rg‘on klinikasi", TODAY);
    expect(text).toContain("Oq Qo‘rg‘on klinikasi");
    expect(text).toContain("14-noyabr 2026");
    expect(text).not.toContain("2026-11-14");
  });

  test("qabulxona ro'yxati soni va qatorlarini saqlaydi", () => {
    const lines = [staffRecallLine(TODAY, "Aziza"), staffRecallLine("2026-11-10", "Botir")];
    const text = staffRecallText(lines);
    expect(text).toContain("(2)");
    expect(text).toContain("• 14-noyabr 2026 — Aziza");
    expect(text).toContain("• 10-noyabr 2026 — Botir");
  });

  test("ism bo'sh bo'lsa qator yiqilmaydi", () => {
    expect(staffRecallLine(TODAY, "")).toContain("Bemor");
  });
});

describe("sana hisobi", () => {
  test("kunlar farqi yarim tuni aralashtirmaydi", () => {
    expect(dayDiff(TODAY, TODAY)).toBe(0);
    expect(dayDiff("2026-11-07", TODAY)).toBe(RECALL_LATE_DAYS);
    expect(dayDiff("2026-11-15", TODAY)).toBe(-1);
    expect(Number.isNaN(dayDiff("xato", TODAY))).toBe(true);
  });

  test("oy nomlari", () => {
    expect(formatRecallDate("2026-03-05")).toBe("5-mart 2026");
    expect(formatRecallDate("05.03.2026")).toBe("05.03.2026");
  });
});

describe("skaner ulangan", () => {
  const reminders = readFileSync(join(HERE, "reminders.server.ts"), "utf8");
  const scan = readFileSync(join(HERE, "recall.server.ts"), "utf8");
  const crmConfig = readFileSync(join(HERE, "crm-config.ts"), "utf8");

  test("eslatma skaneri qayta kelish bo'limini ham chaqiradi", () => {
    expect(reminders).toContain("runRecallScan(supabaseAdmin, now)");
    expect(reminders).toContain("recall: recall.patient + recall.staff");
  });

  test("belgi yozuvni qayta o'qib qo'yiladi — parallel tahrirlash o'chib qolmasligi uchun", () => {
    expect(scan).toContain('.from("crm_records")');
    expect(scan).toContain("withRecallMark(current");
  });

  test("klinika va stomatologiyada bitta sana maydoni", () => {
    const fields = crmConfig.match(/dateField\("qayta_korik", "Qayta ko‘rik sanasi"\)/g) ?? [];
    expect(fields.length).toBe(2);
  });

  test("chat qidiruvi biznes tasdiqlagan bemorlar bo'yicha — conversations'da biznes ustuni yo'q", () => {
    expect(scan).toContain("owned.has(info.patientId)");
    expect(scan).toContain('.from("customers")');
    // Yozuvdagi `bemor_id` mijoz tomonidan yozilgan: biznesimizda tasdiqlanmagan bemorga xabar ketmaydi.
    expect(scan).not.toContain('chatIdsByPatient(db, businessId');
  });
});
