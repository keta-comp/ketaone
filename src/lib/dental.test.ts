// @ts-nocheck
import { describe, expect, test } from "bun:test";

import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";

import {
  ADULT_TEETH,
  LOWER_TEETH,
  TOOTH_CONDITIONS,
  TREATMENT_FIELD_KEYS,
  TREATMENT_FIRST_STAGE,
  UPPER_TEETH,
  conditionStyle,
  dentalSummary,
  displayDate,
  doctorActivity,
  documentCountsByType,
  documentsForPatient,
  documentsWithFiles,
  findingsByTooth,
  isMissingTooth,
  isTreatmentStageDone,
  mergeDoctorActivity,
  needsAttention,
  odontogramTitle,
  parseTooth,
  planTitle,
  quadrantName,
  stageStyle,
  toFindingData,
  toFindingDraft,
  toPlanData,
  toToothFinding,
  toTreatmentStage,
  toothName,
  toothChanges,
  treatmentStagesForPatient,
  treatmentSummary,
} from "@/lib/dental";

function row(id: string, data: Record<string, unknown>, created_at = "2026-01-01T00:00:00Z") {
  return { id, created_at, data };
}

describe("dental chart model", () => {
  test("FDI numbering covers 32 adult teeth in two arches", () => {
    expect(UPPER_TEETH).toHaveLength(16);
    expect(LOWER_TEETH).toHaveLength(16);
    expect(ADULT_TEETH).toHaveLength(32);
    expect(new Set(ADULT_TEETH).size).toBe(32);
    // Viewer order: the patient's right side is drawn first in each arch.
    expect(UPPER_TEETH[0]).toBe(18);
    expect(UPPER_TEETH[8]).toBe(21);
    expect(LOWER_TEETH[0]).toBe(48);
    expect(LOWER_TEETH[8]).toBe(31);
  });

  test("only adult FDI numbers parse", () => {
    expect(parseTooth("11")).toBe(11);
    expect(parseTooth(48)).toBe(48);
    expect(parseTooth("19")).toBeNull();
    expect(parseTooth("51")).toBeNull();
    expect(parseTooth("")).toBeNull();
    expect(parseTooth(null)).toBeNull();
    expect(parseTooth("11.5")).toBeNull();
  });

  test("tooth names come from the FDI position digit", () => {
    expect(toothName(11)).toBe("Markaziy kesuvchi");
    expect(toothName(26)).toBe("Birinchi chiynak");
    expect(toothName(38)).toBe("Aql tishi");
    expect(quadrantName(14)).toBe("Yuqori o‘ng");
    expect(quadrantName(34)).toBe("Pastki chap");
  });

  test("conditions split into healthy, attention and missing", () => {
    expect(needsAttention("Karies")).toBe(true);
    expect(needsAttention("Plomba")).toBe(false);
    expect(isMissingTooth("Olindi")).toBe(true);
    expect(conditionStyle("Karies")).not.toBe(conditionStyle("Sog‘lom"));
    expect(conditionStyle("")).toContain("border-border");
    for (const condition of TOOTH_CONDITIONS) expect(conditionStyle(condition).length).toBeGreaterThan(0);
  });

  test("findings group by tooth, newest first, unnumbered rows dropped", () => {
    const grouped = findingsByTooth([
      toToothFinding(row("a", { tish: "11", holat: "Karies", sana: "2026-02-01" })),
      toToothFinding(row("b", { tish: "11", holat: "Plomba", sana: "2026-03-05" })),
      toToothFinding(row("c", { tish: "26", holat: "Olindi" })),
      toToothFinding(row("d", { tish: "kuchi", holat: "Karies" })),
    ]);
    expect(grouped.size).toBe(2);
    expect(grouped.get(11).map((f) => f.id)).toEqual(["b", "a"]);
    expect(grouped.get(26)).toHaveLength(1);
  });

  test("summary counts real records only", () => {
    const summary = dentalSummary([
      toToothFinding(row("a", { tish: "11", holat: "Karies", tavsiya: "Plomba", narx: "250000" })),
      toToothFinding(row("b", { tish: "12", holat: "Sog‘lom" })),
      toToothFinding(row("c", { tish: "11", holat: "Plomba", sana: "2026-05-01" })),
      toToothFinding(row("d", { tish: "46", holat: "Olindi", tavsiya: "Implant", narx: "4500000" })),
    ]);
    expect(summary.recorded).toBe(3);
    // 11 is treated in the latest record, so it no longer counts as needing attention.
    expect(summary.attention).toBe(0);
    expect(summary.missing).toBe(1);
    expect(summary.planned).toBe(1);
    expect(summary.plannedCost).toBe(4500000);
  });

  test("empty findings produce a zeroed summary", () => {
    expect(dentalSummary([])).toEqual({ recorded: 0, attention: 0, missing: 0, planned: 0, plannedCost: 0 });
  });

  test("draft → stored data → finding round trips", () => {
    const draft = {
      ...toFindingDraft(null),
      patient: "Dilnoza Akbarova",
      patientId: "b0d4c0de-0000-4000-8000-000000000001",
      tooth: 24,
      condition: "Pulpit",
      recommendation: "Kanallar davolash",
      date: "2026-10-28",
      doctor: "Aziz Shifokor",
      doctorId: "b0d4c0de-0000-4000-8000-000000000002",
      price: "800000",
      note: "Lokal anesteziya",
    };
    const finding = toToothFinding(row("x", toFindingData(draft)));
    expect(finding.tooth).toBe(24);
    expect(finding.patientId).toBe(draft.patientId);
    expect(finding.condition).toBe("Pulpit");
    expect(finding.doctorId).toBe(draft.doctorId);
    expect(finding.price).toBe(800000);
    expect(odontogramTitle(finding)).toBe("Tish 24 — Pulpit");
  });

  test("editing keeps the stored tooth values in the form", () => {
    const finding = toToothFinding(
      row("y", {
        tish: "36",
        holat: "Koronka",
        tavsiya: "Yangilash",
        sana: "2026-04-04",
        shifokor: "Nodir",
        shifokor_id: "member-1",
        narx: "1200000",
        izoh: "Metalkor",
      }),
    );
    const draft = toFindingDraft(finding);
    expect(draft).toMatchObject({
      condition: "Koronka",
      recommendation: "Yangilash",
      date: "2026-04-04",
      doctor: "Nodir",
      doctorId: "member-1",
      price: "1200000",
      note: "Metalkor",
    });
  });

  test("tooth names and conditions are translated in every language", () => {
    const labels = [
      ...TOOTH_CONDITIONS,
      ...ADULT_TEETH.map((tooth) => toothName(tooth)),
      ...[14, 24, 34, 44].map((tooth) => quadrantName(tooth)),
    ];
    for (const label of new Set(labels)) {
      for (const table of [en, ru, kaa]) {
        expect(Object.prototype.hasOwnProperty.call(table, label)).toBe(true);
      }
    }
  });

  test("a new draft starts with today, not a stored date", () => {
    const draft = toFindingDraft(null);
    expect(draft.condition).toBe("");
    expect(draft.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("davolash rejasi", () => {
  const patientId = "b0d4c0de-0000-4000-8000-000000000001";

  function planRow(id: string, data: Record<string, unknown>, created_at = "2026-01-01T00:00:00Z") {
    return { id, created_at, data: { [TREATMENT_FIELD_KEYS.patientId]: patientId, ...data } };
  }

  test("only the patient's own rows reach the plan", () => {
    const stages = treatmentStagesForPatient(
      [
        planRow("a", { xizmat: "Plomba", tish: "24" }),
        { id: "b", created_at: "2026-01-01T00:00:00Z", data: { [TREATMENT_FIELD_KEYS.patientId]: "other", xizmat: "Implant" } },
        { id: "c", created_at: "2026-01-01T00:00:00Z", data: null },
      ],
      patientId,
    );
    expect(stages.map((s) => s.id)).toEqual(["a"]);
  });

  test("open stages come first, nearest deadline first", () => {
    const stages = treatmentStagesForPatient(
      [
        planRow("done", { bosqich: "Tugadi", muddat: "2026-01-05" }, "2026-01-01T00:00:00Z"),
        planRow("soon", { bosqich: "Rejalashtirildi", muddat: "2026-02-01" }, "2026-01-02T00:00:00Z"),
        planRow("later", { bosqich: "Davom etmoqda", muddat: "2026-03-10" }, "2026-01-03T00:00:00Z"),
      ],
      patientId,
    );
    expect(stages.map((s) => s.id)).toEqual(["soon", "later", "done"]);
  });

  test("both presets close a plan with their own word", () => {
    expect(isTreatmentStageDone("Tugadi")).toBe(true);
    expect(isTreatmentStageDone("Yakunlandi")).toBe(true);
    expect(isTreatmentStageDone("Rejalashtirildi")).toBe(false);
    expect(isTreatmentStageDone("")).toBe(false);
    expect(stageStyle("Yakunlandi")).toContain("emerald");
    expect(stageStyle("Rejalashtirildi")).toContain("border-dashed");
  });

  test("debt never goes negative and overpayment is prepayment", () => {
    const owing = toTreatmentStage(planRow("a", { narx: "500000", tolangan: "200000" }));
    expect([owing.price, owing.paid, owing.debt, owing.credit]).toEqual([500000, 200000, 300000, 0]);

    const ahead = toTreatmentStage(planRow("b", { narx: "300000", tolangan: "500000" }));
    expect([ahead.debt, ahead.credit]).toEqual([0, 200000]);

    const spaced = toTreatmentStage(planRow("c", { narx: "1 200 000" }));
    expect(spaced.price).toBe(1200000);

    const junk = toTreatmentStage(planRow("d", { narx: "-5000", tolangan: "abc" }));
    expect([junk.price, junk.paid]).toEqual([0, 0]);
  });

  test("summary totals the stored rows only", () => {
    const summary = treatmentSummary(
      treatmentStagesForPatient(
        [
          planRow("a", { xizmat: "Plomba", narx: "300000", tolangan: "300000", bosqich: "Tugadi" }),
          planRow("b", { xizmat: "Implant", narx: "4500000", tolangan: "1000000", bosqich: "Davom etmoqda" }),
          planRow("c", { maqsad: "Gigiyena", narx: "150000", bosqich: "Rejalashtirildi" }),
        ],
        patientId,
      ),
    );
    expect(summary).toEqual({
      total: 3,
      done: 1,
      remaining: 2,
      price: 4950000,
      paid: 1300000,
      debt: 3650000,
      credit: 0,
    });
  });

  test("an empty plan sums to zero", () => {
    expect(treatmentSummary([]).total).toBe(0);
    expect(treatmentSummary([]).debt).toBe(0);
  });

  test("the clinic plan module names its procedure in maqsad", () => {
    const stage = toTreatmentStage(planRow("k", { maqsad: "QT tekshiruvi", bosqich: "Yakunlandi" }));
    expect(stage.service).toBe("QT tekshiruvi");
    expect(stage.done).toBe(true);
  });

  test("a recommendation becomes a plan row the CRM editor understands", () => {
    const data = toPlanData({
      ...toFindingDraft(null),
      patient: "Dilnoza Akbarova",
      patientId,
      tooth: 24,
      condition: "Karies",
      recommendation: "Plomba",
      date: "2026-11-02",
      doctor: "Aziz Shifokor",
      doctorId: "emp-1",
      price: "300000",
      note: "Lokal anesteziya",
    });
    // Relation fields store label + `${key}_id` — the same convention the CRM form uses.
    expect(data[TREATMENT_FIELD_KEYS.patientId]).toBe(patientId);
    expect(data[TREATMENT_FIELD_KEYS.service]).toBe("Plomba");
    expect(data[TREATMENT_FIELD_KEYS.tooth]).toBe("24");
    expect(data[TREATMENT_FIELD_KEYS.stage]).toBe(TREATMENT_FIRST_STAGE);
    expect(data[TREATMENT_FIELD_KEYS.price]).toBe("300000");
    expect(data[TREATMENT_FIELD_KEYS.paid]).toBe("");
    expect(data.shifokor_id).toBe("emp-1");
    expect(planTitle("Plomba", "24")).toBe("Plomba — Tish 24");
    expect(planTitle("", "24")).toBe("Muolaja — Tish 24");
  });
});

describe("tish holati tarixi", () => {
  const finding = (id: string, tooth: string, condition: string, date: string) =>
    toToothFinding(row(id, { tish: tooth, holat: condition, sana: date, shifokor: "Aziz Shifokor" }));

  test("stored states become from → to changes, newest first", () => {
    // Insertion order is irrelevant: the timeline is rebuilt from the dates.
    const history = toothChanges([
      finding("b", "24", "Plomba", "2026-10-15"),
      finding("c", "24", "Koronka", "2026-11-02"),
      finding("a", "24", "Karies", "2026-09-01"),
    ]);
    expect(history.map((entry) => `${entry.from} → ${entry.to}`)).toEqual([
      "Plomba → Koronka",
      "Karies → Plomba",
      " → Karies",
    ]);
    expect(history[0]).toMatchObject({ tooth: 24, date: "2026-11-02", doctor: "Aziz Shifokor" });
  });

  test("each tooth keeps its own chain", () => {
    const history = toothChanges([
      finding("a", "14", "Karies", "2026-10-01"),
      finding("b", "14", "Plomba", "2026-10-20"),
      finding("c", "36", "Olindi", "2026-10-10"),
    ]);
    expect(history.map((entry) => [entry.tooth, entry.from, entry.to])).toEqual([
      [14, "Karies", "Plomba"],
      [36, "", "Olindi"],
      [14, "", "Karies"],
    ]);
  });

  test("a row with no tooth or no condition is not a change", () => {
    expect(
      toothChanges([
        toToothFinding(row("x", { tish: "51", holat: "Karies", sana: "2026-10-01" })),
        toToothFinding(row("y", { tish: "14", sana: "2026-10-02" })),
      ]),
    ).toEqual([]);
  });

  test("hand-typed dates survive display untouched", () => {
    expect(displayDate("2026-11-02")).toContain("2026");
    expect(displayDate("kecha")).toBe("kecha");
    expect(displayDate("   ")).toBe("");
  });
});

describe("bemor hujjatlari", () => {
  const BEMOR = "11111111-1111-4111-8111-111111111111";
  const BOSHQA = "22222222-2222-4222-8222-222222222222";

  test("faqat shu bemorga bog‘langan qatorlar, eng yangisi birinchi", () => {
    const docs = documentsForPatient(
      [
        row("c", { bemor_id: BEMOR, turi: "Rentgen", sana: "2026-10-02" }),
        row("b", { bemor_id: BOSHQA, turi: "KT", sana: "2026-11-01" }),
        row("a", { bemor_id: BEMOR, turi: "KT", sana: "2026-09-05" }),
        row("e", { bemor_id: BEMOR, turi: "Rentgen" }, "2026-06-06T00:00:00Z"),
        row("d", { bemor_id: BEMOR, turi: "Panorama" }, "2026-05-05T00:00:00Z"),
      ],
      BEMOR,
    );
    expect(docs.map((doc) => doc.id)).toEqual(["c", "a", "e", "d"]);
    expect(docs.map((doc) => doc.date)).toEqual(["2026-10-02", "2026-09-05", "", ""]);
  });

  test("klinikadagi «tavsif» ham izoh bo‘lib o‘qiladi va fayl yo‘li saqlanadi", () => {
    const [doc] = documentsForPatient(
      [
        row("f", {
          bemor_id: BEMOR,
          turi: "Tahlil natijasi",
          tish: "16",
          tavsif: "Qon tahlili",
          fayl: "biz/hujjatlar/uuid/tahlil.pdf",
          shifokor: "Dr. Zebo",
        }),
      ],
      BEMOR,
    );
    expect(doc.type).toBe("Tahlil natijasi");
    expect(doc.tooth).toBe("16");
    expect(doc.description).toBe("Qon tahlili");
    expect(doc.file).toBe("biz/hujjatlar/uuid/tahlil.pdf");
    expect(doc.doctor).toBe("Dr. Zebo");
  });

  test("tur bo‘yicha sanov va faylli qatorlar soni", () => {
    const docs = documentsForPatient(
      [
        row("g", { bemor_id: BEMOR, turi: "Rentgen", fayl: "biz/rentgen/uuid/o.png" }),
        row("h", { bemor_id: BEMOR, turi: "Rentgen" }),
        row("i", { bemor_id: BEMOR, turi: "KT" }),
        row("j", { bemor_id: BEMOR }),
      ],
      BEMOR,
    );
    const counts = documentCountsByType(docs);
    expect(counts[0]).toEqual({ type: "Rentgen", count: 2 });
    expect(counts.find((c) => c.type === "KT")?.count).toBe(1);
    expect(counts.find((c) => c.type === "")?.count).toBe(1);
    expect(documentsWithFiles(docs)).toBe(1);
  });

  test("bog‘lanmagan yozuv ro‘yxatga tushmaydi", () => {
    expect(documentsForPatient([{ id: "k", created_at: "2026-01-01T00:00:00Z", data: null }], BEMOR)).toEqual(
      [],
    );
  });
});

describe("shifokor faoliyati", () => {
  const stage = (id, data) => toTreatmentStage(row(id, data));

  test("xodim bo‘yicha bajarilgan va ochiq bosqichlar, davolangan bemorlar", () => {
    const activity = doctorActivity([
      stage("a", { bosqich: "Tugadi", shifokor: "Aziz", shifokor_id: "e1", bemor_id: "p1", tolangan: "300000" }),
      stage("b", { bosqich: "Rejalashtirildi", shifokor: "Aziz", shifokor_id: "e1", bemor_id: "p2" }),
      stage("c", { bosqich: "Yakunlandi", shifokor: "Aziz", shifokor_id: "e1", bemor_id: "p1", tolangan: "500000" }),
      stage("d", { bosqich: "Tugadi", shifokor: "Zebo", shifokor_id: "e2", bemor_id: "p3", tolangan: "150000" }),
    ]);
    expect(activity).toEqual([
      { doctorId: "e1", doctorName: "Aziz", procedures: 2, planned: 1, patients: 2, revenue: 800000 },
      { doctorId: "e2", doctorName: "Zebo", procedures: 1, planned: 0, patients: 1, revenue: 150000 },
    ]);
  });

  test("shifokorsiz qator hech kimga biriktirilmaydi, ism bilan yozilgani alohida turadi", () => {
    expect(doctorActivity([stage("a", { bosqich: "Tugadi", bemor_id: "p1", tolangan: "100" })])).toEqual([]);
    const nameOnly = doctorActivity([
      stage("b", { bosqich: "Tugadi", shifokor: "Nodir", tolangan: "100" }),
      stage("c", { bosqich: "Tugadi", shifokor: "Nodir", tolangan: "200" }),
    ]);
    expect(nameOnly).toHaveLength(1);
    expect(nameOnly[0]).toMatchObject({ doctorId: "", doctorName: "Nodir", procedures: 2, revenue: 300 });
  });

  test("reja bosqichlari qabul kartochkasiga xodim ID‘si bilan birigadi", () => {
    const cards = mergeDoctorActivity(
      [{ id: "e1", name: "Aziz", visits: 5, patients: 4, revenue: 900000 }],
      [
        { doctorId: "e1", doctorName: "Aziz", procedures: 3, planned: 1, patients: 2, revenue: 700000 },
        { doctorId: "", doctorName: "Zebo", procedures: 2, planned: 0, patients: 2, revenue: 400000 },
      ],
    );
    // Tushum ikki manbadan qo‘shilmaydi: qabul puli bilan reja «to‘langan»i — bir pul.
    expect(cards[0]).toEqual({
      id: "e1",
      name: "Aziz",
      visits: 5,
      patients: 4,
      revenue: 900000,
      procedures: 3,
      planned: 1,
    });
    expect(cards[1]).toEqual({
      id: "",
      name: "Zebo",
      visits: 0,
      patients: 2,
      revenue: 0,
      procedures: 2,
      planned: 0,
    });
  });
});
