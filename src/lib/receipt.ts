/**
 * Kvitansiya / narxnama — davolash rejasi qatorlaridan chop etiladigan varaqa.
 *
 * Bu modul faqat hisoblaydi: yozuvlar, jami, to'langan va qoldiq `dental.ts`
 * tomonidan o'qilgan CRM qatorlaridan keladi, sana va raqam esa qat'iy
 * aniqlanadi (baza yozuvi yo'q). Shuning uchun chop etilgan hujjat ekrandagi
 * panel bilan bir xil summani ko'rsatadi — hech qachon taxmin qilmaydi.
 */

import { treatmentSummary, type TreatmentStage } from "./dental";

export interface ReceiptLine {
  /** Varaqa tartibining birinchi raqami emas — qator ostida chop etilgan №. */
  no: number;
  service: string;
  tooth: string;
  doctor: string;
  stage: string;
  /** Sxematip sanali xom matn — formatlash komponentda, shu yerda emas. */
  date: string;
  price: number;
  paid: number;
  debt: number;
}

export interface ReceiptDocument {
  number: string;
  /** ISO-sana (yyyy-mm-dd) — varaqa sarlavhasidagi «Sana». */
  issueDate: string;
  business: string;
  patient: string;
  lines: ReceiptLine[];
  total: number;
  paid: number;
  debt: number;
  credit: number;
}

export interface ReceiptInput {
  business: string;
  patient: string;
  customerId: string;
  stages: TreatmentStage[];
  /** Testlarda kunni qo'lda berish mumkin; bo'lmasa bugungi sana olinadi. */
  issueDate?: string;
}

/**
 * Nomlangan mijoz + kun = bitta raqam, hech qanday hisoblagichsiz: bir xil
 * sanada qayta chop etsa ham hujjat raqami o'zgarmaydi.
 */
export function receiptNumber(customerId: string, issueDate: string): string {
  const day = issueDate.slice(0, 10).replace(/-/g, "");
  const tail = customerId.replace(/[^0-9a-zA-Z]/g, "").slice(-4).toUpperCase().padStart(4, "0");
  return `KV-${day}-${tail}`;
}

/** CRM maydonlari erkin matn — bo'sh xizmat nomi varaqa chetida qolmasin. */
function serviceLabel(stage: TreatmentStage): string {
  return stage.service.trim() || "Muolaja";
}

function lineDate(stage: TreatmentStage): string {
  return stage.done ? stage.start || stage.due || "" : stage.due || stage.start || "";
}

export function toReceiptLines(stages: TreatmentStage[]): ReceiptLine[] {
  return stages.map((stage, index) => ({
    no: index + 1,
    service: serviceLabel(stage),
    tooth: stage.tooth,
    doctor: stage.doctor,
    stage: stage.stage,
    date: lineDate(stage),
    price: stage.price,
    paid: stage.paid,
    debt: stage.debt,
  }));
}

/**
 * Bir varaqa: reja qatorlari va ularning yig'indisi. `issueDate`ni chaqiruvchi
 * beradi (komponentda — bugungi kun), shuning uchun funksiya soat libosiga
 * bog'liq emas va testlarda bir xil natija beradi.
 */
export function buildReceipt(input: ReceiptInput): ReceiptDocument {
  const issueDate = (input.issueDate ?? new Date().toISOString()).slice(0, 10);
  const lines = toReceiptLines(input.stages);
  const summary = treatmentSummary(input.stages);
  return {
    number: receiptNumber(input.customerId, issueDate),
    issueDate,
    business: input.business.trim(),
    patient: input.patient.trim(),
    lines,
    total: summary.price,
    paid: summary.paid,
    debt: summary.debt,
    credit: summary.credit,
  };
}
