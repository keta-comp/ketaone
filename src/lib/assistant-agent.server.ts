/**
 * Yordamchining bitta savol aylanishi — matn, ovoz va Telegram uchun ortiq.
 *
 * Nega alohida fayl: ovozli savol matnli savoldan faqat kiritish kanali bilan
 * farq qiladi. Agar bu joyga yig'ilmasa, ikki kanal ikki xil ruxsat bilan
 * ishlay boshlaydi — rol chegarasi bir joyga yozilib, ikkinchi joyda unutiladi.
 *
 * Barcha so'rov qurallari `input.supabase` orqali ishlaydi (app_user roli, RLS
 * faol), shuning uchun Telegram yo'lida ham `userClient(user_id)` keladi.
 */
import { generateText, stepCountIs } from "ai";

import {
  NO_DATA_ANSWER,
  asksMoney,
  asksOtherPeriod,
  buildAssistantRules,
  todayKey,
  type AssistantCapability,
} from "./assistant-tools";
import type { BookingProposal } from "./assistant-booking";
import { assistantModelId, gatewayErrorMessage, resolveAiRuntime } from "./ai-gateway.server";
import { logAiUsage } from "./audit.server";
import { assertFeature } from "./billing.server";
import { hiddenRoutesForTenant } from "./section-guards.server";
import type { DbClient } from "./pg-rest.server";
import type { MemberRole } from "./roles";

export type AssistantSource = "web" | "voice" | "telegram";

/**
 * Birinchi qadamdagi qural chaqiruvlari va ularning javoblari. Ikkinchi
 * so'rovga matn ko'rinishida beriladi — modelga qayta `tools` yuborilmaydi.
 *
 * `steps` tuzilishi modelga va SDK versiyasiga qarab o'zgaradi, shuning uchun
 * bu yerda faqat kerakli maydonlar ko'rinadigan yumshoq shakl ishlatiladi.
 */
function toolResultsOf(result: unknown): Array<{ tool: string; args: unknown; data: unknown }> {
  type Call = { toolCallId: string; toolName: string; input?: unknown };
  type Result = { toolCallId: string; output?: unknown };
  const steps = (result as { steps?: Array<{ toolCalls?: unknown[]; toolResults?: unknown[] }> })
    .steps;
  const rows: Array<{ tool: string; args: unknown; data: unknown }> = [];
  for (const step of steps ?? []) {
    for (const call of (step.toolCalls ?? []) as Call[]) {
      const found = ((step.toolResults ?? []) as Result[]).find(
        (row) => row.toolCallId === call.toolCallId,
      );
      rows.push({ tool: call.toolName, args: call.input ?? null, data: found?.output ?? null });
    }
  }
  return rows;
}

/** Uzun JSON prompt'ni shishirib yubormasligi uchun qisqartiriladi. */
function clipText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

/** Prompt'dagi «TAYYOR SANOK» tuzilishi — javob buzilganda shu sonlar ko'rsatiladi. */
interface TodayPrefill {
  valyuta: string;
  bugun: {
    tushum: number;
    xarajat: number;
    foyda: number;
    yangi_buyurtmalar: number;
    yangi_mijozlar: number;
  };
  kutilayotgan_tolovlar: { soni: number; summa: number };
}

/**
 * Javob butunlay buzilib qolgan holat uchun zaxira gap.
 *
 * Nega: model «o'ylash» ro'yxatini javob deb yuborishi mumkin — foydalanuvchi
 * o'sha texnik matnni ko'rmasligi kerak. Bu gap esa faqat sanalgan sonlardan
 * tuziladi, ya'ni unda uydirma yo'q.
 */
function prefillSummary(prefill: TodayPrefill | null): string {
  if (!prefill) return "";
  const n = (v: number) => v.toLocaleString("en-US").replace(/,/g, " ");
  const b = prefill.bugun;
  return (
    `Bugun: tushum ${n(b.tushum)} ${prefill.valyuta}, xarajat ${n(b.xarajat)}, ` +
    `foyda ${n(b.foyda)}. Yangi buyurtma ${b.yangi_buyurtmalar}, yangi mijoz ${b.yangi_mijozlar}. ` +
    `Kutilayotgan to'lov: ${prefill.kutilayotgan_tolovlar.soni} ta / ${n(prefill.kutilayotgan_tolovlar.summa)}.`
  );
}

/**
 * Model matnini foydalanuvchiga ko'rsatishga yaroqli holatga keltirish.
 *
 * «O'ylash» rejimidagi modelllar ba'zan tekshiruv ro'yxatini (`* Length: 2
 * sentences`) javob bilan aralashtiradi. Bunday qatorlarda son bo'lmaydi,
 * haqiqiy javob bandlari esa sonli — ajgit shu belgi bilan tanlanadi.
 */
function cleanAnswer(text: string): string {
  const unfenced = text
    .trim()
    .replace(/^```[a-z]*\n?/i, "")
    .replace(/```\s*$/, "")
    .trim();
  const kept = unfenced
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && (!/^[-*•]\s/.test(line) || /\d/.test(line)))
    .join("\n")
    .trim();
  return kept;
}

const FEATURE_BY_SOURCE: Record<AssistantSource, string> = {
  web: "assistant",
  voice: "assistant_voice",
  telegram: "assistant_telegram",
};

export interface AssistantTurnResult {
  answer: string;
  question: string;
  capabilities: AssistantCapability[];
  /**
   * Modelning qabulga yozish taklifi — kartochkada ko'rsatiladi, yozuv emas.
   * `propose_appointment` chaqirilmasa `null`.
   */
  proposal: BookingProposal | null;
}

export async function runAssistantTurn(input: {
  supabase: DbClient;
  userId: string;
  businessId: string;
  question: string;
  source: AssistantSource;
  /** Kartochka ko'rsatib bo'ladigan kanal ("web" | "voice") bo'lsa yozuv ochiladi. */
  allowWrite?: "web" | "voice" | undefined;
}): Promise<AssistantTurnResult> {
  const turnStartedAt = Date.now();
  const question = (input.question ?? "").trim();
  await assertFeature(input.supabase, "ai_assistant");

  const runtime = resolveAiRuntime();
  if ("error" in runtime) throw new Error(runtime.error);

  const { buildAssistantTools } = await import("./assistant-tools.server");
  // Ikkala darvaza ham bir-biriga bog'liq emas: ketma-ket o'qish sovuq
  // ulanishda bir necha soniya qo'shadi, bitta aylanishda keladi.
  const [hidden, roleRow] = await Promise.all([
    hiddenRoutesForTenant(input.supabase),
    input.supabase.rpc("business_role", { _business_id: input.businessId }),
  ]);
  const role = (roleRow.data ?? null) as MemberRole | null;
  // Taklif yig'ig'i: quralning o'zi yozmaydi, faqat shu adaddga qo'yadi. Javobni
  // `generateText` qadamlaridan o'qib topishga tayanmaymiz — qadam tuzilishi
  // modelga va SDK versiyasiga bog'liq, yig'ig'i esa aniq.
  const captured: BookingProposal[] = [];
  const { tools, capabilities } = await buildAssistantTools({
    supabase: input.supabase,
    businessId: input.businessId,
    role: (role ?? null) as MemberRole | null,
    hidden,
    allowWrite: input.allowWrite,
    capture: (proposal) => captured.push(proposal),
  });
  const today = todayKey();

  // Eng ko'p so'raladigan savol (bugungi savdo) uchun bir marta oldindan sanaymiz:
  // shunda model quralga sakramaydi va javob bir aylanishda chiqadi. Sanok bir
  // nechta baza so'rovini oladi — pul so'zlanmagan savolda u o'tkaziladi, boshqa
  // davr so'ralsa ham (hafta/oy hisobotida bugungi sonlar faqat chalg'itadi).
  const prefillStartedAt = Date.now();
  const prefill: TodayPrefill | null =
    capabilities.includes("money") && asksMoney(question) && !asksOtherPeriod(question)
    ? await import("./workspace.server")
        .then(({ buildKpis }) => buildKpis(input.supabase, input.businessId))
        .then((k) => ({
          valyuta: k.currency,
          bugun: {
            tushum: Math.round(k.revenueToday),
            xarajat: Math.round(k.expenseToday),
            foyda: Math.round(k.profitToday),
            yangi_buyurtmalar: k.newOrders,
            yangi_mijozlar: k.newCustomers,
          },
          kutilayotgan_tolovlar: {
            soni: k.pendingPaymentsCount,
            summa: Math.round(k.pendingPaymentsAmount),
          },
        }))
        .catch(() => null)
    : null;

  const rules = buildAssistantRules({
    currency: prefill?.valyuta ?? "UZS",
    today,
    capabilities,
  });
  const prefillLine = prefill ? `TAYYOR SANOK (bugun, real): ${JSON.stringify(prefill)}` : "";
  const prompt = [rules, "", prefillLine, "", `SAVOL: ${question}`].filter(Boolean).join("\n");
  // «Bugungi pul» raqamlari TAYYOR SANOK ichida keladi — quralni qayta chaqirish
  // bazaga qo'shimcha so'rov va modelga qo'shimcha aylanish qo'shadi (javob 25
  // soniyaga cho'ziladi), natijasi esa bir xil. Shuning uchun bu qural olinadi.
  if (prefill) delete (tools as Record<string, unknown>)["today_numbers"];

  const modelId = assistantModelId(runtime);

  try {
    const prefillMs = Date.now() - prefillStartedAt;
    const gatesMs = prefillStartedAt - turnStartedAt;
    const modelStartedAt = Date.now();
    const withTools = Object.keys(tools).length > 0;
    // Gemini 3 «o'ylash» rejimida functionCall qismiga thought_signature
    // qo'shadi. OpenAI-moslashuvchan endpoint keyingi so'rovda shu imzoni
    // talab qiladi, AI SDK esa uni saqlab qolmaydi — natijada quraldan
    // keyingi qadam 400 bilan qaytadi va javob umuman chiqmaydi. Shuning
    // uchun qural BIR qadamda to'xtatiladi, javob esa olingan natijalar
    // bilan quralsiz (imzo kerak bo'lmagan) alohida so'rovda yig'iladi.
    const first = await generateText({
      model: runtime.model(modelId),
      prompt,
      ...(withTools ? { tools, stopWhen: stepCountIs(1) } : {}),
      maxOutputTokens: 900,
      // Bu cheklov model kutishini EMAS, qural bajarishini ham oladi: hisobot
      // qurali bir nechta baza so'rovini ketma-ket yuboradi. 30 soniyada sovuq
      // ulanishda haftalik hisobot uzilib qolardi (27.12-da o'lchangan).
      // Ikkinchi qadamda qural yo'q — u yerda 25 soniya yetadi.
      abortSignal: AbortSignal.timeout(45_000),
    });
    const collected = toolResultsOf(first);
    let answer = first.text.trim();
    let second: Awaited<ReturnType<typeof generateText>> | null = null;
    if (collected.length) {
      // Ikkinchi so'rov — bazadagi raqamlar o'qilgandan keyin ularni bir
      // gapga yig'ish; bu qadamda qural yo'q, shuning uchun imzo ham kerak emas.
      second = await generateText({
        model: runtime.model(modelId),
        prompt: [
          rules,
          "",
          prefillLine,
          "",
          `SAVOL: ${question}`,
          "",
          `QURAL NATIJOALARI (bazadan, real): ${clipText(JSON.stringify(collected), 4000)}`,
          "",
          "Javobni faqat shu raqamlardan ber — o'zing hisoblamayla.",
        ]
          .filter(Boolean)
          .join("\n"),
        reasoning: "none",
        maxOutputTokens: 900,
        abortSignal: AbortSignal.timeout(25_000),
      });
      answer = second.text.trim() || answer;
    }
    console.log(
      `[assistant] ${modelId} darvoza ${gatesMs}ms, sanok ${prefillMs}ms, ` +
        `model ${Date.now() - modelStartedAt}ms, qural ${collected.map((row) => row.tool).join("+") || 0}`,
    );
    void logAiUsage({
      businessId: input.businessId,
      userId: input.userId,
      feature: FEATURE_BY_SOURCE[input.source],
      model: modelId,
      inputTokens: (first.usage?.inputTokens ?? 0) + (second?.usage?.inputTokens ?? 0) || null,
      outputTokens: (first.usage?.outputTokens ?? 0) + (second?.usage?.outputTokens ?? 0) || null,
    });
    return {
      answer: cleanAnswer(answer) || prefillSummary(prefill) || NO_DATA_ANSWER,
      question,
      capabilities,
      proposal: captured[0] ?? null,
    };
  } catch (error) {
    // Foydalanuvchiga «Bad Request» yetarli emas — sabab jurnalga to'liq
    // yoziladi (status, model, jismning bosh qismi). Kalit bu yerda yo'q:
    // u sarlavhada, jismda esa faqat model xatosi qaytadi.
    const e = error as { statusCode?: number; responseBody?: string; url?: string; message?: string };
    console.error(
      `[assistant] model chaqiruvi yaroqsiz: status=${e.statusCode ?? "?"} model=${modelId} ` +
        `keyin ${Date.now() - turnStartedAt}ms ` +
        `message=${String(e.message).slice(0, 120)} body=${String(e.responseBody ?? "").slice(0, 400)}`,
    );
    // Model uzilganda aylanish javobsiz qolmasin: TAYYOR SANOK sonlari bazadan
    // kelgan — ularni berish «javob yo'q» xatosidan ko'ra foydali. Bunday holat
    // tekin kalitda uchrab turadi (27.12: bir so'rov 45 sekundada uzildi,
    // takrorlanganda 4,3 sekundda javob berdi).
    if (prefill) {
      return {
        answer: prefillSummary(prefill),
        question,
        capabilities,
        proposal: captured[0] ?? null,
      };
    }
    throw new Error(gatewayErrorMessage(error));
  }
}
