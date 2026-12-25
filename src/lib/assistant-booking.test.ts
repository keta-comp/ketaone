// @ts-nocheck
/**
 * AI yordamchining qabul taklifi — sof qism va ulanish tekshiruvi.
 *
 * Nima uchun test faylda: 3-bosqichda model narsa yozmaydi, faqat taklif beradi.
 * Taklifning sanasi, eskirishi va kartochkadan keyingi yozuv yo'li bir joyda
 * sinalsa — «ertaga 15:20 ga yoz» degan buyruq xato vaqtga yozilmaydi.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  PROPOSAL_MAX_DAYS,
  PROPOSAL_NOTE_MAX,
  PROPOSAL_TTL_MS,
  buildProposal,
  clockLabel,
  clockMinutes,
  dateKeyFromOffset,
  isExpired,
  isInPast,
  moneyLabel,
  payloadOf,
  proposalFingerprint,
  proposalRows,
  resolveProposalDate,
  roundToStep,
  writeInputOf,
} from "./assistant-booking";
import { todayKey } from "./assistant-tools";

const LIB = import.meta.dir;
/** 14:30 (Toshkent) — «bugun» 2026-12-26. */
const NOW = new Date("2026-12-26T09:30:00.000Z");
const TODAY = "2026-12-26";

const CUSTOMER = { id: "c-1", name: "Alisher", phone: "+998901112233" };
const SERVICE = { id: "s-1", name: "Sovuq mikropigmentatsiya", durationMinutes: 90, price: 450000 };
const EMPLOYEE = { id: "e-1", name: "Dilnoza" };

function make(draft, extra = {}) {
  const built = buildProposal({
    draft,
    today: TODAY,
    customer: CUSTOMER,
    service: SERVICE,
    employee: EMPLOYEE,
    source: "voice",
    now: NOW,
    ...extra,
  });
  return built;
}

describe("soat va sana", () => {
  test("soat 15:00, 15.00 va 9:30 ko'rinishlarida bir xil tushuniladi", () => {
    expect(clockMinutes("15:00")).toBe(900);
    expect(clockMinutes("15.00")).toBe(900);
    expect(clockMinutes(" 9:30 ")).toBe(570);
    expect(clockMinutes("15:00:00")).toBe(900);
  });

  test("noto'g'ri soat rad etiladi — model «16:70» yuborsa yozuv bo'lmaydi", () => {
    expect(clockMinutes("24:00")).toBeNull();
    expect(clockMinutes("15:70")).toBeNull();
    expect(clockMinutes("kechqurun")).toBeNull();
    expect(clockMinutes(undefined)).toBeNull();
  });

  test("clockLabel kunning oxirini 00:00 ga aylantiradi", () => {
    expect(clockLabel(900)).toBe("15:00");
    expect(clockLabel(570)).toBe("09:30");
    expect(clockLabel(1440)).toBe("00:00");
  });

  test("offset 0 bugun, 1 ertaga; o'tmish rad etiladi", () => {
    expect(resolveProposalDate({ offsetDays: 0 }, TODAY, NOW)).toEqual({ dateKey: "2026-12-26" });
    expect(resolveProposalDate({ offsetDays: 1 }, TODAY, NOW)).toEqual({ dateKey: "2026-12-27" });
    expect(resolveProposalDate({ offsetDays: -1 }, TODAY, NOW).error).toContain("O'tmishga");
    expect(resolveProposalDate({ date: "2026-12-25" }, TODAY, NOW).error).toContain("o'tmishda");
    expect(resolveProposalDate({ date: "26.12.2026" }, TODAY, NOW).error).toContain("YYYY-MM-DD");
    expect(resolveProposalDate({ date: "2099-01-01" }, TODAY, NOW).error).toContain(
      String(PROPOSAL_MAX_DAYS),
    );
  });

  test("dateKeyFromOffset biznes zonasida sanaladi", () => {
    expect(dateKeyFromOffset(0, NOW)).toBe(TODAY);
    expect(dateKeyFromOffset(1, NOW)).toBe("2026-12-27");
  });

  test("roundToStep 30 daqiqali qavatga eng yaqin tomonga yaxlitlaydi", () => {
    expect(roundToStep(900)).toBe(900);
    expect(roundToStep(914)).toBe(900);
    expect(roundToStep(920)).toBe(930);
    expect(roundToStep(1439)).toBe(1440);
  });
});

describe("taklif qurilishi", () => {
  test("30 daqiqali qadamga yaxlitlanadi va ogohlantirish qo'shiladi", () => {
    const { proposal } = make({ offsetDays: 1, time: "15:20" });
    expect(proposal.timeLabel).toBe("15:30");
    expect(proposal.dateLabel).toBe("2026-12-27");
    expect(proposal.warnings.join(" ")).toContain("15:20");
  });

  test("ISO lahzasi biznes soatiga to'g'ri keladi (15:30 → UTC 10:30)", () => {
    const { proposal } = make({ date: "2026-12-27", time: "15:30" });
    expect(proposal.startsAt).toBe("2026-12-27T10:30:00.000Z");
    // Xizmat 90 daqiqa — tugash vaqti shu yerdan sanaladi.
    expect(proposal.endsAt).toBe("2026-12-27T12:00:00.000Z");
    expect(proposal.durationMinutes).toBe(90);
    // 2026-12-27 — yakshanba (ISO: 7).
    expect(proposal.weekday).toBe(7);
  });

  test("davomiylik model bermasa xizmatniki olinadi", () => {
    expect(make({ offsetDays: 1, time: "11:00" }).proposal.durationMinutes).toBe(90);
    expect(
      make({ offsetDays: 1, time: "11:00", durationMinutes: 45 }).proposal.durationMinutes,
    ).toBe(45);
  });

  test("soat bo'lmasa yoki kun oxirida tutsa taklif tuzilmaydi", () => {
    expect(make({ offsetDays: 1 }).error).toContain("Soat formati");
    expect(make({ offsetDays: 1, time: "23:50" }).error).toContain("Kun oxiri");
  });

  test("izoh uzunligi qisqartiriladi — qabul izohi 300 belgidan oshmaydi", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00", note: "a".repeat(900) });
    expect(proposal.note.length).toBe(PROPOSAL_NOTE_MAX);
  });

  test("xodimsiz biznesda taklif baribir tuziladi va ogohlantirish qoladi", () => {
    const built = make({ offsetDays: 1, time: "11:00" }, { employee: null });
    expect(built.proposal.employee).toBeNull();
    expect(built.proposal.warnings.join(" ")).toContain("Xodim tanlanmadi");
  });
});

describe("eskirish va o'tmish", () => {
  test("kartochka 15 daqiqadan keyin eskirgan hisoblanadi", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00" });
    expect(isExpired(proposal, proposal.createdAt + PROPOSAL_TTL_MS - 1000)).toBe(false);
    expect(isExpired(proposal, proposal.createdAt + PROPOSAL_TTL_MS + 1000)).toBe(true);
    // createdAt yo'qlansa — darrov eskirgan: eskirmagan kartochka yozolmaydi.
    expect(isExpired({ createdAt: 0 })).toBe(true);
  });

  test("tasdiq vaqti o'tib ketsa o'tmishga yozilmaydi", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00" });
    expect(isInPast(proposal, NOW.getTime())).toBe(false);
    expect(isInPast(proposal, Date.parse(proposal.startsAt) + 60_000)).toBe(false);
    expect(isInPast(proposal, Date.parse(proposal.startsAt) + 10 * 60_000)).toBe(true);
  });

  test("bir xil taklif bir xil iz beradi, xodim farqi uni boshqalaydi", () => {
    const a = make({ offsetDays: 1, time: "11:00" }).proposal;
    const b = make({ offsetDays: 1, time: "11:00" }).proposal;
    const c = make({ offsetDays: 1, time: "11:00" }, { employee: null }).proposal;
    expect(proposalFingerprint(a)).toBe(proposalFingerprint(b));
    expect(proposalFingerprint(a)).not.toBe(proposalFingerprint(c));
  });
});

describe("kartochka qatorlari", () => {
  test("tartib: mijoz, xizmat, xodim, sana, davomiylik, narx, izoh", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00", note: "telefon orqali" });
    expect(proposalRows(proposal).map((row) => row.label)).toEqual([
      "Mijoz",
      "Xizmat",
      "Xodim",
      "Sana",
      "Davomiylik",
      "Narx",
      "Izoh",
    ]);
    expect(proposalRows(proposal)[3].value).toBe("2026-12-27 11:00");
  });

  test("xodim bo'lmasa «Keyin tanlanadi» — bo'sh qator qolmaydi", () => {
    const built = make({ offsetDays: 1, time: "11:00" }, { employee: null });
    const row = proposalRows(built.proposal).find((r) => r.label === "Xodim");
    expect(row.value).toBe("Keyin tanlanadi");
  });

  test("narx guruhlanadi, narx bo'lmasa qator chiqmaydi", () => {
    expect(moneyLabel(450000)).toBe("450 000");
    expect(moneyLabel(null)).toBe("");
    const built = make({ offsetDays: 1, time: "11:00" }, { service: { ...SERVICE, price: null } });
    expect(proposalRows(built.proposal).some((row) => row.label === "Narx")).toBe(false);
  });
});

describe("kartochkadan serverga qaytish", () => {
  test("taklif sxemadan o'tadi va qayta o'qiladi", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00" });
    const payload = payloadOf(proposal);
    expect(payload.customer.id).toBe("c-1");
    expect(payload.kind).toBe("appointment");
  });

  test("begona maydon qo'shib yuborilsa rad etiladi", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00" });
    const tampered = { ...payloadOf(proposal), business_id: "boshqa" };
    expect(() => payloadOf(tampered)).toThrow();
  });

  test("bo'sh mijoz ID'si yoki noto'g'ri sana o'tmaydi", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00" });
    const base = payloadOf(proposal);
    expect(() => payloadOf({ ...base, customer: { ...base.customer, id: "" } })).toThrow();
    expect(() => payloadOf({ ...base, startsAt: "2026-12-27 11:00" })).toThrow();
    expect(() => payloadOf({ ...base, createdAt: 0 })).toThrow();
  });

  test("yozuvga faqat ruxsat etilgan maydonlar o'tadi, holat — confirmed", () => {
    const { proposal } = make({ offsetDays: 1, time: "11:00" });
    const data = writeInputOf(payloadOf(proposal));
    expect(data).toEqual({
      service_id: "s-1",
      customer_id: "c-1",
      employee_id: "e-1",
      starts_at: proposal.startsAt,
      duration_minutes: 90,
      note: "",
      status: "confirmed",
    });
    // Filialni model bila olmaydi — u maydon umuman yuborilmaydi.
    expect(data.branch_id).toBeUndefined();
  });

  test("bugungi sana todayKey bilan bir xil zonada", () => {
    expect(todayKey(NOW)).toBe(TODAY);
  });
});

describe("ulanish (statik)", () => {
  const fnSource = () => readFileSync(join(LIB, "assistant-booking.functions.ts"), "utf8");
  const toolsSource = () => readFileSync(join(LIB, "assistant-tools.server.ts"), "utf8");
  const agentSource = () => readFileSync(join(LIB, "assistant-agent.server.ts"), "utf8");
  const cardSource = () =>
    readFileSync(join(LIB, "..", "components", "app", "AssistantBookingCard.tsx"), "utf8");

  test("tasdiq funksiyasi ruxsat, eskirish va o'tmish tekshiruvlaridan o'tadi", () => {
    const text = fnSource();
    expect(text).toContain(
      'export const confirmAssistantBooking = createServerFn({ method: "POST" })',
    );
    expect(text).toContain("middleware([requireSupabaseAuth])");
    expect(text).toContain('requirePermission(context.supabase, "appointments.manage"');
    expect(text).toContain("isExpired(data)");
    expect(text).toContain("isInPast(data)");
  });

  test("yozuv bitta yo'ldan o'tadi — AI fayllari o'zi insert qilmaydi", () => {
    expect(fnSource()).toContain("saveAppointmentRow(");
    for (const text of [fnSource(), toolsSource(), agentSource()]) {
      expect(text).not.toMatch(/from\("appointments"\)\s*\.insert\(/);
      expect(text).not.toMatch(/\.from\("customers"\)\s*\.insert\(/);
    }
  });

  test("taklif qurali faqat `write` imkoniyati ochilganda qo'shiladi", () => {
    const tools = toolsSource();
    expect(tools).toContain('if (scope.allowWrite) caps.push("write")');
    const block = tools.slice(tools.indexOf("...(write"));
    expect(block).toContain("propose_appointment: tool(");
    expect(block).toContain("scope.capture(proposal)");
    // Qural yozmaydi — kartochka yig'ig'iga qo'yadi va yo'riqnoma qaytaradi.
    expect(block).toContain("proposal_ready");
  });

  test("qural nomzodlar ro'yxatini qaytarsa — ID uydirmaydi", () => {
    const tools = toolsSource();
    expect(tools).toContain('if (!("row" in customer)) return { ok: false, ...customer };');
    expect(tools).toContain('if (!("row" in service)) return { ok: false, ...service };');
    expect(tools).toContain('if (!("row" in found)) return { ok: false, ...found };');
  });

  test("aylanish taklifni yig'ib, natijaga qo'shadi", () => {
    const agent = agentSource();
    expect(agent).toContain("const captured: BookingProposal[] = [];");
    expect(agent).toContain("capture: (proposal) => captured.push(proposal)");
    expect(agent).toContain("proposal: captured[0] ?? null");
    expect(agent).toContain("allowWrite: input.allowWrite");
  });

  test("ikkala kanal ham kanalni ochadi, Telegram ochmaydi", () => {
    const web = readFileSync(join(LIB, "workspace.functions.ts"), "utf8");
    const voice = readFileSync(join(LIB, "voice.functions.ts"), "utf8");
    const telegram = readFileSync(join(LIB, "telegram-report.server.ts"), "utf8");
    expect(web).toContain('allowWrite: "web"');
    expect(voice).toContain('allowWrite: "voice"');
    // Botda kartochka yo'q — u yerda yozuv botning o'z dialogidan boradi.
    expect(telegram).not.toContain("allowWrite");
  });

  test("kartochka yozuvni faqat tugma bosilganda yuboradi", () => {
    const card = cardSource();
    expect(card).toContain("confirm({ data: proposal })");
    expect(card).toContain("onClick={() => void save()}");
    expect(card).toContain("disabled={busy || stale}");
    // Qabullar sahifasi yangi qatarni darrov ko'rsin.
    expect(card).toContain('invalidateQueries({ queryKey: ["appointments"] })');
  });
});
