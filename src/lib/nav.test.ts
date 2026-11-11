// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { buildNavItems, mobileTabsForNav } from "@/lib/nav";
import { crmConfigForPreset, enabledModuleKeys, isClubPreset, menuForPreset, PRESETS } from "@/lib/presets";

function crm(overrides = {}) {
  return {
    industry: "stomatologiya",
    role: "owner",
    branchCount: 0,
    config: { presetId: "stomatologiya", modules: [] },
    ...overrides,
  };
}

describe("sidebar navigation", () => {
  test("without config only the dashboard is offered", () => {
    expect(buildNavItems(undefined)).toEqual([
      { to: "/dashboard", label: "Umumiy ko‘rinish", icon: "dashboard", section: "core" },
    ]);
  });

  test("every preset menu entry is present for the owner", () => {
    const items = buildNavItems(crm());
    for (const entry of menuForPreset("stomatologiya")) expect(items.some((i) => i.to === entry.to)).toBe(true);
    expect(new Set(items.map((i) => i.to)).size).toBe(items.length);
  });

  test("restricted roles lose admin and finance entries but keep daily work", () => {
    const cashier = buildNavItems(crm({ role: "cashier" }));
    const paths = cashier.map((i) => i.to);
    expect(paths).toContain("/dashboard/customers");
    expect(paths).not.toContain("/dashboard/settings");
    expect(paths).not.toContain("/dashboard/finance");

    const receptionist = buildNavItems(crm({ role: "receptionist" }));
    expect(receptionist.map((i) => i.to)).toContain("/dashboard/appointments");
    expect(receptionist.map((i) => i.to)).not.toContain("/dashboard/payroll");
  });

  test("tenant modules join the menu without duplicating built-ins", () => {
    const items = buildNavItems(
      crm({
        config: {
          presetId: "stomatologiya",
          modules: [
            { key: "davolash_rejalari", label: "Davolash rejalari" },
            { key: "mijozlar", label: "Mijozlar", link: "/dashboard/customers" },
          ],
        },
      }),
    );
    const dynamic = items.find((i) => i.to === "/dashboard/crm/davolash_rejalari");
    expect(dynamic?.section).toBe("industry");
    // A configured module that points at a built-in page never duplicates or relabels it:
    // the preset's own terminology wins.
    expect(items.filter((i) => i.to === "/dashboard/customers").length).toBe(1);
    expect(items.find((i) => i.to === "/dashboard/customers")?.label).toBe("Bemorlar");

    const customOnly = buildNavItems(
      crm({ config: { presetId: "universal", modules: [{ key: "yetakchi", label: "Yetakchilar" }] } }),
    );
    expect(customOnly.some((i) => i.to === "/dashboard/crm/yetakchi")).toBe(true);
  });

  test("a module linked to a switched-off section never reaches the menu", () => {
    for (const [presetId, to] of [
      ["stomatologiya", "/dashboard/orders"],
      ["oquv", "/dashboard/inventory"],
      ["universal", "/dashboard/leads"],
    ]) {
      const items = buildNavItems(
        crm({ industry: presetId, config: { presetId, modules: [{ key: "maxsus", label: "Maxsus", link: to }] } }),
      );
      expect(items.some((i) => i.to === to)).toBe(false);
    }
  });

  test("existing branches keep the entry even when the preset omits it", () => {
    const barbershop = { industry: "beauty", role: "owner", branchCount: 0, config: { presetId: "barbershop", modules: [] } };
    expect(buildNavItems(barbershop).some((i) => i.to === "/dashboard/branches")).toBe(false);
    expect(buildNavItems({ ...barbershop, branchCount: 2 }).some((i) => i.to === "/dashboard/branches")).toBe(true);
  });

  test("salon menyusi yashirilgan modullarni saqlangan konfiguratsiyadan qaytarmaydi", () => {
    const saved = [
      { key: "mijozlar", label: "Mijozlar", link: "/dashboard/customers" },
      { key: "qabul", label: "Qabul" },
      { key: "xizmatlar", label: "Xizmatlar" },
      { key: "ustalar", label: "Ustalar" },
      { key: "tolovlar", label: "To‘lovlar" },
    ];
    const items = buildNavItems(crm({ industry: "beauty", config: { presetId: "beauty", modules: saved } }));
    expect(items.filter((i) => i.to.startsWith("/dashboard/crm/"))).toEqual([]);
    expect(items.map((i) => i.to)).toContain("/dashboard/services");
    expect(items.map((i) => i.to)).toContain("/dashboard/employees");
  });

  test("to'lovlar faqat yadro sahifasida turadi — eski saqlangan modul ham qaytmaydi", () => {
    for (const presetId of ["ecommerce", "smm", "qurilish", "universal"]) {
      const items = buildNavItems(
        crm({
          industry: presetId,
          config: { presetId, modules: [{ key: "tolovlar", label: "To‘lovlar" }] },
        }),
      );
      expect(items.filter((i) => i.to === "/dashboard/payments").length).toBe(1);
      expect(items.some((i) => i.to === "/dashboard/crm/tolovlar")).toBe(false);
    }
    // Soha o'z nomini saqlaydi: bitta bo'lim, lekin SMM/qurilish atamasi bilan.
    const label = (id) =>
      buildNavItems(crm({ industry: id, config: { presetId: id, modules: [] } })).find(
        (i) => i.to === "/dashboard/payments",
      )?.label;
    expect(label("ecommerce")).toBe("To‘lovlar");
    expect(label("smm")).toBe("Oylik to‘lovlar");
    expect(label("qurilish")).toBe("Avanslar va to‘lovlar");
  });

  test("hech bir presetda to'lovlar ikkita bo'lib chiqmaydi", () => {
    for (const presetId of Object.keys(PRESETS)) {
      const items = buildNavItems(
        crm({
          industry: presetId,
          config: { presetId, modules: crmConfigForPreset(presetId).modules },
        }),
      );
      const entries = items.filter(
        (i) => i.to === "/dashboard/payments" || i.to === "/dashboard/crm/tolovlar",
      );
      expect(entries.length).toBeLessThanOrEqual(1);
    }
  });

  test("a CRM module sharing a built-in name is suffixed, not hidden", () => {
    const items = buildNavItems(
      crm({
        industry: "universal",
        config: { presetId: "universal", modules: [{ key: "mijozlar_crm", label: "Mijozlar" }] },
      }),
    );
    const customers = items.filter((i) => i.label.startsWith("Mijozlar"));
    expect(customers.map((i) => i.to)).toContain("/dashboard/customers");
    expect(customers.map((i) => i.to)).toContain("/dashboard/crm/mijozlar_crm");
    expect(customers.find((i) => i.to === "/dashboard/crm/mijozlar_crm")?.label).toBe("Mijozlar (CRM)");
  });
});

describe("mobil pastki panel", () => {
  const club = { industry: "playstation", role: "owner", branchCount: 0, config: { presetId: "playstation", modules: [] } };

  test("klubda beshinchi bo'limgacha turadi — birinchi joy bugungi bronlar", () => {
    const tabs = mobileTabsForNav(club);
    expect(tabs.map((tab) => tab.to)).toEqual([
      "/dashboard/appointments",
      "/dashboard/program",
      "/dashboard/mobile",
      "/dashboard/telegram",
      "/dashboard/booking",
    ]);
    expect(tabs.every((tab) => !tab.isMenu)).toBe(true);
    // Odatiy CRM menyusi klubning pastki bariga hech qachon sizib o'tmaydi.
    expect(tabs.some((tab) => tab.to.startsWith("/dashboard/crm/"))).toBe(false);
  });

  test("klubda Telegram rolsiz qolsa «Menyu» tugmasi qo'shiladi", () => {
    const tabs = mobileTabsForNav({ ...club, role: "receptionist" });
    expect(tabs.length).toBeLessThanOrEqual(5);
    expect(tabs[tabs.length - 1].isMenu).toBe(true);
    // Qabul xodimi ham bronlar ro'yxatisidan chiqmasligi kerak.
    expect(tabs[0].to).toBe("/dashboard/appointments");
  });

  test("salon va barbershopda Asosiy/Qabullar/Kassa + Menyu ketma-ket keladi", () => {
    for (const presetId of ["beauty", "barbershop"]) {
      const tabs = mobileTabsForNav(
        { industry: "beauty", role: "owner", branchCount: 0, config: { presetId, modules: [] } },
      );
      expect(tabs.map((tab) => tab.to)).toEqual([
        "/dashboard",
        "/dashboard/appointments",
        "/dashboard/payments",
        "",
      ]);
      expect(tabs[3].label).toBe("Menyu");
    }
  });

  test("har bir presetda panel tugmalari menyudagi ochiq bo'limlardan olinadi", () => {
    for (const presetId of Object.keys(PRESETS)) {
      const source = { industry: presetId, role: "owner", branchCount: 0, config: { presetId, modules: [] } };
      const allowed = new Set(buildNavItems(source).map((item) => item.to));
      const tabs = mobileTabsForNav(source);
      expect(tabs.length).toBeGreaterThanOrEqual(2);
      // Telefonda pastki menyu 4–5 bo'limdan oshmasligi kerak.
      expect(tabs.length).toBeLessThanOrEqual(5);
      // Klubda o'z bo'limlari to'liq turadi; boshqa sohada oxirgi joy «Menyu»ga beriladi.
      expect(Boolean(tabs[tabs.length - 1].isMenu)).toBe(!isClubPreset(presetId));
      for (const tab of tabs.filter((item) => !item.isMenu)) {
        expect(allowed.has(tab.to)).toBe(true);
      }
      expect(new Set(tabs.map((tab) => tab.to)).size).toBe(tabs.length);
    }
  });

  test("konfiguratsiyasi yo'q biznesda ham panel ochiq sahifalarni ko'rsatadi", () => {
    expect(mobileTabsForNav(undefined).map((tab) => tab.to)).toEqual(["/dashboard", ""]);
  });
});
