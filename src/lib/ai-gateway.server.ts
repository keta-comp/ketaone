import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

import { runtimeEnv } from "./runtime-env";

export function createLovableAiGatewayProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "lovable",
    baseURL: "https://ai.gateway.lovable.dev/v1",
    headers: { "Lovable-API-Key": apiKey },
  });
}

/** Direct Google Gemini provider (self-hosted mode) via its OpenAI-compatible API. */
export function createGeminiProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "gemini",
    baseURL: "https://generativelanguage.googleapis.com/v1beta/openai",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
}

/** OpenRouter provider (self-hosted mode) — OpenAI-compatible, keeps "vendor/model" ids. */
export function createOpenRouterProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "openrouter",
    baseURL: "https://openrouter.ai/api/v1",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
}

export type AiRuntime = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: (id: string) => any;
  defaultModel: string;
  backend: "openrouter" | "gemini" | "lovable";
};

/**
 * AI runtime for the sales agent.
 * - OPENROUTER_API_KEY set → OpenRouter (self-hosted, independent mode).
 * - GEMINI_API_KEY set     → direct Google Gemini (self-hosted, independent mode).
 * - otherwise              → Lovable AI Gateway (LOVABLE_API_KEY).
 */
export function resolveAiRuntime(): AiRuntime | { error: string } {
  // Fon (waitUntil) vazifalarida `process.env` bo'sh qoladi — kalitlar bitta
  // nuqtadan o'qiladi, aks holda Telegram yordamchisida «kalit yo'q» bo'ladi.
  const env = runtimeEnv();
  const openRouterKey = env["OPENROUTER_API_KEY"];
  if (openRouterKey) {
    const provider = createOpenRouterProvider(openRouterKey);
    return {
      backend: "openrouter",
      // OpenRouter uses "vendor/model" ids; override via OPENROUTER_MODEL.
      defaultModel: env["OPENROUTER_MODEL"] ?? "google/gemini-2.5-flash",
      model: (id: string) => provider(id.includes("/") ? id : `google/${id}`),
    };
  }
  const geminiKey = env["GEMINI_API_KEY"];
  if (geminiKey) {
    const provider = createGeminiProvider(geminiKey);
    return {
      backend: "gemini",
      // Direct Gemini ids have no "vendor/" prefix; map gateway-style ids.
      // `gemini-2.5-flash` yangi kalitlarga 404 qaytaradi — shuning uchun
      // qural chaqiruvini ham bajara oladigan yangi avlod modeli tanlanadi.
      // «lite» qatori esa shundan ham muhim: tekin kalitda 3.5-flash va undan
      // yuqori darajalar doimiy 429/503 qaytaradi (26.12-da o'lchangan), ya'ni
      // ularga bog'langan funksiya birinchi so'rovdayoq ishlamaydi.
      defaultModel: env["GEMINI_MODEL"]?.trim() || "gemini-3.5-flash-lite",
      model: (id: string) => provider(stripVendorPrefix(id)),
    };
  }
  const lovableKey = env["LOVABLE_API_KEY"];
  if (!lovableKey) {
    console.warn(
      "[ai-gateway] none of OPENROUTER_API_KEY, GEMINI_API_KEY, LOVABLE_API_KEY is configured",
    );
    return { error: "AI yordamchi hozircha sozlanmagan — administratorga murojaat qiling." };
  }
  const provider = createLovableAiGatewayProvider(lovableKey);
  return {
    backend: "lovable",
    defaultModel: "google/gemini-3.7-flash",
    model: (id: string) => provider(id),
  };
}

function stripVendorPrefix(id: string): string {
  return id.includes("/") ? id.slice(id.indexOf("/") + 1) : id;
}

/**
 * Yordamchi (savol-javob) modeli — qurallar seriyasidan tez javob berishi kerak.
 *
 * `defaultModel` erkin agentlar uchun: u «o'ylaydi», shuning uchun bir javob
 * 25-45 soniya oladi. Telegram/ovoz bosimi esa bir necha soniyani kutadi,
 * javob esa qisqa va o'qib bo'ladigan darajada oddiy bo'lsa yetarli. Shuning
 * uchun bu yerda yengil model turadi; kalitda bo'lmasa xato `gatewayErrorMessage`
 * orqali foydalanuvchiga chiqadi, muhit o'zgaruvchisi bilan almashtiriladi.
 */
const ASSISTANT_MODEL: Record<AiRuntime["backend"], string | undefined> = {
  gemini: "gemini-3.1-flash-lite",
  openrouter: "google/gemini-2.5-flash-lite",
  // Lovable gateway katalogi bizning qo'limizda — nomni o'zgartirmaymiz.
  lovable: undefined,
};

const ASSISTANT_MODEL_ENV: Record<AiRuntime["backend"], string> = {
  gemini: "GEMINI_ASSISTANT_MODEL",
  openrouter: "OPENROUTER_ASSISTANT_MODEL",
  lovable: "LOVABLE_ASSISTANT_MODEL",
};

export function assistantModelId(runtime: AiRuntime): string {
  const fromEnv = runtimeEnv()[ASSISTANT_MODEL_ENV[runtime.backend]];
  return fromEnv?.trim() || ASSISTANT_MODEL[runtime.backend] || runtime.defaultModel;
}

export function gatewayErrorMessage(error: unknown): string {
  const status =
    (error as { statusCode?: number; status?: number } | null)?.statusCode ??
    (error as { status?: number } | null)?.status;
  if (status === 402) return "AI credits exhausted. Add credits in Lovable to resume the AI agent.";
  if (status === 403) return "AI access is blocked by workspace policy.";
  if (status === 401) return "AI kaliti yo'q yoki noto'g'ri — administratorga murojaat qiling.";
  if (status === 429) return "AI gateway is rate limited. Please retry shortly.";
  return error instanceof Error ? error.message : "Unknown AI gateway error";
}
