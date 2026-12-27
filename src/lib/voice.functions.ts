/**
 * Mikrofondan yozib olish — server funksiyalari.
 *
 * Uchala yo'l ham bir xil aylanishga kiradi: brauzer ovozi (STT serverda),
 * brauzerning o'zi tanib olgan matni va Telegram ovozi — barchasi
 * `runAssistantTurn`ga. Rol va biznes chegarasi shu aylanishda — RLS mijozning
 * o'z qatorlaridagina ishlaydi.
 *
 * `requireBusinessId` shu yerda qoldi: statik test har bir POST funksiya
 * tanasida ruxsat belgisini izlaydi.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { STT_EMPTY, TRANSCRIPT_MAX_CHARS, cleanTranscript } from "./voice-stt";
import { requireBusinessId } from "./tenant.server";

/**
 * Mikrofon yo'llari bormi — faqat ikkita bayroq. Sessiya tekshiruvi ataylab
 * olingan: u har chaqiruvda bazaga bir qo'shimcha so'rov degani, bu funksiya
 * esa har bir ochilishda chaqiriladi. Kalitning o'zi qaytarilmaydi.
 */
export const getVoiceState = createServerFn({ method: "GET" }).handler(async () => {
  const [{ sttConfigured }, { ttsConfigured }] = await Promise.all([
    import("./voice-stt.server"),
    import("./voice-tts.server"),
  ]);
  return { stt: sttConfigured(), tts: ttsConfigured() };
});

/**
 * Bir mikrofon yozuvin olib, savolga javob qaytaradi.
 * Base64 chegarasi faylning haqiqiy hajmini tekshirishdan oldin turadi:
 * serverga 1 MB emas, 1,37 MB payload kirib kelishining oldi olinadi.
 *
 * `transcript` — brauzerning o'zi tanib olgan matn (Web Speech API). U audio
 * yuborilmaydigan tekin yo'l: STT kaliti sozlanmagan holda ham ishlaydi,
 * shuning uchun kirish chegarasi va tozalash shu yerda ham saqlanadi.
 */
export const askVoiceAssistant = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        audio: z.string().min(64).max(1_500_000).optional(),
        transcript: z
          .string()
          .trim()
          .min(2)
          .max(TRANSCRIPT_MAX_CHARS * 2)
          .optional(),
        lang: z.enum(["uz", "kaa", "ru", "en"]).optional(),
      })
      // Bittasi kelishi shart: audio (server STT) yoki matn (brauzer STT).
      .refine((value) => Boolean(value.audio) !== Boolean(value.transcript), {
        message: "AUDIO_YOKI_TRANSCRIPT",
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requireBusinessId(context.supabase);
    let question = "";
    if (data.transcript) {
      question = cleanTranscript(data.transcript);
    } else {
      const { transcribeAudioBase64 } = await import("./voice-stt.server");
      const transcript = await transcribeAudioBase64(data.audio ?? "");
      if (!transcript.ok) throw new Error(transcript.error);
      question = cleanTranscript(transcript.text);
    }
    if (question.trim().length < 2) throw new Error(STT_EMPTY);

    const { runAssistantTurn } = await import("./assistant-agent.server");
    const turn = await runAssistantTurn({
      supabase: context.supabase,
      userId: context.userId,
      businessId,
      question,
      source: "voice",
      // Ovozda ham javob ekranda ko'rinadi — kartochka shu yerga chiqadi.
      allowWrite: "voice",
    });

    // Audio keyin keladi (`speakVoiceAnswer`) — javob matni kutmasin.
    return {
      question: turn.question,
      answer: turn.answer,
      proposal: turn.proposal,
    };
  });

/**
 * Javob matnini ovozga aylantiradi — alohida chaqiruv.
 *
 * Nega savol aylanishiga qo'shilmaydi: TTS 2-4 soniya oladi (o'lchangan) va u
 * faqat javob yozilgandan keyin boshlanadi. Bitta so'rovda kutsak telefon
 * ekranda «jimgina» o'tirgan bo'ladi; javob matni darrov chiqib, audio tayyor
 * bo'lishi bilan eshitilganda — birinchi soniyadayoq natija ko'rinadi.
 */
export const speakVoiceAnswer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        answer: z.string().trim().min(1).max(1200),
        lang: z.enum(["uz", "kaa", "ru", "en"]).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // Biznes tekshiruvi shu yerda: funksiya sessiyasi bor har qanday foydalanuvchi
    // o'z javobini sintez qila oladi, kalit yoki chet tenant ma'lumoti chiqmaydi.
    await requireBusinessId(context.supabase);
    const { synthesizeAnswerAudio } = await import("./voice-tts.server");
    const spoken = await synthesizeAnswerAudio(data.answer, data.lang);
    return { audio: spoken?.base64 ?? null, audioType: spoken?.contentType ?? "" };
  });
