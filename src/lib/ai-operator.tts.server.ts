/**
 * Ovoz (TTS) adapteri — skript matnini MP3'ga aylantiradi.
 *
 * Nega alohida endpoint: Twilio va Plivo'ning o'z TTS'ida o'zbek tili YO'Q
 * (`ai-operator.providers.ts` — hujjatdan tekshirilgan). Shuning uchun
 * qo'ng'iroq XML'ida `<Play>` bizning /api/public/ai-operator/audio/{id}
 * havolamizni ochadi, audio bu yerda sintezlanadi.
 *
 * Fail-closed: kalit bo'lmasa xato qaytadi va qo'ng'iroq umuman boshlanmaydi —
 * mijoz jimlikka tushmaydi, qatorda esa aniq sabab yozib qolinadi.
 */
import type { OperatorLanguage } from "./ai-operator";
import { voicePlanFor } from "./ai-operator.providers";
import { runtimeEnv } from "./runtime-env";

export type SpeechProvider = "azure" | "elevenlabs" | "gemini";

export type SpeechResolution =
  | { configured: true; provider: SpeechProvider }
  | { configured: false; provider: null; reason: string };

export function resolveSpeech(
  env: Record<string, string | undefined> = runtimeEnv(),
): SpeechResolution {
  const wanted = (env["AI_OPERATOR_TTS"] ?? "").trim().toLowerCase();
  const order: SpeechProvider[] =
    wanted === "elevenlabs"
      ? ["elevenlabs"]
      : wanted === "gemini"
        ? ["gemini"]
        : ["azure", "elevenlabs", "gemini"];

  for (const provider of order) {
    if (
      provider === "azure" &&
      (env["AZURE_SPEECH_KEY"] ?? "").trim() &&
      (env["AZURE_SPEECH_REGION"] ?? "").trim()
    ) {
      return { configured: true, provider: "azure" };
    }
    if (
      provider === "elevenlabs" &&
      (env["ELEVENLABS_API_KEY"] ?? "").trim() &&
      (env["ELEVENLABS_VOICE_ID"] ?? "").trim()
    ) {
      return { configured: true, provider: "elevenlabs" };
    }
    // Gemini kaliti allaqachon matn uchun ishlatiladi — uni ovozda ham
    // ishlatish mumkin, shunda yangi hisob ochish (pullik) talab qilinmaydi.
    if (provider === "gemini" && (env["GEMINI_API_KEY"] ?? "").trim()) {
      return { configured: true, provider: "gemini" };
    }
  }

  return {
    configured: false,
    provider: null,
    reason:
      "Ovoz kaliti sozlanmagan — GEMINI_API_KEY yetarli, yoki AZURE_SPEECH_KEY + AZURE_SPEECH_REGION / ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID kerak",
  };
}

/**
 * Gemini TTS — ovoz modellari kalitda mavjud, chet el hisobsiz ishlaydi.
 * Natija: 24 kHz WAV. O'zbek/qaraqalpoq matnni modelning o'zi tanlaydi.
 */
const GEMINI_TTS_MODEL = "gemini-3.8-flash-lite-tts";
const GEMINI_TTS_VOICE: Record<"uz" | "ru", string> = { uz: "Kore", ru: "Charon" };

/** Azure'da tasdiqlangan o'zbek/rus ovozlari; kaa uchun o'zbek ovozi ishlatiladi. */
const AZURE_VOICES: Record<"uz" | "ru", string> = {
  uz: "uz-UZ-MadinaNeural",
  ru: "ru-RU-IrinaNeural",
};

export interface SynthesizedAudio {
  ok: boolean;
  contentType: string;
  bytes: ArrayBuffer | null;
  /** Qaysi tilda o'qilgani — kaa skripti uz ovozida o'qilsa, shu yerda ko'rinadi. */
  spokenLanguage: "uz" | "ru";
  warning: string;
  error: string;
}

const EMPTY: SynthesizedAudio = {
  ok: false,
  contentType: "",
  bytes: null,
  spokenLanguage: "uz",
  warning: "",
  error: "",
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Matnni audio'ga aylantiradi. `text` — CRM ma'lumotidan yig'ilgan skript,
 * shuning uchun u XML'ga escape bo'lib kiradi (SSML injection bo'lmasin).
 */
export async function synthesizeSpeech(
  text: string,
  language: OperatorLanguage,
  env: Record<string, string | undefined> = runtimeEnv(),
): Promise<SynthesizedAudio> {
  const trimmed = (text ?? "").trim();
  const plan = voicePlanFor(language);
  if (!trimmed) return { ...EMPTY, error: "Skript bo'sh" };
  if (trimmed.length > 1200) return { ...EMPTY, error: "Skript juda uzun (1200 beligidan ko'p)" };

  const resolution = resolveSpeech(env);
  if (!resolution.configured) {
    return {
      ...EMPTY,
      spokenLanguage: plan.spokenLanguage,
      warning: plan.warning,
      error: resolution.reason,
    };
  }

  try {
    if (resolution.provider === "gemini") {
      const audio = await geminiAudio(trimmed, plan.spokenLanguage, env);
      return {
        ok: true,
        contentType: audio.contentType,
        bytes: audio.bytes,
        spokenLanguage: plan.spokenLanguage,
        warning: plan.warning,
        error: "",
      };
    }
    if (resolution.provider === "azure") {
      const bytes = await azureSsml(trimmed, plan.spokenLanguage, env);
      return {
        ok: true,
        contentType: "audio/mpeg",
        bytes,
        spokenLanguage: plan.spokenLanguage,
        warning: plan.warning,
        error: "",
      };
    }
    const bytes = await elevenlabsMp3(trimmed, env);
    return {
      ok: true,
      contentType: "audio/mpeg",
      bytes,
      spokenLanguage: plan.spokenLanguage,
      warning: plan.warning,
      error: "",
    };
  } catch (error) {
    return {
      ...EMPTY,
      spokenLanguage: plan.spokenLanguage,
      warning: plan.warning,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function geminiAudio(
  text: string,
  spokenLanguage: "uz" | "ru",
  env: Record<string, string | undefined>,
): Promise<{ bytes: ArrayBuffer; contentType: string }> {
  const key = (env["GEMINI_API_KEY"] ?? "").trim();
  if (!key) throw new Error("GEMINI_API_KEY yo'q");
  const model = (env["GEMINI_TTS_MODEL"] ?? "").trim() || GEMINI_TTS_MODEL;
  const voice = (env["GEMINI_TTS_VOICE"] ?? "").trim() || GEMINI_TTS_VOICE[spokenLanguage];
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
      signal: AbortSignal.timeout(25_000),
    },
  );
  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    // Kalit javob matniga tushib qolsa ham jurnalga chiqmasligi kerak.
    const detail = raw.replace(/AIza[A-Za-z0-9_-]+/g, "KEY");
    throw new Error(`Gemini TTS ${response.status}: ${detail.slice(0, 180)}`);
  }
  const json = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
    }>;
  };
  const inline = json.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)
    ?.inlineData;
  if (!inline?.data) throw new Error("Gemini TTS audio qaytarmadi");
  const raw = Buffer.from(inline.data, "base64");
  return {
    bytes: raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
    contentType: inline.mimeType || "audio/wav",
  };
}

async function azureSsml(
  text: string,
  spokenLanguage: "uz" | "ru",
  env: Record<string, string | undefined>,
): Promise<ArrayBuffer> {
  const key = (env["AZURE_SPEECH_KEY"] ?? "").trim();
  const region = (env["AZURE_SPEECH_REGION"] ?? "").trim();
  const voice = (env["AZURE_SPEECH_VOICE"] ?? "").trim() || AZURE_VOICES[spokenLanguage];
  const langTag = spokenLanguage === "uz" ? "uz-UZ" : "ru-RU";
  const ssml =
    `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${langTag}">` +
    `<voice name="${escapeXml(voice)}">${escapeXml(text)}</voice></speak>`;

  const response = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: "POST",
    headers: {
      "Ocp-Apim-Subscription-Key": key,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
      "User-Agent": "KetaOne-AIOperator",
    },
    body: ssml,
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Azure TTS ${response.status}: ${detail.slice(0, 200)}`);
  }
  return response.arrayBuffer();
}

async function elevenlabsMp3(
  text: string,
  env: Record<string, string | undefined>,
): Promise<ArrayBuffer> {
  const key = (env["ELEVENLABS_API_KEY"] ?? "").trim();
  const voiceId = (env["ELEVENLABS_VOICE_ID"] ?? "").trim();
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    },
  );
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`ElevenLabs TTS ${response.status}: ${detail.slice(0, 200)}`);
  }
  return response.arrayBuffer();
}
