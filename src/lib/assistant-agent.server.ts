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
  buildAssistantRules,
  todayKey,
  type AssistantCapability,
} from "./assistant-tools";
import type { BookingProposal } from "./assistant-booking";
import { gatewayErrorMessage, resolveAiRuntime } from "./ai-gateway.server";
import { logAiUsage } from "./audit.server";
import { assertFeature } from "./billing.server";
import { hiddenRoutesForTenant } from "./section-guards.server";
import type { DbClient } from "./pg-rest.server";
import type { MemberRole } from "./roles";

export type AssistantSource = "web" | "voice" | "telegram";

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
  const question = (input.question ?? "").trim();
  await assertFeature(input.supabase, "ai_assistant");

  const runtime = resolveAiRuntime();
  if ("error" in runtime) throw new Error(runtime.error);

  const { buildAssistantTools } = await import("./assistant-tools.server");
  const hidden = await hiddenRoutesForTenant(input.supabase);
  const { data: role } = await input.supabase.rpc("business_role", {
    _business_id: input.businessId,
  });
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
  // shunda model quralga sakramaydi va javob bir aylanishda chiqadi.
  const prefill = capabilities.includes("money")
    ? await import("./workspace.server")
        .then(({ buildKpis }) => buildKpis(input.supabase))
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

  const prompt = [
    buildAssistantRules({
      currency: prefill?.valyuta ?? "UZS",
      today,
      capabilities,
    }),
    "",
    prefill ? `TAYYOR SANOK (bugun, real): ${JSON.stringify(prefill)}` : "",
    "",
    `SAVOL: ${question}`,
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const result = await generateText({
      model: runtime.model(runtime.defaultModel),
      prompt,
      // Savol bir nechta sanokni talab qilsa (bugungi savdo + qarzdorlar) qural
      // zanjiri to'xtaydi: 4 qadam — javob, 2-3 qural va yana bir qadam.
      ...(Object.keys(tools).length ? { tools, stopWhen: stepCountIs(4) } : {}),
      maxOutputTokens: 700,
      abortSignal: AbortSignal.timeout(25_000),
    });
    void logAiUsage({
      businessId: input.businessId,
      userId: input.userId,
      feature: FEATURE_BY_SOURCE[input.source],
      model: runtime.defaultModel,
      inputTokens: result.usage?.inputTokens ?? null,
      outputTokens: result.usage?.outputTokens ?? null,
    });
    const answer = result.text.trim();
    return {
      answer: answer || NO_DATA_ANSWER,
      question,
      capabilities,
      proposal: captured[0] ?? null,
    };
  } catch (error) {
    throw new Error(gatewayErrorMessage(error));
  }
}
