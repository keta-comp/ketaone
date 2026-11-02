-- 2026-11-02: o‘quv markazi uchun «O‘qituvchi» roli.
--
-- Bitta qo'shimcha: app_role'ga 'teacher' qiymati. Mavjud ustun, rol, yozuv va
-- RLS siyosatlari tegilmaydi.
--
-- Nima uchun rol kerak: o‘qituvchi o‘z guruhlarini yuritadi, lekin butun
-- markazning mijozlari, oyliklari va hisobotlarini ko‘rmasligi kerak. Chegara
-- koddan qo‘yiladi (src/lib/teacher-scope.server.ts), zanjir:
-- login → employees.user_id → study_groups.teacher_id. Shu sababli yangi jadval
-- YO‘Q — mavjud bog‘lamalar yetarli, RLS esa kuchaytirilmaydi (u biznes
-- bo‘yicha qat'qilaganligicha qoladi).
--
-- SQL oldin, kod keyin chiqishi kerak: 'teacher' rolini tanlaydigan kod bu
-- to'plam bajarilguncha «invalid input value for enum app_role» xatosini beradi.
-- Takrorlash xavfsiz (IF NOT EXISTS). ADD VALUE Postgres tranzaksiyasi ichida
-- xato bersa, bu buyruqni alohida bajaring.

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'teacher';

-- ===== TEKSHIRISH (o'qish only) =====
-- Ro'yxatda 'teacher' qatori chiqishi kerak.
SELECT e.enumlabel
  FROM pg_type t
  JOIN pg_enum e ON e.enumtypid = t.oid
 WHERE t.typname = 'app_role'
 ORDER BY e.enumsortorder;
