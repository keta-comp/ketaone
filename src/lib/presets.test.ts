// @ts-nocheck
import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { INDUSTRY_PRESETS, isCoreRelationTarget } from "@/lib/crm-config";
import { quickActionLabels } from "@/lib/crm-core";
import en from "@/lib/i18n/en";
import kaa from "@/lib/i18n/kaa";
import ru from "@/lib/i18n/ru";
import {
  ALL_CUSTOMER_FIELDS,
  INDUSTRIES,
  PRESETS,
  SUB_PRESETS,
  applyMissingParts,
  attachPresetId,
  coreTerm,
  crmConfigForPreset,
  customerFormForPreset,
  customerNextStepsForPreset,
  droppedModulesForPreset,
  enabledModuleKeys,
  hiddenRoutesForPreset,
  homeRouteForPreset,
  isModuleEnabled,
  isRouteAllowed,
  isSectionVisible,
  isClubPreset,
  isEducationPreset,
  isMedicalPreset,
  menuForPreset,
  medicalCardModuleKey,
  medicalDocumentModuleKey,
  medicalModuleKeys,
  missingPresetParts,
  presetForId,
  readStoredConfig,
  resolvePresetId,
  serviceTermsForPreset,
  termsForPreset,
  workflowForPreset,
} from "@/lib/presets";

const ROUTES_DIR = fileURLToPath(new URL("../routes/_authenticated/", import.meta.url));

function routeFile(to) {
  const parts = to.replace(/^\/dashboard/, "").split("/").filter(Boolean);
  if (!parts.length) return "dashboard.index.tsx";
  if (parts[0] === "crm") return "dashboard.crm.$moduleKey.tsx";
  return `dashboard.${parts.join(".")}.tsx`;
}

const PRESET_IDS = Object.keys(PRESETS);

describe("preset registry", () => {
  test("every industry option maps to a preset with data", () => {
    expect(INDUSTRIES.length).toBe(13);
    for (const option of INDUSTRIES) {
      const preset = presetForId(resolvePresetId(option.key));
      expect(preset?.industryKey).toBe(option.key);
      expect(preset?.name).toBe(option.label);
      expect(preset?.emoji).toBe(option.emoji);
      // Klub presetlarida (PlayStation, Bilyard) CRM moduli yo'q: bo'limlari oq ro'yxat bilan belgilanadi.
      if (preset?.allowedRoutes) {
        expect(crmConfigForPreset(preset.id).modules).toEqual([]);
        continue;
      }
      expect(crmConfigForPreset(preset.id).modules.length).toBeGreaterThan(0);
    }
  });

  test("urug'langan qator sxemaga mos: industry satr, config jsonb obyekti", () => {
    // `crm_configs.industry` NOT NULL va `config` jsonb. Satrga aylanib qolgan konfiguratsiyada
    // `config->>'presetId'` NULL bo'ladi, administrator esa sababsiz «Nimadir xato ketdi» ko'radi —
    // shuning uchun har bir presetni urug'lash uchun yaroqli holatida tekshiramiz.
    for (const id of PRESET_IDS) {
      const preset = presetForId(id);
      expect(typeof preset?.industryKey).toBe("string");
      expect(preset?.industryKey?.length ?? 0).toBeGreaterThan(0);
      const seeded = attachPresetId(preset!.industryKey, { ...crmConfigForPreset(id), presetId: id });
      expect(Array.isArray(seeded.modules)).toBe(true);
      expect(Array.isArray(seeded.dashboardWidgets)).toBe(true);
      expect(seeded.presetId).toBe(id);
      expect(JSON.parse(JSON.stringify(seeded)).presetId).toBe(id);
    }
  });

  test("sub-presets reuse their parent module payload", () => {
    const barbershop = presetForId("barbershop");
    expect(barbershop?.industryKey).toBe("beauty");
    expect(barbershop?.parentId).toBe("beauty");
    expect(SUB_PRESETS["beauty"]?.map((p) => p.id)).toEqual(["barbershop"]);
    expect(INDUSTRIES.some((i) => i.key === "barbershop")).toBe(false);
  });

  test("presetId resolves explicitly first, then by industry", () => {
    expect(resolvePresetId("beauty", "barbershop")).toBe("barbershop");
    expect(resolvePresetId("beauty", "nomalum")).toBe("beauty");
    expect(resolvePresetId("beauty")).toBe("beauty");
    expect(resolvePresetId("Boshqa soha")).toBe("universal");
    expect(resolvePresetId(null)).toBe("universal");
  });

  test("attachPresetId fills legacy configs and is idempotent", () => {
    const legacy = { modules: [], pipelineStages: [], terminology: {}, dashboardWidgets: [], automations: [] };
    const attached = attachPresetId("stomatologiya", legacy);
    expect(attached.presetId).toBe("stomatologiya");
    expect(attachPresetId("stomatologiya", attached)).toBe(attached);
    expect(attachPresetId("beauty", { ...attached, presetId: "barbershop" }).presetId).toBe("barbershop");
  });

  test("menu routes exist and never duplicate", () => {
    for (const id of PRESET_IDS) {
      const menu = menuForPreset(id);
      const seen = new Set();
      for (const item of menu) {
        expect(item.to.startsWith("/dashboard")).toBe(true);
        expect(seen.has(item.to)).toBe(false);
        seen.add(item.to);
        expect(existsSync(`${ROUTES_DIR}${routeFile(item.to)}`)).toBe(true);
      }
    }
  });

  test("core entry points stay in the menu unless the preset switches them off", () => {
    const required = [
      "/dashboard/customers",
      "/dashboard/orders",
      "/dashboard/products",
    ];
    for (const id of PRESET_IDS) {
      const menu = menuForPreset(id);
      const hidden = hiddenRoutesForPreset(id);
      // Klublarda «Umumiy ko‘rinish» yo‘q — menyu birinchi bo‘limdan boshlanadi.
      const first = presetForId(id).allowedRoutes ? homeRouteForPreset(id) : "/dashboard";
      expect(menu[0].to).toBe(first);
      for (const to of required) {
        expect(menu.some((item) => item.to === to)).toBe(!hidden.has(to));
      }
    }
  });

  // Murojaatlar bo'limi mahsulotdan butunlay olib tashlandi: hech bir preset ocholmaydi,
  // sahifa fayli mavjud emas, konfiguratsiyadagi link esa menyuga chiqmaydi.
  test("Murojaatlar hech qanday presetda qaytib ochilmaydi", () => {
    for (const id of PRESET_IDS) expect(hiddenRoutesForPreset(id).has("/dashboard/leads")).toBe(true);
    expect(existsSync(`${ROUTES_DIR}${routeFile("/dashboard/leads")}`)).toBe(false);
  });

  test("the industries the owner switched off really lost those sections", () => {
    for (const id of ["stomatologiya", "klinika", "oquv", "beauty", "barbershop"]) {
      expect(isSectionVisible(id, "/dashboard/orders")).toBe(false);
    }
    expect(isSectionVisible("oquv", "/dashboard/inventory")).toBe(false);
    expect(isSectionVisible("oquv", "/dashboard/customers")).toBe(true);
    expect(isSectionVisible("oquv", "/dashboard/leads")).toBe(false);
    expect(isSectionVisible("beauty", "/dashboard/leads")).toBe(false);
    expect(isSectionVisible("ecommerce", "/dashboard/orders")).toBe(true);
    expect(isSectionVisible("ecommerce", "/dashboard/inventory")).toBe(true);
    expect(isSectionVisible("universal", "/dashboard/inventory")).toBe(true);
  });

  // Brief §16–17: PlayStation va Bilyard klublarida FAQAT 4 bo'lim bo'ladi,
  // qolgan har bir CRM sahifasi (menyu ham, URL ham) yopiq qoladi.
  test("klub presetlarida faqat o'z bo'limlari ochiq, qolgan hammasi yopiq", () => {
    // Har klubning ro'yxati o'ziga — bilyardni o'zgartirish playstation'ga tegmaydi.
    const playstationMenu = [
      "/dashboard/appointments",
      "/dashboard/program",
      "/dashboard/mobile",
      "/dashboard/telegram",
      "/dashboard/booking",
    ];
    expect(menuForPreset("playstation").map((item) => item.to)).toEqual(playstationMenu);
    expect(menuForPreset("bilyard").map((item) => item.to)).toEqual(playstationMenu);
    for (const id of ["playstation", "bilyard"]) {
      // Mobil bosh sahifa bugungi bronlarga tushadi — klubda «Umumiy ko‘rinish» yo'q.
      expect(homeRouteForPreset(id)).toBe("/dashboard/appointments");
      // klub sozlamalari bo'limi har klubda o'z nomi bilan yuritiladi
      expect(menuForPreset(id).at(-1)?.label).toBe(
        id === "bilyard" ? "Stollar sozlamalari" : "Konsollar sozlamalari",
      );
      // Odatiy CRM menyusi klubda ochilmaydi.
      for (const to of [
        "/dashboard",
        "/dashboard/customers",
        "/dashboard/orders",
        "/dashboard/products",
        "/dashboard/inventory",
        "/dashboard/employees",
        "/dashboard/finance",
        "/dashboard/payroll",
        "/dashboard/team",
        "/dashboard/analytics",
        "/dashboard/crm-builder",
        // SMS eslatmalar — ega/administrator bo'limi; klub menyusi o'z 5 bo'limidan chiqmaydi.
        "/dashboard/ai-operator",
      ]) {
        expect(isRouteAllowed(id, to)).toBe(false);
      }
      // Sozlamalar menyuda emas, lekin ochiq: klubga o'tgan biznes turini ortga
      // qaytarish shu sahifa orqali bo'ladi.
      expect(isRouteAllowed(id, "/dashboard/settings")).toBe(true);
      expect(menuForPreset(id).some((item) => item.to === "/dashboard/settings")).toBe(false);
      expect(isModuleEnabled(id, "mijozlar")).toBe(false);
    }
    // Klub sahifalari boshqa hech bir soha ochilmaydi.
    for (const id of PRESET_IDS) {
      if (id === "playstation" || id === "bilyard") continue;
      for (const to of ["/dashboard/program", "/dashboard/mobile", "/dashboard/booking"]) {
        expect(isRouteAllowed(id, to)).toBe(false);
        expect(menuForPreset(id).some((item) => item.to === to)).toBe(false);
      }
    }
  });

  test("har klub bron obyektini o'z nomi bilan ataydi, boshqa soha — xizmat", () => {
    expect(isClubPreset("playstation")).toBe(true);
    expect(isClubPreset("bilyard")).toBe(true);
    expect(isClubPreset("barbershop")).toBe(false);
    // Ikkala klub bir xil «Qurilma» so'ziga qulflanmaydi: stol — bilyard, konsol — playstation.
    expect(serviceTermsForPreset("bilyard")).toEqual({ one: "Stol", many: "Stollar" });
    expect(serviceTermsForPreset("playstation")).toEqual({ one: "Konsol", many: "Konsollar" });
    expect(serviceTermsForPreset("stomatologiya")).toEqual({ one: "Xizmat", many: "Xizmatlar" });
    // Klubda bron — `appointments` atamasi ham shunga aylanadi.
    expect(coreTerm("playstation", "appointments")).toEqual({ one: "Bron", many: "Bronlar" });
    // Atalmagan preset ham xavfsiz: klub atamasi chiqib qolmasligi kerak.
    expect(serviceTermsForPreset(null)).toEqual({ one: "Xizmat", many: "Xizmatlar" });
  });

  test("every enabled module has a menu entry", () => {
    for (const id of PRESET_IDS) {
      const menu = menuForPreset(id);
      const targets = new Set(menu.map((item) => item.to));
      for (const module of crmConfigForPreset(id).modules) {
        if (!isModuleEnabled(id, module.key)) continue;
        expect(module.link ?? `/dashboard/crm/${module.key}`).toBeTruthy();
        expect(targets.has(module.link ?? `/dashboard/crm/${module.key}`)).toBe(true);
      }
      expect(enabledModuleKeys(id).length).toBe(
        crmConfigForPreset(id).modules.filter((m) => isModuleEnabled(id, m.key)).length,
      );
    }
  });

  test("workflow exposes the industry pipeline", () => {
    for (const id of PRESET_IDS) {
      const workflow = workflowForPreset(id);
      expect(workflow.pipelineStages.length).toBeGreaterThan(0);
      expect(workflow.appointmentStatuses).toContain("confirmed");
      expect(workflow.bookingLabel.length).toBeGreaterThan(0);
      expect(crmConfigForPreset(id).pipelineStages).toEqual(workflow.pipelineStages);
    }
  });

  test("menu labels are translated in every language", () => {
    for (const id of PRESET_IDS) {
      for (const item of menuForPreset(id)) {
        for (const table of [en, ru, kaa]) {
          expect(Object.prototype.hasOwnProperty.call(table, item.label)).toBe(true);
        }
      }
    }
  });

  test("module, field and widget labels are translated in every language", () => {
    const missing = [];
    for (const id of PRESET_IDS) {
      const config = crmConfigForPreset(id);
      const labels = new Set();
      for (const module of config.modules) {
        labels.add(module.label);
        for (const field of module.fields ?? []) {
          labels.add(field.label);
          // Select values are shown as-is in tables, boards and filters, so they need translations too.
          for (const option of field.options ?? []) labels.add(option);
        }
      }
      for (const widget of config.dashboardWidgets) labels.add(widget.label);
      for (const stage of config.pipelineStages) labels.add(stage);
      for (const label of labels) {
        for (const [name, table] of [["en", en], ["ru", ru], ["kaa", kaa]]) {
          if (!Object.prototype.hasOwnProperty.call(table, label)) missing.push(`${id}/${name}: ${label}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test("patient-data modules are registry-known, menu-hidden and role-gated", () => {
    for (const id of PRESET_IDS) {
      const keys = medicalModuleKeys(id);
      const registryKeys = new Set(crmConfigForPreset(id).modules.map((m) => m.key));
      for (const key of keys) {
        expect(registryKeys.has(key)).toBe(true);
        const item = menuForPreset(id).find((entry) => entry.to === `/dashboard/crm/${key}`);
        expect(item?.permission).toBe("medical.view");
      }
      // Nothing else in the menu claims the medical permission.
      for (const item of menuForPreset(id)) {
        if (item.permission !== "medical.view") continue;
        expect(keys).toContain(item.to.replace("/dashboard/crm/", ""));
      }
    }
    expect(medicalModuleKeys("klinika").length).toBeGreaterThan(0);
    expect(medicalModuleKeys("universal")).toEqual([]);
  });

  test("anamnez kartasi preset kaliti bilan ochiladi va tibbiy modul ro'yxatida turadi", () => {
    expect(medicalCardModuleKey("stomatologiya")).toBe("bemor_kartasi");
    expect(medicalCardModuleKey("klinika")).toBe("tibbiy_karta");
    for (const id of PRESET_IDS) {
      const card = medicalCardModuleKey(id);
      if (!card) continue;
      // Mijoz profili kartani shu kalitdan o'qiydi: kalit tibbiy modullar ro'yxatida
      // bo'lmasa, server uni vakolatsiz xodimdan himoyalamaydi.
      expect(medicalModuleKeys(id)).toContain(card);
      expect(menuForPreset(id).some((item) => item.to === `/dashboard/crm/${card}`)).toBe(true);
    }
    for (const id of PRESET_IDS) {
      if (id === "stomatologiya" || id === "klinika") continue;
      expect(medicalCardModuleKey(id)).toBeNull();
    }
  });

  test("hujjatlar paneli tibbiy modul kalitidan va uning maydon nomlaridan o'qiydi", () => {
    expect(medicalDocumentModuleKey("stomatologiya")).toBe("rentgen");
    expect(medicalDocumentModuleKey("klinika")).toBe("hujjatlar");
    for (const id of PRESET_IDS) {
      const key = medicalDocumentModuleKey(id);
      if (id !== "stomatologiya" && id !== "klinika") {
        // Boshqa yo'nalishlarda profil hujjatlar bo'limini ko'rsatmaydi.
        expect(key).toBeNull();
        continue;
      }
      // Kalit tibbiy modullar ro'yxatida bo'lmasa, server ro'yxatni himolamaydi.
      expect(medicalModuleKeys(id)).toContain(key);
      // Panel DOCUMENT_FIELD_KEYS bo'yicha o'qiydi — nomlar o'zgarsa ro'yxat bo'sh qoladi.
      const fields = new Set(
        (crmConfigForPreset(id).modules.find((m) => m.key === key)?.fields ?? []).map((f) => f.key),
      );
      for (const field of ["bemor", "turi", "sana", "fayl", "shifokor"]) {
        expect(fields.has(field)).toBe(true);
      }
      // Izoh stomatologiyada «tashxis», klinikada «tavsif» — kamida bittasi bo'lishi shart.
      expect(fields.has("tashxis") || fields.has("tavsif")).toBe(true);
      // Stomatologiyada rasm konkret tishga bog'lanadi, klinikada tish raqami yo'q.
      expect(fields.has("tish")).toBe(id === "stomatologiya");
    }
  });

  test("tibbiy ish ekrani qarzdorlikni reja modulidan o'qiydi", () => {
    const dental = crmConfigForPreset("stomatologiya").dashboardWidgets;
    expect(dental.find((w) => w.key === "davolash_qarzdorlik")).toMatchObject({
      kind: "field_difference",
      moduleKey: "davolash",
      fieldKey: "narx",
      minusKey: "tolangan",
    });
    expect(dental.find((w) => w.key === "davolash_tugadi")).toMatchObject({
      kind: "module_count",
      moduleKey: "davolash",
      where: { field: "bosqich", value: "Tugadi" },
    });

    // Klinika bir xil panelni o'z reja moduli bilan ishlatadi.
    const clinic = crmConfigForPreset("klinika").dashboardWidgets;
    expect(clinic.find((w) => w.key === "reja_qarzdorlik")).toMatchObject({
      kind: "field_difference",
      moduleKey: "davolash_rejasi",
      fieldKey: "narx",
      minusKey: "tolangan",
    });

    // Qoldiq hisobi tibbiy sohalarga xos — boshqa yo'nalishlarda vidjet paydo bo'lmaydi.
    for (const id of PRESET_IDS) {
      if (id === "stomatologiya" || id === "klinika") continue;
      for (const widget of crmConfigForPreset(id).dashboardWidgets) {
        expect(widget.kind).not.toBe("field_difference");
      }
    }
  });

  test("sync proposes only registry parts a stored config predates", () => {
    for (const id of PRESET_IDS) {
      const fresh = attachPresetId(presetForId(id).industryKey, { ...crmConfigForPreset(id), presetId: id });
      expect(missingPresetParts(fresh, id)).toEqual({ modules: [], widgets: [], fields: [] });
    }

    // A config saved before the dental modules existed gets exactly the missing ones.
    const dental = crmConfigForPreset("stomatologiya");
    const stale = {
      ...dental,
      modules: dental.modules.filter((m) => m.key !== "odontogramma" && m.key !== "bemor_kartasi"),
      dashboardWidgets: dental.dashboardWidgets.filter(
        (w) => w.key !== "davolash_rejada" && w.key !== "davolash_davom",
      ),
    };
    const missing = missingPresetParts(stale, "stomatologiya");
    expect(missing.modules.map((m) => m.key)).toEqual(["odontogramma", "bemor_kartasi"]);
    expect(missing.widgets.map((w) => w.key)).toEqual(["davolash_rejada", "davolash_davom"]);
    expect(missingPresetParts(dental, "nomalum")).toEqual({ modules: [], widgets: [], fields: [] });
  });

  test("o'qishda saqlangan konfiguratsiya reestr bo'limlariga ko'ra to'ldiriladi", () => {
    // AI biznes tavsifidan yasalgan konfiguratsiya: reestr bo'limlari umuman yo'q.
    // Menyu ularni ko'rsatadi, sahifa esa «Modul topilmadi» deb qolardi.
    const stored = {
      presetId: "stomatologiya",
      modules: [
        { key: "bemorlar", label: "Bemorlar", link: "/dashboard/customers" },
        { key: "xronika", label: "Qabul xronikasi", fields: [{ key: "sana", label: "Sana", type: "date" }] },
      ],
      pipelineStages: [],
      dashboardWidgets: [],
      automations: [],
      terminology: {},
    };

    const healed = readStoredConfig("stomatologiya", stored);
    const keys = healed.modules.map((m) => m.key);
    for (const key of ["odontogramma", "bemor_kartasi", "davolash", "rentgen"]) {
      expect(keys).toContain(key);
    }
    // Tenant'ning o'z bo'limlari birinchi keladi va o'zgartirilmaydi.
    expect(keys.slice(0, 2)).toEqual(["bemorlar", "xronika"]);
    expect(healed.modules[1].fields).toEqual([{ key: "sana", label: "Sana", type: "date" }]);
    // Preset yopgan bo'limlar tiklanmaydi — aks holda yashirin bo'lim qayta ochilardi.
    for (const key of PRESETS["stomatologiya"].hiddenModuleKeys) expect(keys).not.toContain(key);

    // Ikki marta o'qish bir xil natija beradi: yozuvlar va tartib barqaror.
    expect(readStoredConfig("stomatologiya", healed)).toEqual(healed);
    // Soha kaliti saqlangan JSON'da bo'lmasa ham `industry` orqali topiladi.
    expect(readStoredConfig("stomatologiya", { ...stored, presetId: null }).presetId).toBe("stomatologiya");
  });

  test("har bir soha — klinika ham — o'qishda o'z reestr bo'limlarini oladi", () => {
    for (const id of PRESET_IDS) {
      // Bo'sh (masalan AI yasagan) konfiguratsiya: hech qaysi bo'lim sanalmagan.
      const healed = readStoredConfig(PRESETS[id].industryKey, {
        presetId: id,
        modules: [],
        pipelineStages: [],
        dashboardWidgets: [],
        automations: [],
        terminology: {},
      });
      const keys = healed.modules.map((m) => m.key);
      expect(new Set(keys).size).toBe(keys.length);
      for (const module of crmConfigForPreset(id).modules) {
        if (isModuleEnabled(id, module.key)) expect(keys).toContain(module.key);
        else expect(keys).not.toContain(module.key);
      }
    }
    // Klinikaning tibbiy bo'limlari shu qoidaga stomatologiyadan keyin ham bo'ysunadi.
    const clinic = readStoredConfig("klinika", {
      presetId: "klinika",
      modules: [],
      pipelineStages: [],
      dashboardWidgets: [],
      automations: [],
      terminology: {},
    }).modules.map((m) => m.key);
    for (const key of PRESETS["klinika"].medicalModuleKeys) expect(clinic).toContain(key);
  });

  test("sync appends new fields to modules a tenant already has", () => {
    const dental = crmConfigForPreset("stomatologiya");
    const treatment = dental.modules.find((m) => m.key === "davolash");
    const shippedLater = ["tish", "muddat", "shifokor", "tolangan"];
    const before = {
      ...dental,
      presetId: "stomatologiya",
      modules: dental.modules.map((m) =>
        m.key === "davolash"
          ? { ...m, fields: (m.fields ?? []).filter((f) => !shippedLater.includes(f.key)) }
          : m,
      ),
    };
    const missing = missingPresetParts(before, "stomatologiya");
    expect(missing.fields.map((entry) => entry.moduleKey)).toEqual(["davolash"]);
    expect(missing.fields[0].fields.map((f) => f.key)).toEqual(shippedLater);

    // Applying keeps the module in place, preserves its own field order and only appends.
    const { config } = applyMissingParts(before, "stomatologiya");
    const after = config.modules.find((m) => m.key === "davolash");
    expect(after?.fields?.slice(0, -shippedLater.length).map((f) => f.key)).toEqual(
      (before.modules.find((m) => m.key === "davolash")?.fields ?? []).map((f) => f.key),
    );
    expect(after?.fields?.slice(-shippedLater.length).map((f) => f.key)).toEqual(shippedLater);
    expect(
      after?.fields?.filter((f) => shippedLater.includes(f.key)).map((f) => f.label),
    ).toEqual(treatment?.fields?.filter((f) => shippedLater.includes(f.key)).map((f) => f.label));
    expect(after?.link).toBe(treatment?.link);
    expect(config.modules.map((m) => m.key)).toEqual(dental.modules.map((m) => m.key));
  });

  test("switching presets only reports modules the target does not offer", () => {
    for (const from of PRESET_IDS) {
      const previous = attachPresetId(presetForId(from).industryKey, {
        ...crmConfigForPreset(from),
        presetId: from,
      });
      for (const to of PRESET_IDS) {
        const dropped = droppedModulesForPreset(previous, to);
        const offered = new Set(enabledModuleKeys(to));
        for (const module of dropped) expect(offered.has(module.key)).toBe(false);
        for (const module of previous.modules) {
          if (offered.has(module.key)) expect(dropped.some((d) => d.key === module.key)).toBe(false);
        }
        if (from === to) expect(dropped).toEqual([]);
      }
    }
  });

  test("a section page is named exactly like its menu entry", () => {
    for (const id of PRESET_IDS) {
      const menu = new Map(menuForPreset(id).map((item) => [item.to, item.label]));
      const terms = termsForPreset(id);
      for (const [key, term] of Object.entries(terms)) {
        const label = menu.get(`/dashboard/${key}`);
        // Bo'lim menyu yoki sahifasi bo'lmasa nom solishtirilmaydi (leads, yashirin modullar).
        if (!label) continue;
        expect(term.many).toBe(label);
        expect(term.one.length).toBeGreaterThan(0);
      }
    }
  });

  test("an o‘quvchi is not a client and a kurs is not a product", () => {
    expect(coreTerm("oquv", "products")).toEqual({ one: "Kurs", many: "Kurslar" });
    expect(coreTerm("oquv", "customers")).toEqual({ one: "O‘quvchi", many: "O‘quvchilar" });
    expect(coreTerm("oquv", "appointments").one).toBe("Sinov darsi");
    expect(coreTerm("stomatologiya", "customers")).toEqual({ one: "Bemor", many: "Bemorlar" });
    // Tibbiy sohalarda xizmatlar katalogi — /dashboard/services, products esa SKU'liqicha.
    expect(coreTerm("stomatologiya", "products")).toEqual({ one: "Mahsulot", many: "Mahsulotlar" });
    expect(coreTerm("stomatologiya", "employees")).toEqual({ one: "Shifokor", many: "Shifokorlar" });
    expect(coreTerm("klinika", "customers").one).toBe("Bemor");
    expect(coreTerm("klinika", "employees").one).toBe("Shifokor");
    expect(coreTerm("ecommerce", "products").one).toBe("Mahsulot");
    // Salon: katalog — xizmatlar (services), jamoa — ustalar; mahsulot sahifasi SKU'liqicha qoladi.
    expect(coreTerm("beauty", "employees")).toEqual({ one: "Usta", many: "Ustalar" });
    expect(coreTerm("barbershop", "employees").one).toBe("Sartarosh");
    expect(coreTerm("beauty", "products").one).toBe("Mahsulot");
    // Sohasiz/universal bizneslar umumiy shaklda qoladi, nomlashuvi yo‘q preset ham.
    expect(coreTerm("universal", "products").one).toBe("Xizmat yoki mahsulot");
    expect(coreTerm("nomalum", "customers")).toEqual({ one: "Mijoz", many: "Mijozlar" });
    expect(coreTerm(null, "customers").many).toBe("Mijozlar");
  });

  test("salon va sartaroshxona menyusi faqat haqiqiy sahifalardan quriladi", () => {
    for (const id of ["beauty", "barbershop"]) {
      const menu = menuForPreset(id);
      const targets = menu.map((item) => item.to);
      // Erkin matn modullari (qabul/xizmatlar/ustalar/tolovlar) yadroning o'z sahifasiga almashtirildi.
      expect(targets.filter((to) => to.startsWith("/dashboard/crm/"))).toEqual([]);
      for (const to of [
        "/dashboard/services",
        "/dashboard/employees",
        "/dashboard/appointments",
        "/dashboard/payments",
        "/dashboard/finance",
      ]) {
        expect(targets).toContain(to);
      }
      // Bir bo'lim ikki nomda ko'rinmasligi uchun nomlar ham noyob.
      expect(new Set(menu.map((item) => item.label)).size).toBe(menu.length);
      expect(isModuleEnabled(id, "xizmatlar")).toBe(false);
      expect(hiddenRoutesForPreset(id).has("/dashboard/orders")).toBe(true);
    }
    // Modul sahifasiga to'g'ridan-to'g'ri kirgan yanga biznes haqiqiy sahifaga tushadi.
    const modules = crmConfigForPreset("beauty").modules;
    expect(modules.find((m) => m.key === "xizmatlar")?.link).toBe("/dashboard/services");
    expect(modules.find((m) => m.key === "ustalar")?.link).toBe("/dashboard/employees");
    expect(modules.find((m) => m.key === "qabul")?.link).toBe("/dashboard/appointments");
    expect(modules.find((m) => m.key === "tolovlar")?.link).toBe("/dashboard/payments");
  });

  test("stomatologiya va klinika menyusi ham haqiqiy sahifalardan quriladi", () => {
    for (const id of ["stomatologiya", "klinika"]) {
      const menu = menuForPreset(id);
      const targets = menu.map((item) => item.to);
      for (const to of [
        "/dashboard/services",
        "/dashboard/employees",
        "/dashboard/appointments",
        "/dashboard/payments",
        "/dashboard/finance",
      ]) {
        expect(targets).toContain(to);
      }
      // Qabul, shifokor va to'lov — yadro sahifalari; erkin matn modullari takrorlanmaydi.
      for (const key of ["qabul", "shifokorlar", "tolovlar"]) {
        expect(targets).not.toContain(`/dashboard/crm/${key}`);
        expect(isModuleEnabled(id, key)).toBe(false);
      }
      expect(new Set(menu.map((item) => item.label)).size).toBe(menu.length);
    }
    // Tibbiy yozuvlar o'z ornida qoladi va vakolat talab qiladi.
    const dental = menuForPreset("stomatologiya");
    expect(dental.some((i) => i.to === "/dashboard/crm/odontogramma" && i.permission === "medical.view")).toBe(true);
    expect(dental.some((i) => i.to === "/dashboard/crm/davolash")).toBe(true);
    expect(menuForPreset("klinika").some((i) => i.to === "/dashboard/crm/bolimlar")).toBe(true);
    // To'g'ridan-to'g'ri kirgan URL ham haqiqiy sahifaga chiqadi.
    const modules = crmConfigForPreset("stomatologiya").modules;
    expect(modules.find((m) => m.key === "qabul")?.link).toBe("/dashboard/appointments");
    expect(modules.find((m) => m.key === "shifokorlar")?.link).toBe("/dashboard/employees");
    expect(modules.find((m) => m.key === "tolovlar")?.link).toBe("/dashboard/payments");
  });

  test("avtoservis va xizmat ko‘rsatishda bitta obyekt ikki joyda ko'rinmaydi", () => {
    const garage = menuForPreset("avtoservis").map((item) => item.to);
    for (const to of [
      "/dashboard/services",
      "/dashboard/employees",
      "/dashboard/payments",
      "/dashboard/crm/servis",
      "/dashboard/crm/avtomobillar",
    ]) {
      expect(garage).toContain(to);
    }
    // Usta — xodimlar jadvalida, "Servis buyurtmalari" esa faqat CRM modulida qoladi.
    expect(garage).not.toContain("/dashboard/crm/ustalar");
    expect(garage).not.toContain("/dashboard/orders");
    expect(coreTerm("avtoservis", "products")).toEqual({ one: "Ehtiyot qism", many: "Ehtiyot qismlar" });
    expect(coreTerm("avtoservis", "employees").one).toBe("Usta");

    const outbound = menuForPreset("xizmat").map((item) => item.to);
    expect(outbound).toContain("/dashboard/services");
    expect(outbound).toContain("/dashboard/orders");
    expect(outbound).not.toContain("/dashboard/crm/xizmatlar");
    expect(coreTerm("xizmat", "products")).toEqual({ one: "Mahsulot", many: "Mahsulotlar" });

    for (const [id, key, link] of [
      ["avtoservis", "ustalar", "/dashboard/employees"],
      ["avtoservis", "tolovlar", "/dashboard/payments"],
      ["xizmat", "xizmatlar", "/dashboard/services"],
      ["xizmat", "tolovlar", "/dashboard/payments"],
    ]) {
      expect(crmConfigForPreset(id).modules.find((m) => m.key === key)?.link).toBe(link);
      expect(isModuleEnabled(id, key)).toBe(false);
    }
  });

  test("ecommerce, SMM, qurilish va universal: to'lovlar bitta bo'lim, eski havola ishlaydi", () => {
    for (const id of ["ecommerce", "smm", "qurilish", "universal"]) {
      const menu = menuForPreset(id);
      expect(menu.filter((item) => item.to === "/dashboard/payments").length).toBe(1);
      expect(menu.some((item) => item.to === "/dashboard/crm/tolovlar")).toBe(false);
      expect(isModuleEnabled(id, "tolovlar")).toBe(false);
      // Modul sahifasiga to'g'ridan-to'g'ri kirgan eski biznes haqiqiy daftariga tushadi.
      expect(crmConfigForPreset(id).modules.find((m) => m.key === "tolovlar")?.link).toBe(
        "/dashboard/payments",
      );
      expect(new Set(menu.map((item) => item.label)).size).toBe(menu.length);
    }
    expect(coreTerm("smm", "payments").many).toBe("Oylik to‘lovlar");
    expect(coreTerm("qurilish", "payments").many).toBe("Avanslar va to‘lovlar");
  });

  test("sahifasi bo'lmagan (yashirin) modulga bog'lanish qolmaydi", () => {
    // Bog'lanish yashirin modulga qolsa, forma eski yozuvni ko'rsatadi-yu, tezkor
    // "yangi qo'shish" "Modul o'chirilgan" xatosi bilan qaytadi.
    const broken = [];
    for (const id of PRESET_IDS) {
      for (const module of crmConfigForPreset(id).modules) {
        // Link bilan ochiladigan modul o'z formasini ko'rsatmaydi — bog'lami yashirin.
        if (module.link || !isModuleEnabled(id, module.key)) continue;
        for (const field of module.fields ?? []) {
          if (field.type !== "relation" || !field.targetModule) continue;
          const reachable =
            isCoreRelationTarget(field.targetModule) || isModuleEnabled(id, field.targetModule);
          if (!reachable) broken.push(`${id}.${module.key}.${field.key} → ${field.targetModule}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  test("quick actions use the industry wording of the resolved preset", () => {
    expect(quickActionLabels("oquv").customer).toBe("O‘quvchi");
    expect(quickActionLabels("stomatologiya").customer).toBe("Bemor");
    expect(quickActionLabels("ecommerce").order).toBe("Buyurtma");
    expect(quickActionLabels("beauty").customer).toBe("Mijoz");
    expect(quickActionLabels(null).customer).toBe("Mijoz");
    // Saqlangan soha nomi soha kaliti emas — universal shaklga qaytadi.
    expect(quickActionLabels("O‘quv markazi").customer).toBe("Mijoz");
  });

  test("har presetning mijoz formasida barcha ustunlar bir marta saqlangan", () => {
    const problems = [];
    for (const id of PRESET_IDS) {
      const profile = customerFormForPreset(id);
      const listed = [...profile.core, ...profile.extra, ...profile.hidden];
      if (new Set(listed).size !== listed.length) problems.push(`${id}: maydon ikki marta ko‘rsatilgan`);
      for (const field of listed) {
        if (!ALL_CUSTOMER_FIELDS.includes(field)) problems.push(`${id}: noma'lum maydon ${field}`);
      }
      // Yashirin maydon yozuvni yo'q qilmaydi — u profilda baribir turadi, shuning
      // uchun forma holatida saqlanib, tahrirlashda ochiladi.
      for (const field of ALL_CUSTOMER_FIELDS) {
        if (!listed.includes(field)) problems.push(`${id}: ${field} profilda yo‘q`);
      }
      if (profile.core[0] !== "full_name" || !profile.core.includes("phone"))
        problems.push(`${id}: ism va telefon asosiy qatorda emas`);
    }
    expect(problems).toEqual([]);
  });

  test("sohaga mos maydon savoli har bir tilda tarjima qilingan", () => {
    const problems = [];
    for (const id of PRESET_IDS) {
      for (const [field, label] of Object.entries(customerFormForPreset(id).labels)) {
        if (!(ALL_CUSTOMER_FIELDS as string[]).includes(field))
          problems.push(`${id}: noma'lum maydon uchun savol — ${field}`);
        for (const [name, table] of [["en", en], ["ru", ru], ["kaa", kaa]]) {
          if (!Object.prototype.hasOwnProperty.call(table, label))
            problems.push(`${id}/${name}: ${label}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  test("savol bir xil ustundan soha nomini so'raydi", () => {
    // Bazada ustunlar soni o'zgarmaydi (migratsiya yo'q), lekin forma har sohada
    // boshqa savol beradi: klinika bemorni, o'quv markazi o'quvchi va ota-onani,
    // avtoservis mijoz va avtomobilni, savdo xaridorni so'raydi.
    const label = (id, field) => customerFormForPreset(id).labels[field];
    expect(label("klinika", "full_name")).toBe("Bemor ismi *");
    expect(label("stomatologiya", "notes")).toBe("Shikoyat yoki anamnez");
    expect(label("oquv", "full_name")).toBe("O‘quvchi ismi *");
    expect(label("oquv", "notes")).toBe("Ota-ona ismi va telefoni");
    expect(label("avtoservis", "notes")).toBe("Avtomobil modeli va raqami");
    expect(label("ecommerce", "full_name")).toBe("Xaridor ismi *");
    expect(label("qurilish", "location")).toBe("Obyekt manzili");
    expect(label("xizmat", "location")).toBe("Buyurtma manzili");
    // Umumiy soha o'z nomini qaytarmaydi — forma eski savolni saqlaydi.
    expect(customerFormForPreset("universal").labels).toEqual({});
  });

  test("profil e'lon qilmagan soha hech qanday maydonni yashirmaydi", () => {
    const fallback = customerFormForPreset("hozircha-nomaalum");
    expect(fallback.core).toEqual(["full_name", "phone"]);
    expect(fallback.hidden).toEqual([]);
    expect([...fallback.core, ...fallback.extra].sort()).toEqual([...ALL_CUSTOMER_FIELDS].sort());
  });

  test("keyingi qadam faqat ochiq sahifaga va mijozga bog'lanadigan maydonga olib kiradi", () => {
    const problems = [];
    for (const id of PRESET_IDS) {
      for (const step of customerNextStepsForPreset(id)) {
        if (step.kind === "module") {
          if (!isModuleEnabled(id, step.moduleKey)) {
            problems.push(`${id}: yashirin modulga qadam — ${step.moduleKey}`);
            continue;
          }
          const to = `/dashboard/crm/${step.moduleKey}`;
          if (!isRouteAllowed(id, to)) problems.push(`${id}: sahifa yashirin — ${to}`);
          const module = crmConfigForPreset(id).modules.find((m) => m.key === step.moduleKey);
          const field = (module?.fields ?? []).find((f) => f.key === step.linkField);
          if (!field) problems.push(`${id}.${step.moduleKey}: ${step.linkField} maydoni yo‘q`);
          else if (field.type !== "relation" || field.targetModule !== "customers")
            problems.push(
              `${id}.${step.moduleKey}.${step.linkField}: mijozga bog‘lanmaydi (${field.type}/${field.targetModule})`,
            );
        } else {
          const to =
            step.kind === "order"
              ? "/dashboard/orders"
              : step.kind === "group"
                ? "/dashboard/groups"
                : "/dashboard/appointments";
          if (!isRouteAllowed(id, to)) problems.push(`${id}: sahifa yashirin — ${to}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  test("klubdan tashqari har presetda sohaviy keyingi qadam taklif qilinadi", () => {
    const silent = [];
    for (const id of PRESET_IDS) {
      if (isClubPreset(id)) continue;
      if (customerNextStepsForPreset(id).length === 0) silent.push(id);
    }
    expect(silent).toEqual([]);
  });

  test("klub presetlarida mijoz formasini sozlash va qadam taklifi umuman yo'q", () => {
    const clubs = PRESET_IDS.filter(isClubPreset);
    expect(clubs.length).toBeGreaterThan(0);
    for (const id of clubs) {
      // Klub CRM yadrosini ishlatmaydi: forma profili bo'lsa keraksiz maydon
      // ko'rsatilardi, qadam bo'lsa bron o'rniga mijoz varag'i ochilardi.
      expect(PRESETS[id].customerForm).toBeUndefined();
      expect(PRESETS[id].customerNextSteps).toBeUndefined();
      expect(customerNextStepsForPreset(id)).toEqual([]);
    }
    // Bilyard va PlayStation bir-biridan ham alohida: birining bron obyekti
    // ikkinchisida o'z nomi bilan ko'rinmaydi.
    const terms = clubs.map((id) => serviceTermsForPreset(id).one);
    expect(new Set(terms).size).toBe(terms.length);
  });

  test("keyingi qadam atamalari har bir tilda tarjima qilingan", () => {
    const missing = [];
    for (const id of PRESET_IDS) {
      for (const step of customerNextStepsForPreset(id)) {
        for (const [name, table] of [["en", en], ["ru", ru], ["kaa", kaa]]) {
          if (!Object.prototype.hasOwnProperty.call(table, step.label))
            missing.push(`${id}/${name}: ${step.label}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  test("o‘quv markazi belgisi faqat guruh sahifasi bor sohani oladi", () => {
    expect(isEducationPreset("oquv")).toBe(true);
    // Guruh, dars kuni va oylik panellari boshqa yo'nalishlarga aralashmasin.
    for (const id of PRESET_IDS) {
      if (id === "oquv") continue;
      expect(isEducationPreset(id)).toBe(false);
    }
    expect(isEducationPreset(null)).toBe(false);
    expect(isEducationPreset(undefined)).toBe(false);
    expect(isEducationPreset("not-a-preset")).toBe(false);
  });

  test("o‘quv markazida oylik to‘lov ikki joyda ko'rinmaydi", () => {
    const menu = menuForPreset("oquv");
    const targets = menu.map((item) => item.to);
    for (const key of ["kurslar", "guruhlar", "oqituvchilar", "tolovlar"]) {
      expect(targets).not.toContain(`/dashboard/crm/${key}`);
      expect(isModuleEnabled("oquv", key)).toBe(false);
    }
    expect(targets).toContain("/dashboard/payments");
    expect(crmConfigForPreset("oquv").modules.find((m) => m.key === "tolovlar")?.link).toBe(
      "/dashboard/payments",
    );
    expect(new Set(menu.map((item) => item.label)).size).toBe(menu.length);
  });

  test("tibbiy soha belgisi faqat klinika va stomatologiyani oladi", () => {
    expect(isMedicalPreset("klinika")).toBe(true);
    expect(isMedicalPreset("stomatologiya")).toBe(true);
    // Shifokor ko'rsatkichi va bemor maxfiyligi boshqa sohaga aralashmasin.
    for (const id of PRESET_IDS) {
      if (id === "klinika" || id === "stomatologiya") continue;
      expect(isMedicalPreset(id)).toBe(false);
    }
    expect(isMedicalPreset(null)).toBe(false);
    expect(isMedicalPreset(undefined)).toBe(false);
    expect(isMedicalPreset("not-a-preset")).toBe(false);
  });

  test("har ikki tibbiy soha kartasida tug'ilgan kun maydoni bor", () => {
    for (const id of ["klinika", "stomatologiya"]) {
      const cardKey = medicalCardModuleKey(id);
      expect(cardKey).toBeTruthy();
      const fields = crmConfigForPreset(id).modules.find((m) => m.key === cardKey)?.fields ?? [];
      expect(fields.map((f) => f.key)).toContain("tugilgan_kun");
    }
  });

  test("dashboard va bemor profilining yangi atamalari har bir tilda tarjima qilingan", () => {
    const keys = [
      "Sof foyda",
      "Shifokorlar faoliyati",
      "Shu oy: qabul, muolaja va yopilgan tushum.",
      "{v0} ta muolaja",
      "{v0} ta rejadagi",
      "{v0} ta qabul",
      "{v0} ta bemor",
      "Qabullar (",
      "Jadvalda ochish",
      "Qabul tarixi bo‘sh.",
      "Xarajat",
      "Xarajat ulushi",
      "Tushum va xarajat dinamikasi",
      "Bu oy",
      "Bemorlar",
      "Tug‘ilgan kun",
      "Kirish hisobi",
      "Bog‘lanmagan",
      "Bog‘lashni bekor qilish",
      "Bog‘lanish saqlandi",
      "Hozir bog‘langan",
      "A’zo",
      "Bu xodim tizim hisobiga bog‘lanmagan.",
      "Bog‘langan hisob jamoda qolmagan — avval uni Jamoadan qo‘shing.",
      "Xodim tizimga shu hisob bilan kiradi. Qaysi bo‘limlar ochilishi Jamoadagi rolasiga qaraladi.",
      "Barcha yozuvlar",
      "Reja bo‘yicha",
      "Bajarilgan bosqichlar",
      "Rejaning bajarilishi",
      "Davolash bosqichlari",
      "Barcha bosqichlar yakunlangan.",
      "Qolgan bosqichlar: {v0}",
      "Oldindan to‘lov",
      "Bosqich qo‘shish",
      "Hozircha davolash rejasi bo‘sh. Odontogrammadagi tavsiyani shu yerdan bosqichga aylantiring.",
      "Muolaja",
      "Rejaga olish",
      "Bosqich davolash rejasiga qo‘shildi",
      "O‘zgarishlar tarixi",
      "Tish holati bo‘yicha oxirgi {v0} yozuv",
      "Tarixda hozircha o‘zgarish yo‘q.",
      "Birinchi qayd",
      "Sana ko‘rsatilmagan",
      "Rentgen va hujjatlar",
      "Hujjatlar",
      "Hujjatlar (",
      "Hujjat",
      "Fayl biriktirilgan",
      "Oxirgi hujjat",
      "Hozircha yo‘q",
      "Hujjat qo‘shish",
      "Fayl biriktirilmagan",
      "Hujjatlar bo‘sh. Yangi rentgen yoki hujjatni shu bemorga bog‘lab saqlang.",
      "O‘quv markazi",
      "O‘quvchilar",
      "Guruhda yurgan: {v0}",
      "Yangi o‘quvchilar",
      "Shu oyda ro‘yxatdan o‘tgan",
      "Faol guruhlar",
      "{v0} ta guruh to‘planyapti",
      "Bugungi darslar",
      "Guruh jadvalidagi dars kunlari bo‘yicha",
      "{v0} oylik hisobi — guruhlar, davomat va to‘lovlar bazadan.",
      "Oylik tushum",
      "Hisoblangan: {v0}",
      "Oylik xarajat",
      "Ish haqi, joy, kommunal va reklama",
      "Sof foyda (oy)",
      "Tushumdan xarajat ayirilgan",
      "O‘quvchilar qarzdorligi",
      "{v0} ta to‘lanmagan oylik",
      "Davomat belgilari: ",
      "keldi",
      "kechikdi",
      "kelmadi",
      "sababli",
      "Bugun dars kunlari rejalashtirilmagan — guruhda dars kunlarini belgilang.",
      "O‘qituvisiz",
      "{v0} ta o‘quvchi",
      "A’zolar",
      "O‘qish",
      "Guruhlari",
      "Shu oy to‘langan",
      "Shu oy qoldig‘i",
      "Guruhlar va kurslar",
      "Barcha guruhlar",
      "O‘quvchi hali birortada guruhga qo‘shilmagan — Guruhlar bo‘limidan a’zo qiling.",
      "Kurs tanlanmagan",
      "Dars kunlari belgilanmagan",
      "Guruhga qo‘shilgan",
      "Yig‘ilgan: {v0} • Qoldiq: {v1}",
      "To‘lov yozuvlari yo‘q. Guruh oyliklarini To‘lovlar bo‘limidan yozing.",
      "Oy ko‘rsatilmagan",
      "Guruh ko‘rsatilmagan",
      "Davomat tarixi",
      "Belgilangan: {v0}",
      "Davomatni ochish",
      "Hozircha davomat belgilari yo‘q.",
      "Izoh yo‘q",
      "Kechikdi",
      "Ota-ona yoki mas’ul shaxs",
      "Ro‘yxatdan o‘tgan sana",
      "{v1} uchun to‘lov yozildi — qoldiq {v0}",
      "O‘quvchi topilmadi.",
      "To‘lov yozilmadi",
      "Narx saqlandi",
      "To‘lov summasi",
      "Qoldiq",
      "To‘lov usuli",
      "Yozish",
      "Shaxsiy oylik narx",
      "Guruh narxiga qaytarish",
      "Chiqarish",
      "Kategoriya",
      "Yangi kategoriya yoki tanlang",
      "Barcha kategoriyalar",
      "Kategoriyasiz",
      "Kategoriya bo‘yicha filtr",
    ];
    const missing = [];
    for (const key of keys) {
      for (const [name, table] of [["en", en], ["ru", ru], ["kaa", kaa]]) {
        if (!Object.prototype.hasOwnProperty.call(table, key)) missing.push(`${name}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
