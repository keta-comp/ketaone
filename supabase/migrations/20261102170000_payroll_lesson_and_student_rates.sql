-- 2026-11-02: o'quv markazi uchun o'qituvchi haqining ikki yangi bazasi.
--
-- Mavjud ustun, yozuv yoki RLS siyosati o'zgarmaydi — faqat yangi ustunlar
-- qo'shiladi va ularning defaultsi 0, ya'ni hozirgi hisob-ketobgacha bo'lgan
-- qoidalar (maosh + oylik foizi) avvalgidek qoladi.
--
--  1) payroll_rules.hourly_rate     — bir DARS SOATI uchun haq. Soatlar
--     guruhning o'tilgan darslari (davomat belgilangan kunlar, belgilanmagan
--     bo'lsa jadvaldagi kunlar) va kurs davomiyligidan (services
--     .duration_minutes) hisoblanadi.
--  2) payroll_rules.per_student_rate — bir FAOL O'QUVCHI uchun oyiga haq.
--  3) payroll_statements.lesson_amount / students_amount — hisob-kitobda bu
--     ikki yig'indi alohida ko'rinsin, «komissiya» ichiga aralashmasin.
--
-- SQL oldin, kod keyin chiqishi kerak: yangi ustunlarga yozadigan kod bu to'plam
-- bajarilguncha xato beradi. Takrorlash xavfsiz (IF NOT EXISTS).

-- ===== 1–2. Qoidalar =====
ALTER TABLE public.payroll_rules
  ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (hourly_rate >= 0);
ALTER TABLE public.payroll_rules
  ADD COLUMN IF NOT EXISTS per_student_rate NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (per_student_rate >= 0);

-- ===== 3. Hisob-kitob yig'indilari =====
ALTER TABLE public.payroll_statements
  ADD COLUMN IF NOT EXISTS lesson_amount NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (lesson_amount >= 0);
ALTER TABLE public.payroll_statements
  ADD COLUMN IF NOT EXISTS students_amount NUMERIC(14,2) NOT NULL DEFAULT 0
    CHECK (students_amount >= 0);

-- ===== TEKSHIRISH (o'qish only) =====
-- To'rti ham ro'yxatda ko'rinishi kerak.
SELECT table_name, column_name, data_type, column_default
  FROM information_schema.columns
 WHERE table_schema = 'public'
   AND ((table_name = 'payroll_rules' AND column_name IN ('hourly_rate', 'per_student_rate'))
     OR (table_name = 'payroll_statements' AND column_name IN ('lesson_amount', 'students_amount')))
 ORDER BY table_name, column_name;
