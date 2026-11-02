-- KetaOne — Neon Console → SQL Editor uchun klinika to'plami (2026-11-02).
-- Manba: supabase/migrations/20261102140000_clinic_roles_and_service_categories.sql
-- Barchasi qo'shimcha (additive): mavjud ustun, rol, siyosat yoki yozuv o'zgarmaydi.
-- Bajarilgan bo'lsa takrorlab hech narsa bo'lmaydi (IF NOT EXISTS).
-- Bu to'plam bajarilmasdan turib kategoriya/shifokor roliga yozadigan kod
-- ishga tushsa xato beradi — avval SQL, keyin kod.
--
-- DIAG'NI TO'XTATMANG: «ALTER TYPE ... ADD VALUE cannot run inside a transaction
-- block» xatosi chiqsa, 1-bo'limdagi ikki qatorni alohida belgilab bajaring.

-- ===== 1. Shifokor va laborant rollari =====
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'doctor';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'lab_assistant';

-- ===== 2. Xizmatlar va narxlar: guruh ustuni =====
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_services_business_category
  ON public.services (business_id, category);

-- ===== 3. Bemor varag'i: tug'ilgan kun =====
ALTER TABLE public.customers ADD COLUMN IF NOT EXISTS birth_date DATE;

-- ===== TEKSHIRISH (o'qish only — hech narsani o'zgartirmaydi) =====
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
