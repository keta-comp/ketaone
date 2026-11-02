-- Ommaviy bronlashda «xodim biriktirilmagan» slot poygasi (audit P1, HIGH).
--
-- `appointments_no_double_booking` faqat `employee_id IS NOT NULL` qatorlarni sanaydi:
-- GiST exclusionda `NULL = NULL` javobsiz, shuning uchun xodimsiz qatorlar bir-birini
-- to'smaydi. Ikki mijoz bir zumda so'rov yuborsa va o'sha vaqtda birorta usta bo'sh
-- bo'lmasa (yoki biznesda umuman usta bo'lmasa) — ikkala bron ham yoziladi va
-- qabulxona bitta vaqtda ikki mijozni kutadi.
--
-- Bu constraint ommaviy bronning «hech kim bo'sh emas» holatini (server funksiyasi
-- qatorni `employee_id: null` bilan yozadi) aynan shu teshikdan yopadi.
--
-- Nega faqat `created_by IS NULL`? Ommaviy bron qatorni yaralovchi foydalanuvchisiz
-- yozadi, dashboard'dan qo'l bilan kiritilgan qator esa `created_by` bilan. Bir vaqtda
-- bir nechta «hali biriktirilmagan» mijozni kutish qabulxona uchun normal ish,
-- shuning uchun administrator yozuvlari bu taqiqqa kirmaydi.
--
-- Exclusion constraint`lari NOT VALID holatida yaratilmaydi — qo'shilayotganda mavjud
-- qatorlar ham tekshiriladi. Tarixda bunday qo'sh bron bo'lsa, pastdagi tekshiruv
-- tushunarli xato beradi: ortiqqa yozuvni bekor qilib (status bekor holatiga
-- o'tkazib), migratsiyani qayta urinib ko'ring.

DO $$
DECLARE
  clashes integer;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointments_unassigned_slot_no_overlap') THEN
    RETURN;
  END IF;

  SELECT count(*) INTO clashes
    FROM public.appointments a
    JOIN public.appointments b
      ON a.business_id = b.business_id
     AND a.id < b.id
     AND tstzrange(a.starts_at, a.ends_at) && tstzrange(b.starts_at, b.ends_at)
   WHERE a.employee_id IS NULL
     AND b.employee_id IS NULL
     AND a.created_by IS NULL
     AND b.created_by IS NULL
     AND a.status IN ('new', 'confirmed', 'arrived')
     AND b.status IN ('new', 'confirmed', 'arrived');

  IF clashes > 0 THEN
    RAISE EXCEPTION 'Bitta biznesda xodimsiz va ustma-ust bo''lgan % ta onlayn bron topildi — avval ortiqqalarini bekor qiling',
      clashes;
  END IF;
END $$;

ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_unassigned_slot_no_overlap
  EXCLUDE USING gist (
    business_id WITH =,
    tstzrange(starts_at, ends_at) WITH &&
  ) WHERE (
    employee_id IS NULL
    AND created_by IS NULL
    AND status IN ('new', 'confirmed', 'arrived')
  );
