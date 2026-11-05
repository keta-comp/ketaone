-- Google akkaunt bilan kirish: tashqi identifikator → bizning hisobimiz.
--
-- Better Auth'ning ijtimoiy oqimi ishlatilmaydi (sessiya cookie'si auth xizmatining
-- domenida qoladi va bizning serverimiz uni ko'rmaydi). Buning o'rniga Google ID
-- token'ni o'z yolumizda tekshiramiz va hisobni MAVJUD parol oqimi orqali ochamiz:
-- /sign-up/email — mashina paroli bilan. Shu jadval o'sha parolni qayta kirish uchun
-- saqlaydi, ammo hech qachon ochiq holatda: `auth_secret` — GOOGLE_CLIENT_SECRET'dan
-- HKDF bilan chiqarilgan kalitda AES-256-GCM'da shifrlangan matn.
--
-- Bu jadval tenant ma'lumoti EMAS, autifikatsiya metama'lumoti — shuning uchun
-- app_user'ga birorta huquq va birorta siyosat berilmaydi: kabinet so'rovlari bu
-- jadvalga mutlaqo kira olmaydi, faqat server (owner/app_service) ishlaydi.
--
-- Eski foydalanuvchilarga ta'siri nol: ular parol bilan kira beradi, bu jadvalda
-- qatori yo'q. Email bazada bo'lsa Google orqali ikkinchi hisob ochilmaydi —
-- provisioning shu jadval + neon_auth."user" tekshiruvidan o'tadi.

CREATE TABLE IF NOT EXISTS public.google_identities (
  google_sub text NOT NULL PRIMARY KEY CHECK (char_length(google_sub) BETWEEN 1 AND 255),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  email text NOT NULL,
  auth_secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS google_identities_user_idx ON public.google_identities(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS google_identities_email_idx ON public.google_identities(lower(email));

ALTER TABLE public.google_identities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.google_identities FROM PUBLIC;
GRANT ALL ON public.google_identities TO app_service;

COMMENT ON TABLE public.google_identities IS
  'Google akkaunt → neon_auth hisob xaritasi; app_user uchun o''qilmaydi (RLS, siyosat yo''q).';
COMMENT ON COLUMN public.google_identities.auth_secret IS
  'Google hisob uchun generatsiya qilingan mashina paroli; GOOGLE_CLIENT_SECRET''dan HKDF kalitida AES-256-GCM shifri (base64).';
