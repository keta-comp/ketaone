-- AI Operator — avtomatik eslatmalar (1-bosqich MVP: SMS).
--
-- Uch jadval:
--   ai_operator_campaigns  — biznes yaratgan, TASDIQLANGAN kampaniya (kanal: sms/voice).
--   ai_operator_calls      — har bir murojaatning tarixi, natijasi, qismi va
--                            xarajati; `dedup_key` orqali bir muddatga ikki marta
--                            hech narsa yuborilmaydi (eslatma skaneridagi belgi kabi).
--   ai_operator_consents   — mijozning SMS / ovozli qo'ng'iroqqa roziligi yoki rad etishi.
--
-- Nega alohida jadval va nega `payments`/`appointments` ichida emas: murojaat —
-- mustaqil hodisa (xarajat, tarix, shlyuz ID'si bilan) va bitta mijoz bir kuni
-- turli sabablarga ko'ra bir necha marta eslatma olishi mumkin. Mavjud
-- eslatma skaneriga tegilmaydi — u Telegram'ga yozadi, bu esa mijozning telefoniga.
--
-- PQ-265 (01.11.2026 kuchga kirdi): avtomatik murojaat faqat yozma rozilik bilan,
-- faqat 09:00–18:00 oralig'ida va rad etish imkoni bilan. Shuning uchun:
--   * `window_start`/`window_end` tekshiruvi — soat derazasi 09:00–18:00 ichida;
--   * `consent.granted = false` yoki `opt_out` bo'lsa qator yozilmaydi ham;
--   * kampaniya `approved` holatisiz ishga tushmaydi (status check'lar shuni talab qiladi).
--
-- Nega avval SMS, ovoz emas: qoraqalpoq tilida tijorat TTS'i yo'q, ovozli
-- qo'ng'iroqning daqiqasi $0.14–0.20 va O'zbekistonda kirish raqami (DID)
-- sotilmaydi. SMSda kaa matni to'g'ridan-to'g'ri ishlaydi, bir qism 60 so'm,
-- raqam mahalliy shlyuzdan chiqadi. `channel` ustuni ovozga tayyor turadi.

CREATE TABLE IF NOT EXISTS public.ai_operator_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  -- debt = muddati o'tgan to'lov; appointment = qabul vaqti; recontact = uzoq vaqt
  -- kelmayotgan mijoz bilan qayta aloqa.
  kind TEXT NOT NULL DEFAULT 'debt' CHECK (kind IN ('debt', 'appointment', 'recontact')),
  language TEXT NOT NULL DEFAULT 'uz' CHECK (language IN ('uz', 'kaa', 'ru')),
  -- MVP kanali — sms. 'voice' qatori tayyor, lekin u faqat ovoz adapteriga
  -- kalitlar bog'langandan keyin ishlaydi (`ai_operator.telephony.server.ts`).
  channel TEXT NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms', 'voice')),
  -- draft = hali administrator tasdiqlamagan; approved = ishga tushirishga ruxsat.
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'approved', 'paused', 'finished')),
  -- Qonuniy ish derazasi: 09:00–18:00. Yuqoridagi CHECK buni baza darajasida ushlaydi.
  window_start TEXT NOT NULL DEFAULT '09:00' CHECK (window_start BETWEEN '09:00' AND '18:00'),
  window_end TEXT NOT NULL DEFAULT '18:00' CHECK (window_end BETWEEN '09:00' AND '18:00'),
  CHECK (window_start < window_end),
  -- Qabul eslatmasi uchun: boshlanishidan necha daqiqa oldin qo'ng'iroq qilinsin.
  lead_minutes INTEGER NOT NULL DEFAULT 120 CHECK (lead_minutes BETWEEN 15 AND 2880),
  -- recontact uchun: oxirgi aloqadan necha kun o'tsa qayta aloqa qilinsin.
  days_inactive INTEGER NOT NULL DEFAULT 60 CHECK (days_inactive BETWEEN 7 AND 365),
  -- Bitta mijozga bir kunda eng ko'p bo'lganda nechta murojaat ketishi.
  -- Chegarasi kichik: PQ-265 talabi — mijozni bezovta qilmaslik.
  max_calls_per_day INTEGER NOT NULL DEFAULT 3 CHECK (max_calls_per_day BETWEEN 1 AND 10),
  -- Provider ovoz ID'si; bo'sh qator = provider standarti.
  voice TEXT NOT NULL DEFAULT '' CHECK (char_length(voice) <= 120),
  created_by UUID,
  approved_by UUID,
  approved_at TIMESTAMP WITH TIME ZONE,
  last_run_at TIMESTAMP WITH TIME ZONE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT ai_operator_campaigns_one_name_per_business UNIQUE (business_id, name)
);

CREATE INDEX IF NOT EXISTS ai_operator_campaigns_business_idx
  ON public.ai_operator_campaigns (business_id, status);

ALTER TABLE public.ai_operator_campaigns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_operator_campaigns tenant" ON public.ai_operator_campaigns FOR ALL TO app_user
  USING (
    public.is_business_member(business_id)
    AND public.branch_access_ok(business_id, NULL)
  )
  WITH CHECK (
    public.is_business_member(business_id)
    AND public.branch_access_ok(business_id, NULL)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_operator_campaigns TO app_user;
GRANT ALL ON public.ai_operator_campaigns TO app_service;

-- ---------------------------------------------------------------------------
-- Murojaat tarixi. Har bir urinish — bitta qator: nima uchun yuborilgani,
-- matni, natijasi, qism soni va xarajati bilan.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.ai_operator_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.ai_operator_campaigns(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  -- Murojaatning manba yozuvi (to'lov yoki qabul ID'si) — biznes tekshiruvdan
  -- o'tkazilgan holda yoziladi, shuning uchun FK qo'yilmadi.
  source_id UUID,
  -- Takrorlanishning oldini oladigan kalit: masalan «debt:2026-11-21».
  dedup_key TEXT NOT NULL CHECK (char_length(dedup_key) BETWEEN 1 AND 200),
  channel TEXT NOT NULL DEFAULT 'sms' CHECK (channel IN ('sms', 'voice')),
  phone TEXT NOT NULL CHECK (phone ~ '^\+?[0-9]{9,15}$'),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'placed', 'answered', 'completed', 'failed', 'skipped')),
  result TEXT NOT NULL DEFAULT 'unknown'
    CHECK (result IN ('unknown', 'confirmed', 'paid_promise', 'reschedule',
                      'human_requested', 'not_reachable', 'opt_out', 'wrong_number')),
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 5),
  scheduled_for TIMESTAMP WITH TIME ZONE,
  provider TEXT NOT NULL DEFAULT '' CHECK (char_length(provider) <= 60),
  provider_call_id TEXT CHECK (provider_call_id IS NULL OR char_length(provider_call_id) <= 200),
  -- Shlyuzdagi asl holat (QUEUED / SENT / DELIVERED / UNDELIVERED / FAILED ...):
  -- bizning `status` maydoni xiralashmasin, uchun tashqi so'z saqlanadi.
  provider_status TEXT NOT NULL DEFAULT '' CHECK (char_length(provider_status) <= 60),
  -- Yuborilgan matn — huquqiy iz: mijozga aynan nima ketgani shu yerdan ko'rinadi.
  message TEXT NOT NULL DEFAULT '',
  -- SMS qismlari soni (1 qism = 60 so'm) va shlyuz hisoblagan narx, so'mda.
  parts INTEGER NOT NULL DEFAULT 0 CHECK (parts >= 0),
  cost_uzs NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (cost_uzs >= 0),
  duration_seconds INTEGER NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0),
  -- Provider hisob-kitobi dollar bo'yicha keladi (ovozli qo'ng'iroqlar uchun).
  cost_usd NUMERIC(10, 4) NOT NULL DEFAULT 0 CHECK (cost_usd >= 0),
  transcript TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '' CHECK (char_length(reason) <= 500),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT ai_operator_calls_one_attempt UNIQUE (campaign_id, dedup_key, attempt)
);

CREATE INDEX IF NOT EXISTS ai_operator_calls_business_created_idx
  ON public.ai_operator_calls (business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_operator_calls_campaign_status_idx
  ON public.ai_operator_calls (campaign_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS ai_operator_calls_provider_id_idx
  ON public.ai_operator_calls (provider_call_id)
  WHERE provider_call_id IS NOT NULL AND provider_call_id <> '';

ALTER TABLE public.ai_operator_calls ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_operator_calls tenant" ON public.ai_operator_calls FOR ALL TO app_user
  USING (
    public.is_business_member(business_id)
    AND public.branch_access_ok(business_id, NULL)
  )
  WITH CHECK (
    public.is_business_member(business_id)
    AND public.branch_access_ok(business_id, NULL)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_operator_calls TO app_user;
GRANT ALL ON public.ai_operator_calls TO app_service;

-- ---------------------------------------------------------------------------
-- Rozilik (PQ-265 talabi). Mijoz rad etsa — `granted = false` va `revoked_at`;
-- shu qator bo'lmagan mijozga ham qo'ng'iroq qilinmaydi: rozilik yo'q hisoblanadi.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.ai_operator_consents (
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  channel TEXT NOT NULL DEFAULT 'sms' CHECK (channel IN ('voice', 'sms')),
  granted BOOLEAN NOT NULL DEFAULT false,
  -- manual = biznes qo'ydi, call = mijoz qo'ng'iroqda aytgan, web = sayt roziligi.
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'call', 'web')),
  -- Qaysi matn versiyasiga rozilik berilgani — huquqiy iz uchun.
  text_version TEXT NOT NULL DEFAULT 'v1' CHECK (char_length(text_version) <= 40),
  revoked_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, customer_id, channel)
);

ALTER TABLE public.ai_operator_consents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ai_operator_consents tenant" ON public.ai_operator_consents FOR ALL TO app_user
  USING (
    public.is_business_member(business_id)
    AND public.branch_access_ok(business_id, NULL)
  )
  WITH CHECK (
    public.is_business_member(business_id)
    AND public.branch_access_ok(business_id, NULL)
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_operator_consents TO app_user;
GRANT ALL ON public.ai_operator_consents TO app_service;

COMMENT ON TABLE public.ai_operator_campaigns IS
  'AI Operator kampaniyalari; tasdiqlangan (approved) holatdagina ishga tushadi. Kanal: sms (MVP) yoki voice.';
COMMENT ON COLUMN public.ai_operator_campaigns.window_start IS
  'Murojaat derazasining boshi; PQ-265 bo''yicha 09:00''dan kech va 18:00''dan oldin bo''lishi shart.';
COMMENT ON TABLE public.ai_operator_calls IS
  'Har bir avtomatik murojaatning tarixi: kanal, matn, natija, SMS qismi va xarajat.';
COMMENT ON COLUMN public.ai_operator_calls.dedup_key IS
  'Bir xil sabab bo''yicha takror yuborishni to''xtatadigan kalit (masalan debt:2026-11-21).';
COMMENT ON COLUMN public.ai_operator_calls.message IS
  'Mijozga ketgan asl matn — huquqiy iz uchun saqlanadi.';
COMMENT ON TABLE public.ai_operator_consents IS
  'Mijozning SMS (yoki ovozli qo''ng''iroq) roziligi; rozilik bo''lmasa yoki rad etilsa hech narsa yuborilmaydi.';
