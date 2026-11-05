-- Landing sahifadagi «Taklif va e'tirozlar» — platforma egasiga keladigan xabarlar.
--
-- Bu jadval tenant ma'lumoti EMAS: biznes kabinetlari bu yozuvlarni ko'rmaydi va
-- yozmaydi. Shuning uchun app_user'ga birorta huquq, birorta siyosat berilmaydi —
-- RLS yoqilgan holda bo'sh qoladi. Yozish va o'qish faqat server tomonida
-- (app_service / BYPASSRLS): public `submitPlatformFeedback` va Super Admin
-- `listPlatformFeedback`.
--
-- `author_name` bo'sh bo'lsa xabar anonim hisoblanadi — foydalanuvchi ismini
-- yozishga majbur emas.

CREATE TABLE IF NOT EXISTS public.platform_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'suggestion' CHECK (kind IN ('suggestion', 'complaint')),
  message text NOT NULL CHECK (char_length(message) BETWEEN 5 AND 4000),
  author_name text CHECK (author_name IS NULL OR char_length(btrim(author_name)) BETWEEN 1 AND 120),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewed', 'resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS platform_feedback_created_idx ON public.platform_feedback(created_at DESC);
CREATE INDEX IF NOT EXISTS platform_feedback_status_idx ON public.platform_feedback(status);

ALTER TABLE public.platform_feedback ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.platform_feedback FROM PUBLIC;
GRANT ALL ON public.platform_feedback TO app_service;

COMMENT ON TABLE public.platform_feedback IS
  'Ommaviy landing’dan kelgan taklif va e’tirozlar; faqat Super Admin o’qiydi (RLS, siyosat yo’q).';
COMMENT ON COLUMN public.platform_feedback.author_name IS
  'Yozuvchi ismi yoki NULL — NULL bo’lsa xabar anonim deb hisoblanadi.';
