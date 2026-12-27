// @ts-nocheck
/**
 * AI yordamchi qrollarining darvozalarini statik tekshirish.
 *
 * Sabab: qoidalarning sof qismi `assistant-tools.test.ts`da testlanadi, lekin
 * «kassir qarz ro'yxatini ko'ra oladimi» degan savol kod tuzilishiga bog'liq —
 * qural modelga kiritilmaganda u so'ray olmaydi. Shu fayl shu qatlamni berkaydi.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const LIB = import.meta.dir;
const TOOLS = join(LIB, "assistant-tools.server.ts");
const FNS = join(LIB, "workspace.functions.ts");
const AGENT = join(LIB, "assistant-agent.server.ts");

function source(path: string): string {
  return readFileSync(path, "utf8");
}

function sliceBetween(text: string, from: string, to: string): string {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start + from.length);
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
}

describe("pul bo'limi rol bilan yopiladi", () => {
  const tools = source(TOOLS);

  test("uch moliyaviy qural ham `money` sharti ostida", () => {
    const moneyBlock = sliceBetween(tools, "...(money\n        ? {", "...(stock");
    expect(moneyBlock).toContain("today_numbers: tool(");
    expect(moneyBlock).toContain("period_report: tool(");
    expect(moneyBlock).toContain("debtors: tool(");
  });

  test("`money` faqat finance.view bilan ochiladi", () => {
    expect(tools).toContain('if (can(scope.role, "finance.view")) caps.push("money")');
    // Kassirda finance.view yo'q — demak pul qrollari umuman taklif qilinmaydi.
    const roles = source(join(LIB, "roles.ts"));
    const cashier = sliceBetween(roles, "cashier: [", "]");
    expect(cashier).not.toContain("finance.view");
  });

  test("ombor, qabul va mijoz qrollari ham o'z darvozasidan o'tadi", () => {
    expect(tools).toContain(
      'if (can(scope.role, "catalog.manage") && catalogOpen) caps.push("stock")',
    );
    expect(tools).toContain('if (can(scope.role, "appointments.manage")');
    expect(sliceBetween(tools, "...(stock\n        ? {", "...(bookings")).toContain(
      "stock_balance: tool(",
    );
    expect(sliceBetween(tools, "...(bookings\n        ? {", "...(customers")).toContain(
      "appointments_on_day: tool(",
    );
    const customerTools = sliceBetween(tools, "...(customers\n        ? {", "    },\n  };");
    expect(customerTools.trim()).toContain("find_customer: tool(");
    // Son qurali ham shu darvozada: mijoz bo'limi yopiq ish joyida «qancha
    // bemor bor» javobi son ko'rsatmasligi kerak.
    expect(customerTools.trim()).toContain("customer_count: tool(");
  });

  test("preset bo'limi yopiq bo'lsa qural ochilmaydi (klublar kabi)", () => {
    expect(tools).toContain('scope.hidden.has("/dashboard/customers")');
    expect(tools).toContain('scope.hidden.has("/dashboard/appointments")');
    expect(tools).toContain('scope.hidden.has("/dashboard/services")');
    expect(tools).toContain("/dashboard/products");
  });
});

describe("so'rovlar tenant chegarasida", () => {
  const tools = source(TOOLS);

  test("RLS'dan tashqari klient ishlatilmaydi", () => {
    expect(tools).not.toContain("supabaseAdmin");
    expect(tools).not.toContain("platform.server");
    expect(tools).not.toContain("serviceClient");
  });

  test("har bir jadval so'rovi biznes bo'yicha filtrlanadi", () => {
    const queries = tools.split("supabase\n").slice(1);
    expect(queries.length).toBeGreaterThanOrEqual(4);
    for (const query of queries) expect(query).toContain('eq("business_id", businessId)');
  });

  test("bugungi pul qurali ham biznes bo'yicha sanaladi", () => {
    // Kontekstdagi «joriy biznes» Telegram so'rovchisining biznesi bilan
    // xilma-xil bo'lishi mumkin — sanalsa, boshqa tenant soni ko'rsatiladi.
    expect(tools).toContain("buildKpis(supabase, businessId)");
  });

  test("qarz ta'rifi AI Operator bilan bir xil: pending + due_date", () => {
    const debtors = sliceBetween(tools, "debtors: tool(", "const groups = groupDebts(");
    expect(debtors).toContain('.eq("status", "pending")');
    expect(debtors).toContain('.not("customer_id", "is", null)');
    const operator = source(join(LIB, "ai-operator.server.ts"));
    expect(operator).toContain('.eq("status", "pending")');
  });

  test("mijozlar soni ham biznes chegarasida sanaladi", () => {
    const count = sliceBetween(tools, "customer_count: tool(", "find_customer: tool(");
    expect(count).toContain('{ count: "exact", head: true }');
    expect(count).toContain('.eq("business_id", businessId)');
    expect(count).toContain('.is("erased_at", null)');
    // Son qatordan emas, `count`dan olinadi — qatorlar tarmoqqa chiqmaydi.
    expect(count).toContain("all.count ?? 0");
    expect(count).toContain("songgi_30_kun");
  });

  test("xizmatlar qurali faqat faol xizmatlarni, biznes bo'yicha sanaydi", () => {
    const svc = sliceBetween(tools, "service_catalog: tool(", "        : {}),\n      ...(bookings");
    expect(svc).toContain('.eq("business_id", businessId)');
    expect(svc).toContain('.eq("is_active", true)');
    expect(svc).toContain("SERVICE_PREVIEW_LIMIT");
    // Pulga ruxsat bo'lmasa narx maydoni umuman qaytmaydi.
    expect(svc).toContain("...(money ? { narxi: Math.round(s.price ?? 0) } : {})");
  });

  test("o'chirilgan mijoz qidiruvga qaytmaydi", () => {
    const find = sliceBetween(tools, "find_customer: tool(", "if (error) return { error");
    expect(find).toContain('.is("erased_at", null)');
    expect(find).toContain("sanitizeSearchTerm(query)");
  });

  test("pulga ruxsat bo'lmasa mijoz javobida qarz soni chiqmaydi", () => {
    // «debt: 0» ham son bo'lib ko'rinadi — sanalmagan narsa 0 emas.
    const find = sliceBetween(tools, "find_customer: tool(", "const { data: pending }");
    expect(find).toContain("if (!money) return { count: found.length, customers: found };");
  });
});

describe("server funksiyasi xavfsiz ulanadi", () => {
  const fns = source(FNS);
  const agent = source(AGENT);
  // `askBusinessAssistant` fayldagi oxirgi eksport — davomi oxirigacha o'qiladi.
  const handler = fns.slice(fns.indexOf("export const askBusinessAssistant"));

  test("`.functions.ts` server modulini yuqorida import qilmaydi (klient bundle'i)", () => {
    const head = fns.slice(0, fns.indexOf("export const getDashboardKpis"));
    expect(head).not.toContain("./assistant-tools.server");
    expect(head).not.toContain("./assistant-agent.server");
    expect(handler).toContain('await import("./assistant-agent.server")');
  });

  test("kirish qatlamlari saqlanib qolgan", () => {
    expect(handler).toContain("await requireBusinessId(context.supabase)");
    expect(handler).toContain('source: "web"');
  });

  test("darvozalar kanaldan qat'iyni bitta aylanishda tekshiriladi", () => {
    expect(agent).toContain('assertFeature(input.supabase, "ai_assistant")');
    expect(agent).toContain("hiddenRoutesForTenant(input.supabase)");
    expect(agent).toContain('rpc("business_role"');
    // Aylanish o'z superpozitsiyasiga o'tmaydi — RLS mijoz klientida qoladi.
    expect(agent).not.toContain("supabaseAdmin");
    expect(agent).not.toContain("serviceClient");
  });

  test("qural zanjiri cheklangan va vaqt bilan uziladi", () => {
    // Gemini 3 thought_signature tufayli quraldan keyingi qadam 400 beradi —
    // shuning uchun qural bitta qadamda to'xtaydi, javob alohida so'rovda.
    expect(agent).toContain("stopWhen: stepCountIs(1)");
    expect(agent).toContain("AbortSignal.timeout(");
    const second = sliceBetween(agent, "if (collected.length) {", "console.log(");
    expect(second).toContain("generateText({");
    // Ikkinchi so'rovda qural bo'lmasa — imzo talabi ham bo'lmaydi.
    expect(second).not.toContain("tools,");
    expect(second).toContain("QURAL NATIJOALARI");
    // Birinchi qadamda quralning baza so'rovlari ham shu cheklovda yotadi —
    // katta hisobot 30 soniyada uzilmasligi uchun u yerda kengroq byudjet.
    expect(sliceBetween(agent, "const first = await generateText({", "const collected")).toContain(
      "AbortSignal.timeout(45_000)",
    );
    expect(second).toContain("AbortSignal.timeout(25_000)");
  });

  test("sanok faqat pulga ruxsat bo'lsa sanaladi", () => {
    expect(agent).toContain(
      'capabilities.includes("money") && asksMoney(question) && !asksOtherPeriod(question)',
    );
    const prefill = sliceBetween(agent, "const prefill:", "const prompt = [");
    expect(prefill).toContain('await import("./workspace.server")');
    // Kontekstdagi «joriy ish joyi» Telegram biznesiga teng emas — sonlar
    // boshqa tenantdan chiqmasligi uchun biznes aniq beriladi.
    expect(prefill).toContain("buildKpis(input.supabase, input.businessId)");
    // Ruxsat bo'lmasa promptga birorta pul soni tushmaydi.
    expect(prefill).toContain(": null");
  });

  test("bugungi pul sanokda bo'lsa qural takrorlanmaydi", () => {
    // Qural chaqiruvi ikkinchi model aylanishini qo'shadi — javob 25 soniyaga
    // cho'ziladi, holbuki sanok TAYYOR SANOK qatorida allaqachon bor.
    expect(agent).toContain('delete (tools as Record<string, unknown>)["today_numbers"]');
    expect(agent).toContain("const prefill: TodayPrefill | null");
  });

  test("bitta server funksiyasi boshqa fayllar orqali ham RLS klienti bilan ishlaydi", () => {
    // `assistant-tools.server.ts` `.functions.ts`ga emas, faqat server funksiyasi
    // ichidagi dinamik import orqali kiradi — tekshirish shu importda.
    const offenders = readdirSync(LIB)
      .filter((name) => /\.(tsx?)$/.test(name))
      .filter((name) => !name.endsWith(".test.ts"))
      .filter((name) => name !== "assistant-tools.server.ts" && name !== "workspace.functions.ts")
      .filter((name) => {
        const text = source(join(LIB, name));
        return (
          text.includes('from "./assistant-tools.server"') &&
          (name.endsWith(".functions.ts") || !name.includes(".server."))
        );
      });
    expect(offenders).toEqual([]);
  });
});
