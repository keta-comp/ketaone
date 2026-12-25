/**
 * AI kartochkasini tasdiqlab qabul yozish — server funksiyasi.
 *
 * Model taklif tuzadi, bu funksiya uni yozadi. Uchta narsa shu yerda saqlanadi:
 * rol (`appointments.manage` — kassir va ustozda yo'q), kartochkaning tirikligi
 * (15 daqiqadan kech qolsa yozmaymiz) va vaqt o'tmishda qolmasligi. Ma'lumotlar
 * qayta ishonchsiz deb qaraladi: mijoz/xizmat ID'lari bazada `saveAppointmentRow`
 * ichida qayta tekshiriladi, bandlik ham shu yerdan o'tadi.
 */
import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { requirePermission } from "./guards.server";
import { isInPast, isExpired, proposalPayloadSchema, writeInputOf } from "./assistant-booking";
import { saveAppointmentRow } from "./appointments.server";

const DENIED = "Qabullarni faqat qabul xodimi, menejer, admin yoki egasi boshqaradi.";

export const confirmAssistantBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => proposalPayloadSchema.parse(input))
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(context.supabase, "appointments.manage", DENIED);

    // Kartochka chiqqandan keyin uzoq o'tirib qolsa — eski vaqtga yozmaymiz.
    if (isExpired(data)) throw new Error("Kartochka eskirgan — qabulni qayta so'rab ko'ring.");
    if (isInPast(data)) throw new Error("Qabul vaqti o'tib bo'ldi — boshqa vaqt so'rang.");

    const saved = await saveAppointmentRow({
      client: context.supabase,
      businessId,
      userId: context.userId,
      data: writeInputOf(data),
      cardSource: data.source === "voice" ? "AI yordamchi — ovoz" : "AI yordamchi",
    });

    return { ok: true, id: saved.id, startsAt: data.startsAt };
  });
