// Ustoz hisobini ochishning server qatlami.
//
// Uch narsa bu yerda: Neon Auth'da email bandmi, ro'yxatdan o'tish triggeri
// ochgan bo'sh biznesni o'chirish va a'zolik yozuvini yozish. `business_members`
// jadvalida foydalanuvchi roli uchun INSERT siyosati yo'q — egasining o'zi ham
// a'zo qo'sha olmaydi — shuning uchun yozuv platforma xizmati roli bilan
// qilinadi va huquq tekshiruvi chaqiruvchi server funksiyasida qoladi.
import { ownerSql } from "./db";
import { normalizeEmail } from "./external-login.server";
import { serviceClient } from "./pg-rest.server";
import { splitAutoBusinesses } from "./teacher-account";

/** Hisob shu email bilan allaqachon bormi? Parol oqimi Neon Auth jadvalida. */
export async function authUserExists(email: string): Promise<boolean> {
  const rows = await ownerSql()<{ one: number }[]>`
    select 1 as one
    from neon_auth."user"
    where lower(email) = ${normalizeEmail(email)}
    limit 1
  `;
  return rows.length > 0;
}

/**
 * Yangi ochilgan hisobning bo'sh bizneslarini o'chiradi (`businesses` CASCADE
 * bilan o'z sozlamalari va a'zoliklarini ham olib ketadi).
 *
 * Ichida boshqa a'zo qolgan biznesga tegilmaydi — unda o'chirib bo'lmaydigan
 * ish bor, demak bu email bizning ustozimiz emas.
 */
export async function clearAutoFoundedBusinesses(userId: string): Promise<void> {
  const rows = await ownerSql()<{ id: string; member_count: number }[]>`
    select b.id,
           (select count(*)::int from public.business_members m where m.business_id = b.id) as member_count
    from public.businesses b
    where b.owner_id = ${userId}::uuid
  `;
  const owned = rows.map((row) => ({ id: row.id, memberCount: Number(row.member_count) }));
  const { removable, kept } = splitAutoBusinesses(owned);
  if (kept.length > 0) {
    throw new Error("Bu email boshqa biznesga ulangan — ustozga boshqa email bering.");
  }
  await ownerSql().begin(async (tx) => {
    for (const businessId of removable) {
      await tx`
        delete from public.businesses
        where id = ${businessId}::uuid and owner_id = ${userId}::uuid
      `;
    }
  });
}

/** Ustozni egasining biznesiga a'zo qiladi — rol `teacher`, shu biznesda chegaralangan. */
export async function attachTeacherMember(businessId: string, userId: string): Promise<void> {
  const { error } = await serviceClient()
    .from("business_members")
    .insert({ business_id: businessId, user_id: userId, role: "teacher" });
  if (error) throw new Error(error.message);
}
