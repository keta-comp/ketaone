// @ts-nocheck
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";
import { PRESETS, hiddenRoutesForPreset, isRouteAllowed, menuForPreset } from "./presets";
import { buildQueueBoard } from "./queue";

const HERE = import.meta.dir;
const QUEUE_ROUTE_FILE = join(HERE, "..", "routes", "_authenticated", "dashboard.queue.tsx");
const QUEUE_PATH = "/dashboard/queue";

/** `listAppointments` qaytaradigan qator shakliga mos namunalar. */
const appt = (id, startsAt, status, extra = {}) => ({
  id,
  starts_at: startsAt,
  status,
  services: { name: "Konsultatsiya" },
  customers: { full_name: "Aziza Rahimova" },
  employees: { full_name: "Dilshod Karimov" },
  ...extra,
});

describe("navbat raqamlari", () => {
  test("raqam boshlanish vaqti tartibidan chiqadi, bekor qilingan va kelmagan sanalmaydi", () => {
    const board = buildQueueBoard([
      appt("a4", "2026-11-14T11:00:00+05:00", "no_show"),
      appt("a1", "2026-11-14T09:00:00+05:00", "new"),
      appt("a3", "2026-11-14T10:00:00+05:00", "cancelled"),
      appt("a2", "2026-11-14T09:30:00+05:00", "confirmed"),
    ]);
    expect(board.waiting.map((ticket) => [ticket.id, ticket.label])).toEqual([
      ["a1", "01"],
      ["a2", "02"],
    ]);
    expect(board.done).toBe(0);
  });

  test("«Keldi» ichkarida, «Yakunlandi» hisobda, qolgani navbatda turadi", () => {
    const board = buildQueueBoard([
      appt("a1", "2026-11-14T09:00:00+05:00", "completed"),
      appt("a2", "2026-11-14T09:30:00+05:00", "arrived"),
      appt("a3", "2026-11-14T10:00:00+05:00", "new"),
    ]);
    expect(board.serving.map((ticket) => ticket.id)).toEqual(["a2"]);
    expect(board.waiting.map((ticket) => ticket.id)).toEqual(["a3"]);
    expect(board.done).toBe(1);
    expect(board.pending).toBe(2);
    expect(board.next.id).toBe("a3");
  });

  test("bajarilgan yozuv raqam oladi, lekin navbat ro'yxatiga chiqmaydi", () => {
    const board = buildQueueBoard([
      appt("a1", "2026-11-14T08:00:00+05:00", "completed"),
      appt("a2", "2026-11-14T09:00:00+05:00", "arrived"),
    ]);
    expect(board.serving[0].number).toBe(2);
    expect(board.waiting).toEqual([]);
    expect(board.next).toBe(null);
  });

  test("vaqt biznes soat mintaqasida o'qiladi — server UTC'da ishlasa ham", () => {
    const board = buildQueueBoard([appt("a1", "2026-11-14T04:00:00Z", "new")]);
    expect(board.waiting[0].time).toBe("09:00");
  });

  test("bog'lanmagan xizmat, bemor yoki shifokor bo'sh qoladi (panic yo'q)", () => {
    const board = buildQueueBoard([
      appt("a1", "2026-11-14T09:00:00+05:00", "confirmed", {
        services: null,
        customers: null,
        employees: null,
      }),
    ]);
    expect(board.waiting[0]).toMatchObject({ person: "", service: "", staff: "" });
  });

  test("bo'sh kun — hamma ko'rsatkich nol", () => {
    expect(buildQueueBoard([])).toEqual({
      serving: [],
      waiting: [],
      done: 0,
      pending: 0,
      next: null,
    });
  });
});

describe("navbat ekranining ulanishi", () => {
  const page = readFileSync(QUEUE_ROUTE_FILE, "utf8");

  test("ekran faqat tibbiy ikki soha menyuda — boshqalarida umuman yo'q", () => {
    const open = Object.keys(PRESETS)
      .filter((id) => menuForPreset(id).some((item) => item.to === QUEUE_PATH))
      .sort();
    expect(open).toEqual(["klinika", "stomatologiya"]);
  });

  test("bo'lim-san'li presetda (bilyard/playstation) URL orqali ham ochilmaydi", () => {
    expect(hiddenRoutesForPreset("bilyard").has(QUEUE_PATH)).toBe(true);
    expect(isRouteAllowed("playstation", QUEUE_PATH)).toBe(false);
    expect(isRouteAllowed("klinika", QUEUE_PATH)).toBe(true);
  });

  test("sahifa preset menyusini to'siq qiladi va bugungi kunni oladi", () => {
    expect(page).toContain("offers(QUEUE_ROUTE)");
    expect(page).toContain("dayBoundsIso(day)");
    expect(page).toContain("listAppointments");
    expect(page).toContain("LIVE_REFETCH_MS");
  });

  test("ekranda shaxsiy ma'lumot yo'q — telefon va tashxis chiqmaydi", () => {
    expect(page).not.toContain("phone");
    expect(page).not.toContain("shikoyat");
  });

  test("sahifadagi har bir t() kaliti uchta lug'atda ham bor", () => {
    const tables = { en, ru, kaa };
    const re = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
    let match;
    let seen = 0;
    while ((match = re.exec(page))) {
      const key = JSON.parse(`"${match[1]}"`);
      for (const [lang, table] of Object.entries(tables)) {
        expect(Object.prototype.hasOwnProperty.call(table, key), `${lang} yetishmaydi: ${key}`).toBe(true);
      }
      seen += 1;
    }
    expect(seen).toBeGreaterThan(8);
  });

  test("menyu yorlig'i tarjima qilingan (DashboardShell t(item.label) qiladi)", () => {
    for (const table of [en, ru, kaa]) expect(typeof table["Elektron navbat"]).toBe("string");
  });
});
