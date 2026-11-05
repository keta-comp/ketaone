import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Landing sahifadagi «Taklif va e'tirozlar» (ommuviy, avtorizatsiyasiz).
 *
 * Yozuv `platform_feedback` jadvaliga ketadi — u tenant ma'lumoti emas va RLS'da
 * uchun birorta siyosat yo'q, shuning uchun faqat service roli yaza oladi.
 * Shu sababli kirish maydonlari bu yerda qattiq tekshiriladi: matn uzunligi,
 * tur ro'yxati, nom uzunligi va hashdan botlar uchun «honeypot» maydon.
 */
const FEEDBACK_KINDS = ["suggestion", "complaint"] as const;

const submitSchema = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  message: z.string().trim().min(5, "Juda qisqa").max(4000),
  authorName: z.string().trim().max(120).optional().or(z.literal("")),
  /** Botga mo'ljallangan maydon: haqiqiy foydalanuvchi uni ko'rmaydi va to'ldirmaydi. */
  company: z.string().max(0).optional(),
});

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const submitPlatformFeedback = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => submitSchema.parse(input))
  .handler(async ({ data }) => {
    if (data.company) return { ok: true as const };

    const { supabaseAdmin } = await import("@/lib/platform.server");
    const message = data.message.trim();
    const authorName = data.authorName?.trim() || null;

    // Bir xil matn bir kun ichida qayta yuborilsa — ikkinchi yozuv ochilmaydi.
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data: duplicate } = await supabaseAdmin
      .from("platform_feedback")
      .select("id")
      .eq("message", message)
      .gte("created_at", since)
      .maybeSingle();
    if (duplicate) return { ok: true as const };

    const { error } = await supabaseAdmin.from("platform_feedback").insert({
      kind: data.kind,
      message,
      author_name: authorName,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
