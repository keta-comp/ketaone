// @ts-nocheck
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

const GUARD_MIGRATION = "supabase/migrations/20261102100000_appointments_unassigned_slot_guard.sql";
const GENERATED_SCHEMA = "neon/0001_neon_schema.sql";
const PUBLIC_BOOKING = "src/lib/public-booking.functions.ts";

/** `from("appointments")` darhol keyin `.insert({...})` keladigan blokni oladi. */
function appointmentInsertBlock(source: string): string {
  const match = /from\("appointments"\)\s*\.insert\(\{([\s\S]*?)\}\)/.exec(source);
  expect(match).not.toBeNull();
  return match[1];
}

describe("xodimsiz bron sloti bandligi (audit P1)", () => {
  test("migratsiya xodimsiz va yaratguvisiz qatorlarni biznes bo'yicha bir-biridan to'sadi", () => {
    const sql = readFileSync(GUARD_MIGRATION, "utf8");
    expect(sql).toContain("appointments_unassigned_slot_no_overlap");
    expect(sql).toContain("EXCLUDE USING gist");
    expect(sql).toContain("business_id WITH =");
    expect(sql).toContain("tstzrange(starts_at, ends_at) WITH &&");
    expect(sql).toContain("employee_id IS NULL");
    expect(sql).toContain("created_by IS NULL");
    expect(sql).toContain("status IN ('new', 'confirmed', 'arrived')");
  });

  test("xodim bandligi saqlanadi — yangi constraint eskisining o'rnini bosmaydi", () => {
    const schema = readFileSync(GENERATED_SCHEMA, "utf8");
    expect(schema).toContain("appointments_no_double_booking");
    expect(schema).toContain("employee_id WITH =");
    expect(schema).toContain("employee_id IS NOT NULL");
  });

  test("neon-transform generatsiyasi guardni yutmaydi (sxema drifti)", () => {
    const schema = readFileSync(GENERATED_SCHEMA, "utf8");
    expect(schema).toContain(
      "ADD CONSTRAINT appointments_unassigned_slot_no_overlap",
    );
  });

  test("ommaviy bron xodimsiz qatorni yaratguvisiz yozadi — taqiq aynan shu holatga tegishli", () => {
    const insert = appointmentInsertBlock(readFileSync(PUBLIC_BOOKING, "utf8"));
    expect(insert).toContain("employee_id: chosen?.id ?? null");
    expect(insert).not.toContain("created_by");
  });

  test("constraint buzilganda mijoz tushunarli xato ko'radi (23P01)", () => {
    expect(readFileSync(PUBLIC_BOOKING, "utf8")).toContain('error.code === "23P01"');
  });
});
