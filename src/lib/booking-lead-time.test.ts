// @ts-nocheck
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

const LEAD_MIGRATION = "supabase/migrations/20261105120000_businesses_booking_lead_minutes.sql";
const GENERATED_SCHEMA = "neon/0001_neon_schema.sql";
const ORM_SCHEMA = "src/db/schema.ts";
const PUBLIC_BOOKING = "src/lib/public-booking.functions.ts";
const LINK_CARD = "src/components/app/booking-link-card.tsx";

function source(path: string): string {
  return readFileSync(path, "utf8");
}

describe("eng yaqin bron daqiqasi (audit P2)", () => {
  test("ustun 0 default bilan keladi — hech bir biznesning oynasi o'zgarmaydi", () => {
    const sql = source(LEAD_MIGRATION);
    expect(sql).toContain("ADD COLUMN IF NOT EXISTS booking_lead_minutes smallint NOT NULL DEFAULT 0");
    expect(source(GENERATED_SCHEMA)).toContain("booking_lead_minutes");
    expect(source(ORM_SCHEMA)).toContain('smallint("booking_lead_minutes").default(0).notNull()');
  });

  test("migratsiya qo'llanilmagan baza sozlamani ko'rsatmaydi, bron esa eskichacha ochiq", () => {
    const fn = source(PUBLIC_BOOKING);
    expect(fn).toContain("async function readLeadMinutes(businessId: string): Promise<number | null>");
    expect(fn).toContain("if (error) return null;");
    expect(fn).toContain("return (await readLeadMinutes(businessId)) ?? 0;");
    expect(source(LINK_CARD)).toContain("link.data.leadMinutes !== null");
  });

  test("bo'sh vaqtlar va bron bir xil cheklovdan foydalanadi", () => {
    const fn = source(PUBLIC_BOOKING);
    expect(fn).toContain("const nowIso = new Date(Date.now() + leadMinutes * 60_000).toISOString();");
    expect(fn.match(/await bookingLeadMinutes\(business\.id\)/g)?.length).toBe(2);
  });

  test("sozlama faqat members.manage uchun", () => {
    const fn = source(PUBLIC_BOOKING);
    const setter = fn.slice(fn.indexOf("export const setBookingLeadMinutes"));
    expect(setter).toContain("requireSupabaseAuth");
    expect(setter).toContain('can(role as MemberRole | null, "members.manage")');
    expect(setter).toContain(".max(24 * 60)");
  });
});
