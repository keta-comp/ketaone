// Server funksiyalari: ijtimoiy hisobning parolini odamnikiga almashtirish.
//
// Ikkinchi to'siq: funksiyalar faqat sessiya egasining `context.userId`i bilan
// ishlaydi — so'rovda hech qanday identifikator qabul qilinmaydi, shuning
// uchun begona hisob parolini o'zgartirish yo'li yo'q.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "./auth-middleware";

const passwordSchema = z
  .string()
  .min(8, "Parol juda qisqa — kamida 8 belgi kiriting.")
  .max(200, "Parol juda uzun — 200 belgidan oshmasin.");

export const getAccountPasswordStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { accountPasswordStatus } = await import("./account-password.server");
    const state = await accountPasswordStatus(context.userId);
    return { linked: state.linked, humanPassword: state.humanPassword };
  });

export const setAccountPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        password: passwordSchema,
        confirmPassword: z.string().min(1).max(200),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    if (data.password !== data.confirmPassword) throw new Error("Parollar mos kelmadi");
    const { setSocialPassword } = await import("./account-password.server");
    const result = await setSocialPassword({ userId: context.userId, password: data.password });

    if (result.status === "not-social")
      throw new Error(
        "Bu hisob email va parol bilan ochilgan — unda parolingiz allaqachon mavjud.",
      );
    if (result.status === "unreadable")
      throw new Error(
        "Hisobning kirish ma’lumoti o‘qilmadi — keta.comp.dev@gmail.com manziliga yozing.",
      );
    // Parol o'rnatildi, lekin biror identifikator qatori yangilanmagan bo'lsa
    // qayta kirish eski parolni qidirib qolishi mumkin — foydalanuvchiga aytamiz.
    return { ok: true, stale: result.stale };
  });
