/**
 * Dastur tarqatishi — PlayStation va Bilyard klublarining «Dasturni yuklab olish» va
 * «Mobil dastur» bo'limlari.
 *
 * Vaqt hisoblagichi tashqi dasturda qoladi (brief §16): KetaOne sessiyani sanamaydi va
 * o'rnatuvchi faylni o'zida saqlamaydi — Neon'da fayllar `storage_objects` bytea ichida,
 * chegarasi 15 MB. Shuning uchun bu yerda faqat sayt egasi yozgan HTTPS havolasi, versiya
 * va o'rnatish yo'riqnomasi turadi. Bo'sh havola — «hali tayyor emas» holati; sahifa
 * mavjud bo'lmagan dastur uchun tugma chizmaydi.
 */

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/lib/auth-middleware";
import { requirePermission } from "./guards.server";
import type { DbClient } from "./pg-rest.server";
import { requireBusinessId } from "./tenant.server";

export const RELEASE_PLATFORMS = ["windows", "android"] as const;
export type ReleasePlatform = (typeof RELEASE_PLATFORMS)[number];

export interface ProgramRelease {
  platform: ReleasePlatform;
  url: string;
  version: string;
  instructions: string;
  updated_at: string | null;
}

/** Bo'sh qatorga ruxsat: platforma hali chiqmagan — havola yo'q, tugma ham yo'q. */
const urlField = z
  .string()
  .trim()
  .max(500)
  .refine((value) => value === "" || value.startsWith("https://"), {
    message: "Havola https:// bilan boshlansin.",
  });

/**
 * Klub dasturi ikki platformada tarqatiladi: Android (APK) va Windows. iOS/macOS ataylab
 * ro'yxatda yo'q — u fayllar hech qachon bo'lmagan va «iOS» tugmasi ostida boshqa
 * platformaning faylini berish o'rnatib bo'lmaydigan faylni yuklash degani.
 *
 * Standart havolalarni koda bog'lamaymiz: bitta uchinchi tomon faylini hamma tenant'ning
 * sahifasiga chiqarish sayt egasining ixtiyorida bo'lmagan manbani mahsulotga joylash
 * degani — u almashtirilsa yoki o'chirilsa hamma klub bir xil buzilgan tugmani ko'radi.
 * Havolalar muhit o'zgaruvchilarida: `KLUB_PROGRAM_URL` — Android, `KLUB_PROGRAM_WINDOWS_URL`
 * — Windows. Bo'sh bo'lsa standart yo'q va sahifa «dastur mavjud emas» holatida qoladi;
 * tenant o'z havolasini o'zi yozsa, u har doim ustun keladi.
 */
export function platformDefaultUrls(
  androidUrl: string | undefined,
  windowsUrl: string | undefined,
): Partial<Record<ReleasePlatform, string>> {
  const defaults: Partial<Record<ReleasePlatform, string>> = {};
  const android = (androidUrl ?? "").trim();
  const windows = (windowsUrl ?? "").trim();
  if (android) defaults.android = android;
  if (windows) defaults.windows = windows;
  return defaults;
}

/**
 * Sahifaga ko'rinadigan qator: tenant o'zi yozgan bo'lsa (bo'sh havola ham — ya'ni
 * «bu platforma yo'q») shu qoladi, yozilmagan bo'lsa platforma standarti qo'llaniladi.
 */
export function releaseRow(
  platform: ReleasePlatform,
  row?: { url: string | null; version: string | null; instructions: string | null; updated_at: string | null },
  defaultUrl = "",
): ProgramRelease {
  return {
    platform,
    url: row?.url ?? defaultUrl,
    version: row?.version ?? "",
    instructions: row?.instructions ?? "",
    updated_at: row?.updated_at ?? null,
  };
}

async function readReleases(supabase: DbClient, businessId: string): Promise<ProgramRelease[]> {
  const { data, error } = await supabase
    .from("program_releases")
    .select("*")
    .eq("business_id", businessId);
  if (error) throw new Error(error.message);
  const byPlatform = new Map(
    (data ?? []).map((row) => [row.platform as ReleasePlatform, row]),
  );
  const defaults = platformDefaultUrls(
    process.env["KLUB_PROGRAM_URL"],
    process.env["KLUB_PROGRAM_WINDOWS_URL"],
  );
  return RELEASE_PLATFORMS.map((platform) =>
    releaseRow(platform, byPlatform.get(platform), defaults[platform] ?? ""),
  );
}

export const getProgramReleases = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const businessId = await requireBusinessId(context.supabase);
    const { data: isAdmin } = await context.supabase.rpc("is_business_admin", {
      _business_id: businessId,
    });
    return { releases: await readReleases(context.supabase, businessId), isAdmin: isAdmin === true };
  });

/** Yozish — faqat egasi/admin (settings.manage); RLS ham shu rolni talab qiladi. */
export const saveProgramRelease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        platform: z.enum(RELEASE_PLATFORMS),
        url: urlField,
        version: z.string().trim().max(40),
        instructions: z.string().trim().max(4000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const businessId = await requirePermission(
      context.supabase,
      "settings.manage",
      "Faqat egasi yoki admin dastur havolasini o'zgartira oladi.",
    );
    const { error } = await context.supabase
      .from("program_releases")
      .upsert(
        {
          business_id: businessId,
          platform: data.platform,
          url: data.url,
          version: data.version,
          instructions: data.instructions,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "business_id,platform" },
      );
    if (error) throw new Error(error.message);
    return { releases: await readReleases(context.supabase, businessId) };
  });
