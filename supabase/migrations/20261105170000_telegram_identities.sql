-- Telegram akkaunt bilan kirish: tashqi identifikator → bizning hisobimiz.
--
-- Telegram «Login Widget» tugmasi authData qaytaradi; uni o'z yolumizda tekshiramiz
-- (hash = HMAC-SHA256, kalit = SHA256(bot token)) va hisobni MAVJUD parol oqimi
-- orqali ochamiz: /sign-up/email — mashina paroli bilan. Shu jadval o'sha parolni
-- qayta kirish uchun saqlaydi, ammo ochiq holatda emas: `auth_secret` —
-- TELEGRAM_BOT_TOKEN'dan HKDF bilan chiqarilgan kalitda AES-256-GCM shifri.
--
-- Email Telegram javobida KELMAYDI, shuning uchun hisob ochilganda egasi bir marta
-- email kiritadi (telegram-login.server.ts → /api/auth/telegram/signup). Email
-- bazada bo'lsa ikkinchi hisob ochilmaydi — eski oqim parol bilan davom etadi.
--
-- Bu jadval tenant ma'lumoti EMAS, autifikatsiya metama'lumoti — shuning uchun
-- app_user'ga birorta huquq va birorta siyosat berilmaydi: kabinet so'rovlari bu
-- jadvalga kira olmaydi, faqat server (owner/app_service) ishlaydi.
--
-- Eski foydalanuvchilarga ta'siri nol: ular parol bilan kira beradi.

CREATE TABLE IF NOT EXISTS public.telegram_identities (
  telegram_id text NOT NULL PRIMARY KEY CHECK (telegram_id ~ '^[0-9]{1,20}$'),
  user_id uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE,
  email text NOT NULL,
  auth_secret text NOT NULL,
  telegram_username text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS telegram_identities_user_idx ON public.telegram_identities(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS telegram_identities_email_idx ON public.telegram_identities(lower(email));

ALTER TABLE public.telegram_identities ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.telegram_identities FROM PUBLIC;
GRANT ALL ON public.telegram_identities TO app_service;

COMMENT ON TABLE public.telegram_identities IS
  'Telegram akkaunt → neon_auth hisob xaritasi; app_user uchun o''qilmaydi (RLS, siyosat yo''q).';
COMMENT ON COLUMN public.telegram_identities.auth_secret IS
  'Telegram hisob uchun generatsiya qilingan mashina paroli; TELEGRAM_BOT_TOKEN''dan HKDF kalitida AES-256-GCM shifri (base64).';
