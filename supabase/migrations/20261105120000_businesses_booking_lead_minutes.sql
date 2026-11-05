-- Bron uchun minimal oldindan ogohlantirish (audit: mijoz 24 daqiqa keyinga ham yozilardi).
-- Default 0 = hozirgi xatti-harakat: hech qanday biznesning bron oynasi o'zgarmaydi,
-- qoidani egasi o'z Sozlamalar sahifasidan yoqadi.
ALTER TABLE IF EXISTS public.businesses
  ADD COLUMN IF NOT EXISTS booking_lead_minutes smallint NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.businesses.booking_lead_minutes IS
  'Onlayn qabulda eng yaqin brongacha bo''lgan daqiqa; 0 = cheklash yo''q.';
