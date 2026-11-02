/**
 * Dental chart model for the stomatology preset.
 *
 * Findings are stored as ordinary `crm_records` rows of the "odontogramma" module, so
 * tenancy, module enablement and the CRM editor keep working without a dedicated table.
 * This file owns the FDI numbering, the condition vocabulary and the aggregation the
 * chart renders — all pure, so it can be tested without React or Supabase.
 */

import { moneyValue } from "./types";

export const ODONTOGRAMMA_MODULE = "odontogramma";

/** Field keys inside crm_records.data — must match the module definition in crm-config.ts. */
export const TOOTH_FIELD_KEYS = {
  patient: "bemor",
  patientId: "bemor_id",
  tooth: "tish",
  condition: "holat",
  recommendation: "tavsiya",
  date: "sana",
  doctor: "shifokor",
  doctorId: "shifokor_id",
  price: "narx",
  note: "izoh",
} as const;

/** Upper arch, read left to right as the dentist faces the patient (patient's right side first). */
export const UPPER_TEETH = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];

/** Lower arch, same viewer orientation. */
export const LOWER_TEETH = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];

export const ADULT_TEETH = [...UPPER_TEETH, ...LOWER_TEETH];

const TOOTH_POSITION_NAMES: Record<number, string> = {
  1: "Markaziy kesuvchi",
  2: "Yon kesuvchi",
  3: "Jilqim",
  4: "Birinchi o‘ri",
  5: "Ikkinchi o‘ri",
  6: "Birinchi chiynak",
  7: "Ikkinchi chiynak",
  8: "Aql tishi",
};

const QUADRANT_NAMES: Record<number, string> = {
  1: "Yuqori o‘ng",
  2: "Yuqori chap",
  3: "Pastki chap",
  4: "Pastki o‘ng",
};

/** Adult dentition only — primary teeth (FDI 51–85) are out of scope for this chart. */
export function isValidTooth(value: number): boolean {
  return Number.isInteger(value) && ADULT_TEETH.includes(value);
}

export function parseTooth(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isFinite(parsed)) return null;
  return isValidTooth(parsed) ? parsed : null;
}

export function toothQuadrant(tooth: number): number {
  return Math.floor(tooth / 10);
}

export function toothName(tooth: number): string {
  const position = tooth % 10;
  return TOOTH_POSITION_NAMES[position] ?? "";
}

export function quadrantName(tooth: number): string {
  return QUADRANT_NAMES[toothQuadrant(tooth)] ?? "";
}

/** Treated/healthy states never count as "needs attention". */
export const TOOTH_CONDITIONS = [
  "Sog‘lom",
  "Plomba",
  "Kanallar davolangan",
  "Koronka",
  "Ko‘prik",
  "Implant",
  "Olindi",
  "Karies",
  "Pulpit",
  "Periodontit",
  "Davolash kerak",
] as const;

const ATTENTION_CONDITIONS = new Set(["Karies", "Pulpit", "Periodontit", "Davolash kerak"]);
const MISSING_CONDITIONS = new Set(["Olindi"]);

export function needsAttention(condition: string): boolean {
  return ATTENTION_CONDITIONS.has(condition);
}

export function isMissingTooth(condition: string): boolean {
  return MISSING_CONDITIONS.has(condition);
}

/** Chart cell colours; unknown conditions fall back to a neutral chip. */
export function conditionStyle(condition: string): string {
  if (!condition) return "border-border bg-muted text-muted-foreground";
  if (condition === "Sog‘lom") return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (isMissingTooth(condition)) return "border-slate-400 bg-slate-200 text-slate-700";
  if (ATTENTION_CONDITIONS.has(condition)) return "border-rose-300 bg-rose-50 text-rose-800";
  return "border-sky-300 bg-sky-50 text-sky-800";
}

export interface ToothFinding {
  id: string;
  tooth: number | null;
  patientId: string | null;
  condition: string;
  recommendation: string;
  date: string;
  doctor: string;
  doctorId: string | null;
  price: number;
  note: string;
  createdAt: string;
}

type FindingRow = {
  id: string;
  created_at: string;
  data: Record<string, unknown> | null;
};

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

export function toToothFinding(row: FindingRow): ToothFinding {
  const data = row.data ?? {};
  return {
    id: row.id,
    tooth: parseTooth(data[TOOTH_FIELD_KEYS.tooth]),
    patientId: text(data[TOOTH_FIELD_KEYS.patientId]) || null,
    condition: text(data[TOOTH_FIELD_KEYS.condition]),
    recommendation: text(data[TOOTH_FIELD_KEYS.recommendation]),
    date: text(data[TOOTH_FIELD_KEYS.date]),
    doctor: text(data[TOOTH_FIELD_KEYS.doctor]),
    doctorId: text(data[TOOTH_FIELD_KEYS.doctorId]) || null,
    price: Number.parseFloat(text(data[TOOTH_FIELD_KEYS.price])) || 0,
    note: text(data[TOOTH_FIELD_KEYS.note]),
    createdAt: row.created_at,
  };
}

/** Newest first: the record date the clinician entered wins over the insertion time. */
export function sortFindings(findings: ToothFinding[]): ToothFinding[] {
  return [...findings].sort((a, b) => {
    const byDate = (b.date || "").localeCompare(a.date || "");
    if (byDate !== 0) return byDate;
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });
}

/** Findings grouped by tooth number; unnumbered rows are dropped from the chart. */
export function findingsByTooth(findings: ToothFinding[]): Map<number, ToothFinding[]> {
  const grouped = new Map<number, ToothFinding[]>();
  for (const finding of sortFindings(findings)) {
    if (finding.tooth === null) continue;
    const bucket = grouped.get(finding.tooth);
    if (bucket) bucket.push(finding);
    else grouped.set(finding.tooth, [finding]);
  }
  return grouped;
}

export interface DentalSummary {
  recorded: number;
  attention: number;
  missing: number;
  planned: number;
  plannedCost: number;
}

/** Dates in CRM rows are free text — a hand-typed value must never show "Invalid Date". */
export function displayDate(value: string, locale = "uz-UZ"): string {
  const raw = value.trim();
  if (!raw) return "";
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? raw : parsed.toLocaleDateString(locale);
}

export interface ToothChangeEntry {
  id: string;
  tooth: number;
  /** Empty for the first recorded state of that tooth. */
  from: string;
  to: string;
  date: string;
  doctor: string;
  recommendation: string;
  createdAt: string;
}

/**
 * Condition history, read out of the stored findings: every row is one recorded
 * state of a tooth, so consecutive states are the changes. Nothing is invented —
 * a tooth that was never written about produces no entry.
 */
export function toothChanges(findings: ToothFinding[]): ToothChangeEntry[] {
  const entries: ToothChangeEntry[] = [];
  for (const [tooth, list] of findingsByTooth(findings)) {
    // findingsByTooth is newest-first; reading it backwards walks the timeline forward.
    let previous = "";
    for (const finding of [...list].reverse()) {
      if (!finding.condition) continue;
      entries.push({
        id: finding.id,
        tooth,
        from: previous,
        to: finding.condition,
        date: finding.date,
        doctor: finding.doctor,
        recommendation: finding.recommendation,
        createdAt: finding.createdAt,
      });
      previous = finding.condition;
    }
  }
  return entries.sort((a, b) => {
    const byDate = (b.date || b.createdAt).localeCompare(a.date || a.createdAt);
    return byDate !== 0 ? byDate : (b.createdAt || "").localeCompare(a.createdAt || "");
  });
}

/** Every number is derived from stored findings — the chart shows no invented statistics. */
export function dentalSummary(findings: ToothFinding[]): DentalSummary {
  const latest = findingsByTooth(findings);
  let attention = 0;
  let missing = 0;
  let planned = 0;
  let plannedCost = 0;
  for (const list of latest.values()) {
    const current = list[0];
    if (!current) continue;
    if (needsAttention(current.condition)) attention += 1;
    if (isMissingTooth(current.condition)) missing += 1;
    if (current.recommendation.trim() !== "") {
      planned += 1;
      plannedCost += current.price;
    }
  }
  return { recorded: latest.size, attention, missing, planned, plannedCost };
}

export function odontogramTitle(finding: { tooth: number | null; condition: string }): string {
  const tooth = finding.tooth === null ? "Tish" : `Tish ${finding.tooth}`;
  return finding.condition ? `${tooth} — ${finding.condition}` : tooth;
}

export interface ToothFindingDraft {
  patient: string;
  patientId: string;
  tooth: number;
  condition: string;
  recommendation: string;
  date: string;
  doctor: string;
  doctorId: string | null;
  price: string;
  note: string;
}

/** Payload for crm_records.data, built from the chart dialog form. */
export function toFindingData(input: ToothFindingDraft): Record<string, unknown> {
  return {
    [TOOTH_FIELD_KEYS.patient]: input.patient,
    [TOOTH_FIELD_KEYS.patientId]: input.patientId,
    [TOOTH_FIELD_KEYS.tooth]: String(input.tooth),
    [TOOTH_FIELD_KEYS.condition]: input.condition,
    [TOOTH_FIELD_KEYS.recommendation]: input.recommendation,
    [TOOTH_FIELD_KEYS.date]: input.date,
    [TOOTH_FIELD_KEYS.doctor]: input.doctor,
    [TOOTH_FIELD_KEYS.doctorId]: input.doctorId || null,
    [TOOTH_FIELD_KEYS.price]: input.price,
    [TOOTH_FIELD_KEYS.note]: input.note,
  };
}

/** Form defaults for the dialog, filled from an existing finding when editing. */
export function toFindingDraft(finding: ToothFinding | null): ToothFindingDraft {
  return {
    patient: "",
    patientId: "",
    tooth: 0,
    condition: finding?.condition ?? "",
    recommendation: finding?.recommendation ?? "",
    date: finding?.date ?? new Date().toISOString().slice(0, 10),
    doctor: finding?.doctor ?? "",
    doctorId: finding?.doctorId ?? "",
    price: finding?.price ? String(finding.price) : "",
    note: finding?.note ?? "",
  };
}

/* ------------------------------ davolash rejasi ------------------------------ */

/** Stomatologiyadagi reja moduli — klinikada kalit «davolash_rejasi». */
export const DAVOLASH_MODULE = "davolash";

/**
 * Field keys of the treatment-plan module — `davolash` in stomatology and
 * `davolash_rejasi` in the clinic preset use the same names, so one reader
 * serves both. `bosqich` (stage), `narx` (price) and `tolangan` (paid) are the
 * only three the money and progress maths need.
 */
export const TREATMENT_FIELD_KEYS = {
  patient: "bemor",
  patientId: "bemor_id",
  service: "xizmat",
  goal: "maqsad",
  tooth: "tish",
  stage: "bosqich",
  doctor: "shifokor",
  doctorId: "shifokor_id",
  start: "boshlanish",
  due: "muddat",
  price: "narx",
  paid: "tolangan",
  note: "izoh",
} as const;

/** The stage a plan row is created with, so a fresh plan never looks finished. */
export const TREATMENT_FIRST_STAGE = "Rejalashtirildi";

/** Both medical presets close a plan with a different word — treat them alike. */
const TREATMENT_DONE_STAGES = new Set(["Tugadi", "Yakunlandi"]);

/** The middle stage of every plan module's `bosqich` option list. */
const TREATMENT_ACTIVE_STAGE = "Davom etmoqda";

export interface TreatmentRow {
  id: string;
  created_at: string;
  data: Record<string, unknown> | null;
}

export interface TreatmentStage {
  id: string;
  service: string;
  tooth: string;
  stage: string;
  done: boolean;
  doctor: string;
  doctorId: string;
  patientId: string;
  start: string;
  due: string;
  price: number;
  paid: number;
  /** What this row still owes — never negative, overpayment is not a debt. */
  debt: number;
  /** Paid ahead of the plan (prepayment) for this row. */
  credit: number;
  note: string;
  createdAt: string;
}

export interface TreatmentPlanSummary {
  total: number;
  done: number;
  remaining: number;
  price: number;
  paid: number;
  debt: number;
  credit: number;
}

export function isTreatmentStageDone(stage: string): boolean {
  return TREATMENT_DONE_STAGES.has(stage.trim());
}

/** Stage chips reuse the chart's colour language: green = closed, blue = running. */
export function stageStyle(stage: string): string {
  if (isTreatmentStageDone(stage)) return "border-emerald-300 bg-emerald-50 text-emerald-800";
  if (stage.trim() === TREATMENT_ACTIVE_STAGE) return "border-sky-300 bg-sky-50 text-sky-800";
  return "border-dashed border-border bg-card text-muted-foreground";
}

export function toTreatmentStage(row: TreatmentRow): TreatmentStage {
  const data = row.data ?? {};
  const stage = text(data[TREATMENT_FIELD_KEYS.stage]).trim();
  const price = moneyValue(data[TREATMENT_FIELD_KEYS.price]);
  const paid = moneyValue(data[TREATMENT_FIELD_KEYS.paid]);
  return {
    id: row.id,
    // `xizmat` names the procedure in stomatology, `maqsad` in the clinic preset.
    service: text(data[TREATMENT_FIELD_KEYS.service]) || text(data[TREATMENT_FIELD_KEYS.goal]),
    tooth: text(data[TREATMENT_FIELD_KEYS.tooth]).trim(),
    stage,
    done: isTreatmentStageDone(stage),
    doctor: text(data[TREATMENT_FIELD_KEYS.doctor]),
    doctorId: text(data[TREATMENT_FIELD_KEYS.doctorId]).trim(),
    patientId: text(data[TREATMENT_FIELD_KEYS.patientId]).trim(),
    start: text(data[TREATMENT_FIELD_KEYS.start]),
    due: text(data[TREATMENT_FIELD_KEYS.due]),
    price,
    paid,
    debt: Math.max(0, price - paid),
    credit: Math.max(0, paid - price),
    note: text(data[TREATMENT_FIELD_KEYS.note]),
    createdAt: row.created_at,
  };
}

/**
 * Open work first and by the nearest deadline — that is the order a clinic reads
 * a plan in. Rows without dates keep insertion order (newest first).
 */
export function sortStages(stages: TreatmentStage[]): TreatmentStage[] {
  return [...stages].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const byDue = (a.due || "").localeCompare(b.due || "");
    if (byDue !== 0) return byDue;
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });
}

/** Only rows linked to this patient reach the panel — `bemor_id` is the guard. */
export function treatmentStagesForPatient(
  rows: TreatmentRow[],
  customerId: string,
): TreatmentStage[] {
  return sortStages(
    rows
      .filter((row) => text((row.data ?? {})[TREATMENT_FIELD_KEYS.patientId]) === customerId)
      .map(toTreatmentStage),
  );
}

/** Every number is summed from stored rows — the panel never estimates. */
export function treatmentSummary(stages: TreatmentStage[]): TreatmentPlanSummary {
  const summary: TreatmentPlanSummary = {
    total: stages.length,
    done: 0,
    remaining: 0,
    price: 0,
    paid: 0,
    debt: 0,
    credit: 0,
  };
  for (const stage of stages) {
    if (stage.done) summary.done += 1;
    else summary.remaining += 1;
    summary.price += stage.price;
    summary.paid += stage.paid;
    summary.debt += stage.debt;
    summary.credit += stage.credit;
  }
  return summary;
}

/**
 * An odontogram recommendation turned into a plan row: the chart records what the
 * tooth needs, the plan records who does it, for how much and whether it is paid.
 * Field names match the treatment module, so the CRM editor opens the row as usual.
 */
export function toPlanData(finding: ToothFindingDraft): Record<string, unknown> {
  return {
    [TOOTH_FIELD_KEYS.patient]: finding.patient,
    [TOOTH_FIELD_KEYS.patientId]: finding.patientId,
    [TREATMENT_FIELD_KEYS.service]: finding.recommendation,
    [TREATMENT_FIELD_KEYS.tooth]: String(finding.tooth),
    [TREATMENT_FIELD_KEYS.stage]: TREATMENT_FIRST_STAGE,
    [TREATMENT_FIELD_KEYS.start]: finding.date,
    [TREATMENT_FIELD_KEYS.doctor]: finding.doctor,
    [`${TREATMENT_FIELD_KEYS.doctor}_id`]: finding.doctorId || null,
    [TREATMENT_FIELD_KEYS.price]: finding.price,
    [TREATMENT_FIELD_KEYS.paid]: "",
    [TREATMENT_FIELD_KEYS.note]: finding.note,
  };
}

/** The CRM list names a plan row by its procedure and tooth. */
export function planTitle(service: string, tooth: string): string {
  const name = service.trim() || "Muolaja";
  const number = tooth.trim();
  return number ? `${name} — Tish ${number}` : name;
}

export interface DoctorActivity {
  /** Xodim yozuviga bog'langan ID; qo'lda yozilgan ismlarda bo'sh. */
  doctorId: string;
  doctorName: string;
  procedures: number;
  planned: number;
  patients: number;
  /** Bajarilgan bosqichlar bo'yicha to'langan — klinika shu shifokor orqali yig'gan summa. */
  revenue: number;
}

/**
 * Shifokor bo'yicha bajarilgan muolajalar reja qatorlaridan hisoblanadi, qabul
 * jadvalidan emas: stomatolog bir qabulda bir nechta bosqich bajaradi. Ne ID, ne
 * ismi yozilmagan qator hech kimga biriktirilmaydi.
 */
export function doctorActivity(stages: TreatmentStage[]): DoctorActivity[] {
  const grouped = new Map<
    string,
    { doctorId: string; doctorName: string; procedures: number; planned: number; patients: Set<string>; revenue: number }
  >();
  for (const stage of stages) {
    const name = stage.doctor.trim();
    if (!stage.doctorId && !name) continue;
    const key = stage.doctorId || `name:${name}`;
    const entry =
      grouped.get(key) ??
      { doctorId: stage.doctorId, doctorName: name, procedures: 0, planned: 0, patients: new Set<string>(), revenue: 0 };
    if (!entry.doctorName) entry.doctorName = name;
    if (stage.done) {
      entry.procedures += 1;
      entry.revenue += stage.paid;
    } else {
      entry.planned += 1;
    }
    if (stage.patientId) entry.patients.add(stage.patientId);
    grouped.set(key, entry);
  }
  return [...grouped.values()]
    .map((entry) => ({
      doctorId: entry.doctorId,
      doctorName: entry.doctorName || "Shifokor",
      procedures: entry.procedures,
      planned: entry.planned,
      patients: entry.patients.size,
      revenue: entry.revenue,
    }))
    .sort(
      (a, b) =>
        b.procedures - a.procedures || b.revenue - a.revenue || a.doctorName.localeCompare(b.doctorName),
    );
}

export interface VisitActivity {
  id: string;
  name: string;
  visits: number;
  patients: number;
  revenue: number;
}

export interface DoctorCard {
  id: string;
  name: string;
  visits: number;
  patients: number;
  revenue: number;
  procedures: number;
  planned: number;
}

/**
 * Ish ekranidagi shifokor kartochkasi: qabullar jadvali bilan bir xil odamni
 * davolash rejasi bosqichlariga biriktiradi. Qator xodimga bog'lanmagan bo'lsa
 * (eski yozuvlar, qo'lda yozilgan ism) ism bo'yicha izlanadi; topilmasa yangi
 * kartochka ochiladi. Tushum qabul jadvalidan o'zgarmaydi — reja qatoridagi
 * «to‘langan» ko'pincha shu qabulning puli, ikkinchi marta qo'shilsa hisob
 * shishadi. Bemor soni ham qabullardan olinadi; qabuli bo'lmagan shifokorda
 * rejadagi bemorlar sanaladi.
 */
export function mergeDoctorActivity(visits: VisitActivity[], plans: DoctorActivity[]): DoctorCard[] {
  const cards = new Map<string, DoctorCard>();
  for (const visit of visits) {
    cards.set(visit.id, { ...visit, procedures: 0, planned: 0 });
  }
  for (const plan of plans) {
    const byName = plan.doctorId ? undefined : [...cards.values()].find((card) => card.name === plan.doctorName);
    const card = cards.get(plan.doctorId) ?? byName;
    if (card) {
      card.procedures += plan.procedures;
      card.planned += plan.planned;
      continue;
    }
    cards.set(`name:${plan.doctorName}`, {
      id: "",
      name: plan.doctorName,
      visits: 0,
      patients: plan.patients,
      revenue: 0,
      procedures: plan.procedures,
      planned: plan.planned,
    });
  }
  return [...cards.values()].sort(
    (a, b) => b.revenue - a.revenue || b.visits - a.visits || a.name.localeCompare(b.name),
  );
}

/* ------------------------------ rentgen va hujjatlar ------------------------------ *//**
 * Stomatologiyada hujjatlar «rentgen», klinikada «hujjatlar» modulida turadi. Ikkalasi
 * bir xil maydon kalitlarini ishlatadi (`tashxis` klinikada `tavsif` bo'lib yuritiladi),
 * shuning uchun bemor profili bitta ro'yxat bilan ikkala sohani ham qoplaydi.
 */
export const DOCUMENT_FIELD_KEYS = {
  patient: "bemor",
  patientId: "bemor_id",
  type: "turi",
  tooth: "tish",
  date: "sana",
  description: "tashxis",
  descriptionAlt: "tavsif",
  file: "fayl",
  doctor: "shifokor",
  note: "izoh",
} as const;

export interface MedicalDocumentRow {
  id: string;
  created_at: string;
  data: Record<string, unknown> | null;
}

export interface MedicalDocument {
  id: string;
  type: string;
  /** FDI number as typed by the dentist; empty when the document is not tooth-scoped. */
  tooth: string;
  date: string;
  description: string;
  /** Private storage path; empty when the row carries no attachment. */
  file: string;
  doctor: string;
  note: string;
  createdAt: string;
}

export function toMedicalDocument(row: MedicalDocumentRow): MedicalDocument {
  const data = row.data ?? {};
  return {
    id: row.id,
    type: text(data[DOCUMENT_FIELD_KEYS.type]).trim(),
    tooth: text(data[DOCUMENT_FIELD_KEYS.tooth]).trim(),
    date: text(data[DOCUMENT_FIELD_KEYS.date]).trim(),
    description: text(data[DOCUMENT_FIELD_KEYS.description]) || text(data[DOCUMENT_FIELD_KEYS.descriptionAlt]),
    file: text(data[DOCUMENT_FIELD_KEYS.file]).trim(),
    doctor: text(data[DOCUMENT_FIELD_KEYS.doctor]).trim(),
    note: text(data[DOCUMENT_FIELD_KEYS.note]),
    createdAt: row.created_at,
  };
}

/** Newest first, exactly like the chart: the entered date wins over the insertion time. */
export function sortDocuments(documents: MedicalDocument[]): MedicalDocument[] {
  return [...documents].sort((a, b) => {
    const byDate = (b.date || "").localeCompare(a.date || "");
    if (byDate !== 0) return byDate;
    return (b.createdAt || "").localeCompare(a.createdAt || "");
  });
}

/**
 * Only rows carrying this patient's id reach the profile. The linked-records query already
 * filters by the relation, and this guard keeps a hand-edited `bemor_id` from leaking.
 */
export function documentsForPatient(
  rows: MedicalDocumentRow[],
  customerId: string,
): MedicalDocument[] {
  return sortDocuments(
    rows.filter((row) => text((row.data ?? {})[DOCUMENT_FIELD_KEYS.patientId]) === customerId).map(toMedicalDocument),
  );
}

export interface DocumentTypeCount {
  type: string;
  count: number;
}

/** How many documents of each type, most frequent first; undated type groups under "". */
export function documentCountsByType(documents: MedicalDocument[]): DocumentTypeCount[] {
  const counts = new Map<string, number>();
  for (const document of documents) {
    const type = document.type || "";
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.type.localeCompare(b.type)));
}

export function documentsWithFiles(documents: MedicalDocument[]): number {
  return documents.filter((document) => document.file !== "").length;
}
