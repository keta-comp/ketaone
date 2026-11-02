-- 2026-11-02: klinika yo'nalishi uchun uchta qo'shimcha (additive) o'zgarish.
--
-- Hech qanday mavjud ustun, rol yoki yozuv o'zgarmaydi: faqat yangi qiymat va
-- yangi ustunlar qo'shiladi, RLS siyosatlari tegilmaydi.
--
--  1) app_role'ga 'doctor' va 'lab_assistant' — shifokor kassir yoki menejer
--     bo'lib yozilmasligi uchun (har shifokor faqat o'z bemorlarini ko'radi).
--  2) services.category — «Xizmatlar va narxlar» guruhlar bo'lib tartiblanadi.
--  3) customers.birth_date — tug'ilgan kun bemor varag'ida turadi, tibbiy
--     kartadagi maydonga bog'liq bo'lib qolmasligi uchun.
--
-- SQL oldin, kod keyin chiqishi kerak: yangi ustun va rolga yozadigan kod bu
-- to'plam bajarilguncha xato beradi. Takrorlash xavfsiz (IF NOT EXISTS).
-- ADD VALUE Postgres tranzaksiyasi ichida xato bersa, 1-bo'limni alohida bajaring.

-- ===== 1. Rollar =====
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'doctor';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'lab_assistant';

-- ===== 2. Xizmatlar guruhi =====
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_services_business_category
  ON public.services (business_id, category);

-- ===== 3. Bemor tug'ilgan kun =====
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS birth_date DATE;

-- ===== TEKSHIRISH (o'qish only) =====
-- Uchti ham ro'yxatda ko'rinishi kerak: doctor, lab_assistant, category, birth_date.
SELECT e.enumlabel
  FROM pg_type t
  JOIN pg_enum e ON e.enumtypid = t.oid
 WHERE t.typname = 'app_role'
 ORDER BY e.enumsortorder;

SELECT table_name, column_name, data_type, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND ((table_name = 'services' AND column_name = 'category')
     OR (table_name = 'customers' AND column_name = 'birth_date'))
 ORDER BY table_name, column_name;
