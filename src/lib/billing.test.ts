// @ts-nocheck
/**
 * Narx reestri darvozalari.
 *
 * Reestr — yagona manba: sahifa, Super Admin va to'lov hisob-kitobi shu
 * raqamlarni o'qiydi. Shuning uchun testlar sonlarni qaytarilmaydigan
 * tartibda tekshiradi (oila bo'yicha o'sish, yillik = 10 oylik) va hech
 * bir preset narxsiz qolmasligini kafolatlaydi.
 */
import { expect, test, describe } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_PRICE_FAMILY,
  extendSubscription,
  hasFeature,
  limitsFor,
  meterLabels,
  monthlyPrice,
  PERIOD_DAYS,
  PLAN_IDS,
  PLAN_KEYS,
  PLANS,
  PRESET_PRICE_FAMILY,
  PRICE_FAMILIES,
  priceFamilyOf,
  priceOf,
  TRIAL_DAYS,
  YEARLY_MONTHS,
} from "./billing";

const LIB = (f) => readFileSync(fileURLToPath(new URL(`./${f}`, import.meta.url)), "utf8");
const ROUTE = (f) => readFileSync(fileURLToPath(new URL(`../routes/_authenticated/${f}`, import.meta.url)), "utf8");

const FAMILY_IDS = Object.keys(PRICE_FAMILIES);

describe("plan vocabulary", () => {
  test("the stored plan list is free plus every sellable plan", () => {
    expect(PLAN_IDS[0]).toBe("free");
    expect([...PLAN_IDS].slice(1).sort()).toEqual([...PLAN_KEYS].sort());
  });

  test("no plan name outside the vocabulary survives", () => {
    for (const legacy of ["starter", "business", "enterprise"]) {
      expect(PLAN_IDS).not.toContain(legacy);
      expect(PLANS[legacy]).toBeUndefined();
    }
  });

  test("features only ever grow with the price", () => {
    const start = new Set(PLANS.start.features);
    const pro = new Set(PLANS.pro.features);
    const max = new Set(PLANS.max.features);
    for (const f of start) expect(pro.has(f)).toBe(true);
    for (const f of pro) expect(max.has(f)).toBe(true);
    expect(TRIAL_DAYS).toBeGreaterThan(0);
  });
});

describe("narx oilalari", () => {
  test("har bir oilada uch tarif narxi kamaymaydi — Start < Pro < Max", () => {
    for (const family of FAMILY_IDS) {
      expect(monthlyPrice(family, "start") < monthlyPrice(family, "pro")).toBe(true);
      expect(monthlyPrice(family, "pro") < monthlyPrice(family, "max")).toBe(true);
    }
  });

  test("yillik narx 10 oylikka teng (2 oy bepul), qoidalari bo'yicha", () => {
    expect(YEARLY_MONTHS).toBe(10);
    for (const family of FAMILY_IDS) {
      for (const plan of PLAN_KEYS) {
        expect(priceOf(family, plan, "year")).toBe(monthlyPrice(family, plan) * YEARLY_MONTHS);
        expect(priceOf(family, plan, "month")).toBe(monthlyPrice(family, plan));
      }
    }
  });

  test("har bir preset bitta narx oilasiga tegishli", () => {
    const source = LIB("presets.ts");
    const ids = [...source.matchAll(/id:\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(14);
    for (const id of ids) {
      expect(FAMILY_IDS).toContain(priceFamilyOf(id));
      expect(PRESET_PRICE_FAMILY[id]).toBeDefined();
    }
  });

  test("sartaroshxona, salon, playstation va bilyard — eng arzon oilada (59 ming)", () => {
    for (const id of ["beauty", "barbershop", "playstation", "bilyard"]) {
      expect(priceFamilyOf(id)).toBe("xizmat");
      expect(monthlyPrice("xizmat", "start")).toBe(59_000);
    }
  });

  test("tibbiyot va ta'lim biznes va xizmatdan qimmat", () => {
    for (const plan of PLAN_KEYS) {
      expect(monthlyPrice("tibbiyot", plan) > monthlyPrice("biznes", plan)).toBe(true);
      expect(monthlyPrice("biznes", plan) > monthlyPrice("xizmat", plan)).toBe(true);
    }
  });

  test("notanish soha eng arzon oilaga tushadi — hech kimga ortiqcha narx yozilmaydi", () => {
    expect(priceFamilyOf(null)).toBe(DEFAULT_PRICE_FAMILY);
    expect(priceFamilyOf("yetilmagan_preset")).toBe(DEFAULT_PRICE_FAMILY);
    for (const plan of PLAN_KEYS) {
      const cheapest = Math.min(...FAMILY_IDS.map((f) => monthlyPrice(f, plan)));
      expect(monthlyPrice(DEFAULT_PRICE_FAMILY, plan)).toBe(cheapest);
    }
  });
});

describe("limitlar", () => {
  test("bir xil oila ichida limitlar tarif bilan o'sadi (null = cheksiz)", () => {
    for (const family of FAMILY_IDS) {
      for (const key of ["staff", "records"]) {
        const [start, pro, max] = PLAN_KEYS.map((p) => PRICE_FAMILIES[family].limits[p][key]);
        expect(max).toBeNull();
        if (start !== null && pro !== null) expect(pro > start).toBe(true);
      }
    }
  });

  test("o'quv markazida ustoz soni oila limitidan ko'p, o'quvchilar soni esa oiladik", () => {
    expect(limitsFor("oquv", "start")).toEqual({ staff: 3, records: 150 });
    expect(limitsFor("oquv", "pro")).toEqual({ staff: 10, records: 600 });
    expect(limitsFor("oquv", "max")).toEqual({ staff: null, records: null });
  });

  test("o'lchov nomlari sohaga mos, notanish sohada umumiy", () => {
    expect(meterLabels("stomatologiya").staff).toBe("Faol shifokor");
    expect(meterLabels("oquv").records).toBe("Faol o’quvchi");
    expect(meterLabels("ecommerce").records).toBe("Oylik buyurtma");
    expect(meterLabels("yo'q").staff).toBe(meterLabels(null).staff);
  });
});

describe("muddat hisobi", () => {
  test("oylik 30 kun, yillik 365 kun beradi", () => {
    expect(PERIOD_DAYS.month).toBe(30);
    expect(PERIOD_DAYS.year).toBe(365);
    const now = Date.parse("2026-11-08T00:00:00.000Z");
    expect(Date.parse(extendSubscription(null, "month", now)) - now).toBe(30 * 86_400_000);
    expect(Date.parse(extendSubscription(null, "year", now)) - now).toBe(365 * 86_400_000);
  });

  test("mavjud muddat kelajakda bo'lsa, undan davom etadi", () => {
    const now = Date.parse("2026-11-08T00:00:00.000Z");
    const currentEnd = new Date(now + 10 * 86_400_000).toISOString();
    expect(Date.parse(extendSubscription(currentEnd, "month", now))).toBe(now + 40 * 86_400_000);
  });

  test("period ko'rsatilmasa oylik — eski chaqiruvlar buzilmasin", () => {
    const now = Date.parse("2026-11-08T00:00:00.000Z");
    expect(Date.parse(extendSubscription(null, undefined, now)) - now).toBe(30 * 86_400_000);
  });
});

describe("feature flags over plans", () => {
  const state = { plan: "max", subscription_ends_at: null, trial_ends_at: null };

  test("a Control Center flag switched off hides the feature even on the top plan", () => {
    expect(
      hasFeature({ ...state, features: { ai_assistant: false } }, "ai_assistant"),
    ).toBe(false);
  });

  test("a flag that does not address this workspace is absent, not false", () => {
    expect(hasFeature({ ...state, features: {} }, "ai_assistant")).toBe(
      hasFeature({ ...state, features: null }, "ai_assistant"),
    );
  });

  test("an enabled flag opens the feature for a paying workspace on a plan that lacks it", () => {
    const future = new Date(Date.now() + 30 * 86_400_000).toISOString();
    const free = { plan: "free", subscription_ends_at: future, trial_ends_at: null };
    expect(hasFeature({ ...free, features: { telegram_reports: true } }, "telegram_reports")).toBe(true);
  });
});

describe("reestr ulanishlari", () => {
  test("checkout summani mijozdan emas, soha bo'yicha reestr'dan oladi", () => {
    const fn = LIB("billing.functions.ts");
    expect(fn).toContain("priceOf(family, plan, period)");
    expect(fn).toContain('period: z.enum(["month", "year"])');
    expect(fn).toContain("period: data.period");
    expect(fn).not.toContain("PLANS[data.plan].price");
  });

  test("to'langan fatura yozilgan davrga mos muddat beradi", () => {
    const server = LIB("billing.server.ts");
    expect(server).toContain('inv.period === "year" ? "year" : "month"');
  });

  test("Super Admin qo'lda faollashtirishda narx + fatura + audit bittada yoziladi", () => {
    const fn = LIB("super-admin.functions.ts");
    const grant = fn.slice(fn.indexOf("grantOrganizationSubscription"));
    expect(grant.slice(0, 900)).toContain("requireSuperAdmin(context)");
    expect(grant).toContain('provider: "manual"');
    expect(grant).toContain('status: "paid"');
    expect(grant).toContain("extendSubscription(business.subscription_ends_at as string | null, data.period)");
    expect(grant).toContain('action: "subscription_granted"');
  });

  test("Sahifada qattiq kodlangan narx qolmadi — reestr catalog'ni beradi", () => {
    const page = ROUTE("dashboard.billing.tsx");
    expect(page).toContain("b?.catalog.map");
    expect(page).toContain("plan.prices[period]");
    for (const banned of ["49_000", "99_000", "149_000", "maxUsers"]) {
      expect(page).not.toContain(banned);
    }
  });

  test("sxema ko'zgulari period ustunini biladi", () => {
    const neon = readFileSync(fileURLToPath(new URL("../../neon/0001_neon_schema.sql", import.meta.url)), "utf8");
    expect(neon).toContain("ADD COLUMN IF NOT EXISTS period TEXT NOT NULL DEFAULT 'month'");
    const schema = readFileSync(fileURLToPath(new URL("../db/schema.ts", import.meta.url)), "utf8");
    const table = schema.slice(schema.indexOf('pgTable("billing_invoices"'), schema.indexOf("export const notificationReads"));
    expect(table).toContain("period: text().default('month').notNull()");
    expect(table).toContain("billing_invoices_period_check");
  });
});
