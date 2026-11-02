-- KetaOne — Neon Console → SQL Editor uchun 2026-11-02 to'plami.
-- Manba (har qator aynan shu fayllardan):
--   1) supabase/migrations/20261101110000_dd182a2f-0c27-416e-a9e0-713937eef8aa.sql
--   2) supabase/migrations/20261101120000_storage_objects.sql
--   3) supabase/migrations/20261102100000_appointments_unassigned_slot_guard.sql
--   4) supabase/migrations/20261102170000_payroll_lesson_and_student_rates.sql
--   5) supabase/migrations/20261102210000_teacher_role.sql
-- Barchasi idempotent: CREATE TABLE IF NOT EXISTS / CREATE POLICY oldidan DROP,
-- constraint oldidan tekshiruv. 1–2 qatorlari allaqachon turgan bo'lsa, hech narsa
-- o'zgarmaydi. 3-qator tarixda xodimsiz ustma-ust onlayn bron bo'lsa ataylab xato
-- beradi — o'shanda yozuvni to'xtatib, qaysi qatorlar ekanligini so'rang.
-- 4-qator o'qituvchi haqini dars soati va o'quvchilar soni bo'yicha hisoblashga
-- kerak: u bajarilmaguncha «Qoidalar» saqlanmaydi.
-- 5-qator «O‘qituvchi» roli: u bajarilmaguncha «Jamoada» bu rol chiqmaydi va
-- o‘qituvchini o‘z guruhlariga qisqartirib bo‘lmaydi.

-- ===== 0. TEKSHIRIB KO'RISH (o'qish only — hech narsani o'zgartirmaydi) =====
SELECT tablename
  FROM pg_tables
 WHERE schemaname = 'public'
   AND tablename IN ('program_releases', 'storage_objects', 'telegram_updates')
 ORDER BY tablename;

SELECT conname FROM pg_constraint
 WHERE conrelid = 'public.appointments'::regclass ORDER BY conname;


-- ===== 1. program_releases — klublarning «Dasturni yuklab olish» sahifalari =====
CREATE TABLE IF NOT EXISTS public.program_releases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  platform TEXT NOT NULL
    CHECK (platform IN ('windows', 'macos', 'android', 'ios')),
  url TEXT NOT NULL DEFAULT '' CHECK (url = '' OR url ~ '^https://[^[:space:]]+$'),
  version TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT program_releases_one_row_per_platform UNIQUE (business_id, platform)
);

CREATE INDEX IF NOT EXISTS program_releases_business_idx
  ON public.program_releases (business_id, platform);

ALTER TABLE public.program_releases ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "program_releases member read" ON public.program_releases;
CREATE POLICY "program_releases member read" ON public.program_releases
  FOR SELECT TO app_user
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "program_releases admin write" ON public.program_releases;
CREATE POLICY "program_releases admin write" ON public.program_releases
  FOR ALL TO app_user
  USING (public.is_business_admin(business_id))
  WITH CHECK (public.is_business_admin(business_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.program_releases TO app_user;
GRANT ALL ON public.program_releases TO app_service;


-- ===== 2. storage_objects — fayllar (logo, biriktirmalar) bytea'da =====
CREATE TABLE IF NOT EXISTS public.storage_objects (
  bucket text NOT NULL CHECK (bucket IN ('branding', 'crm_attachments')),
  path text NOT NULL,
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  content_type text NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0,
  data bytea NOT NULL DEFAULT ''::bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket, path)
);

CREATE INDEX IF NOT EXISTS storage_objects_business_idx
  ON public.storage_objects(business_id, created_at DESC);

CREATE TRIGGER storage_objects_updated_at BEFORE UPDATE ON public.storage_objects
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.storage_objects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "storage_objects tenant" ON public.storage_objects;
CREATE POLICY "storage_objects tenant" ON public.storage_objects FOR ALL TO app_user
  USING (public.is_business_member(business_id)) WITH CHECK (public.is_business_member(business_id));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.storage_objects TO app_user;
GRANT ALL ON public.storage_objects TO app_service;


-- ===== 3. Xodimsiz bron sloti bandligi (audit P1, HIGH) =====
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

-- ===== 4. O'qituvchi haqi: dars soati va o'quvchilar soni =====
-- Mavjud ustun, yozuv va RLS o'zgarmaydi — faqat yangi ustunlar, defaultsi 0.
-- Shuning uchun hozirgicha qoidalar (maosh + oylik foizi) avvalgidek hisoblanadi.
--   hourly_rate      — bir dars SOATI uchun haq. Soat = o'tilgan darslar soni ×
--                      kurs davomiyligi (services.duration_minutes). Darslar
--                      avval davomat belgilangan kunlardan olinadi; guruhda
--                      umuman belgi bo'lmasa jadvaldagi kunlar ishlatiladi.
--   per_student_rate — bir FAOL O'QUVCHI uchun oyiga haq.
ALTER TABLE public.payroll_rules
  ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (hourly_rate >= 0);
ALTER TABLE public.payroll_rules
  ADD COLUMN IF NOT EXISTS per_student_rate NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (per_student_rate >= 0);

-- Hisob-kitobda ikkala yig'indi alohida ko'rinadi, «komissiya»ga aralashmaydi.
ALTER TABLE public.payroll_statements
  ADD COLUMN IF NOT EXISTS lesson_amount NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (lesson_amount >= 0);
ALTER TABLE public.payroll_statements
  ADD COLUMN IF NOT EXISTS students_amount NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (students_amount >= 0);

SELECT table_name, column_name, data_type, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND ((table_name = 'payroll_rules' AND column_name IN ('hourly_rate', 'per_student_rate'))
     OR (table_name = 'payroll_statements' AND column_name IN ('lesson_amount', 'students_amount')))
 ORDER BY table_name, column_name;


-- ===== 5. «O‘qituvchi» roli — faqat o‘z guruhlari va o‘quvchilari =====
-- Manba: supabase/migrations/20261102210000_teacher_role.sql
-- Yangi jadval YO‘Q: chegara koddan hisoblanadi (login → employees.user_id →
-- study_groups.teacher_id), RLS esa biznes bo‘yicha oldingidek qat'qilagan.
-- Rol kassir/qabul kabi «xizmatchi» emas: u faqat davomat belgilaydi, o‘z
-- guruhlarining o‘quvchilari, kartasi va hisobotlarini ko‘radi.
-- ADD VALUE Postgres tranzaksiyasi ichida xato bersa, bu buyruqni alohida bajaring.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'teacher';

SELECT e.enumlabel
  FROM pg_type t
  JOIN pg_enum e ON e.enumtypid = t.oid
 WHERE t.typname = 'app_role'
 ORDER BY e.enumsortorder;
