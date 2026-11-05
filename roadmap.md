
## 2026-09-22
- [x] Lidlar: Kanban/jadval, bosqich almashtirish.
- [x] amoCRM reja 1-qadam: interaktiv lid kartochkasi (bosqich chizig‘i, aloqa, maydonlar, tarix).
- [x] amoCRM reja 2-qadam: lid ichida keyingi qadam vazifalari + Kanbanda «Muddati o‘tgan / Bugungi / Vazifa yo‘q» belgilari.
- [x] CRM qulayligi: sahifa xatosi tuzatildi; muloqotlar, mahsulotlar va tarif/to‘lov menyuga qo‘shildi; haqiqiy hisobda sahifalar, to‘rtta tildagi havolalar va qisqa ekranda menyu tekshirildi.
- [ ] Instagram DM integratsiyasi: kodi tayyor, META kalitlari (page token, app secret, verify token) foydalanuvchidan kutilmoqda
- [ ] SalesPilot onboarding wizard + dinamik CRM engine (user-uploads://SalesPilot_AI_ning_onboarding_va_CRM_tizimini_pasted.md) — soha tanlash, AI CRM konfiguratsiyasi, sohaga mos pipeline/modullar/terminologiya

## 2026-09-22 — CRM engine qurish (tasdiqlandi: ko'p foydalanuvchili, legacy saqlanadi, nom Keta Sales)
- [x] Migratsiya: crm_configs, crm_records + RLS + realtime
- [x] Registratsiyani yoqish + signup UI
- [x] Onboarding wizard (/onboarding) — soha → tavsif → AI config
- [x] Dinamik CRM sahifalari + sidebar + dashboard widgetlar
- [x] AI CRM Builder
- [x] Telegram agent terminologiyasi
- [x] CRM sozlanmagan user gate
- [ ] Publish qilish (yangi CRM tizimi production'da ishlashi uchun)

## 2026-10-30 — Telegram bot = biznes egasining ish joyi
- [x] Bot ichida kirish: email+parol (parol tekshiriladi va xabar o'chiriladi) yoki bir martalik havola
- [x] Botdan barcha hisobotlar + 🗓 bugungi qabullar (✅ Tasdiq / ❌ Bekor / 👤 Mijoz)
- [x] Botdan tez qabul ochish: mijoz qidirish → tanlash yoki shu joyda yangi mijoz, vaqt, xodim/xizmat avtomatik
- [x] 🆕 Yangi qabul bildirishnomasi (sayt va bot orqali ochilgan qabullar uchun)
- [x] Suhbat holati uchun `telegram_bot_state` jadvali (migratsiya + sxema mirror)
- [x] Cron uchun ikkala manzil GET/POST + `Authorization: Bearer` ni qabul qiladi, `vercel.json` da `crons` qo'shildi, `.github/workflows/scheduler.yml` yozildi
- [x] `scripts/telegram-setup.mjs` — setWebhook + setMyCommands; `neon-apply.mjs` ga `--file=` qo'shildi
- [x] **Migratsiyani jonli Neon'ga qo'llash** — `.env.local` da `NEON_DATABASE_URL` bor, sxema jonli bazada
- [x] `TELEGRAM_BOT_TOKEN` + `PUBLIC_APP_URL` va `node scripts/telegram-setup.mjs --apply` — webhook `https://www.nexora-crm.uz/api/public/telegram/webhook` da
- [x] Fayl saqlash — `S3_*` o'rniga Neon `public.storage_objects` (bytea + bo'laklab yuklash); kod va lokal sinov tayyor, production'da deploy bilan ochiladi
- [ ] Hostingga mos cron yoqish (Vercel `crons` yoki GitHub Actions workflow)
- [ ] Tarif cheklovi (`VITE_BILLING_ENFORCED="true"`) — hozir hamma feature ochiq

## 2026-11-03 — Sayt manzili keta.one'ga ko'chdi
- [x] Kod, skript, testlar va docs ichidagi barcha URL manbalari `https://www.keta.one`
- [x] Vercel'da `PUBLIC_APP_URL` yangilandi va production qayta qurildi; apex `keta.one` → `www` ga 308
- [x] Neon Auth `Invalid origin`: brauzer kirishi endi istalgan domenda ishlaydi — so'rov domen ishonchli bo'lmasa auth xizmatining o'z manzili bilan qaytalanadi
- [x] Telegram webhook `https://www.keta.one/api/public/telegram/webhook` ga qayta ro'yxatlandi (`setWebhook` + `setMyCommands`), navbatda yo'qolgan xabar qolmadi
- [ ] GitHub Actions `APP_URL` variabli `https://www.keta.one` bo'lib yangilanishi kerak

## 2026-11-03 — SEO qatlami tozalandi
- [x] `src/lib/seo.ts` — kanonik manzil, `og:image` va meta to'plami bitta joyda; testlar `src/lib/seo.test.ts`
- [x] Har bir ommaviy sahifada `rel=canonical` va to'liq `og:url` (`www.keta.one`), avval umuman yo'q edi
- [x] `public/og.png` (1792×1024) — Telegram/WhatsApp kartochkalari endi rasmsiz chiqmaydi
- [x] Landingga schema.org JSON-LD: Organization + WebSite + SoftwareApplication (sahifada ko'rinadigan ma'lumot bilan mos)
- [x] `twitter:site @Lovable` qoldig'i olib tashlandi, `og:site_name`/`og:locale`/`theme-color` qo'shildi
- [x] Kabinaning 47 sahifasi endi `noindex,nofollow` — avval hammasi bitta sarlavha va tavsif bilan chiqardi
- [x] `/auth` va `/b/$slug` `noindex,follow`; `robots.txt` ga `/dashboard`, `/super-admin`, `/onboarding`, `/api/` taqiqlandi
- [x] `sitemap.xml` dan noto'g'ri `/auth?mode=signup` manzili olib tashlandi (bunda rejim yo'q — sahifa `login` ga tushadi)
- [ ] Eslatma: qidiruv sarlavhasidagi «Kabinaga kirish» xatosi atayin tuzatilmadi — foydalanuvchi tasdiqlamadi

## 2026-11-05 — «Holatim»: bron holati akkauntsiz ko‘rinadi
- [x] `/b/$slug` sahifasiga ikki tab: «Bron qilish» va «Holatim» — bron oqimi kodi o‘zgarishsiz qoldi
- [x] `getPublicBookingStatus` (GET): telefon bo‘yicha bitta biznes ichidagi eng kerakli qabul (xizmat, vaqt, xodim, holat, depozit)
- [x] Holat so‘rovi `booking_requests` spam-byudjetini olmaydi — mijoz holatini istalgancha qayta qarab chiqishi broniga zarar bermaydi; limit xotirada (10/10 daqiqa)
- [x] Faqat shu mijozning qabul ma‘lumoti qaytadi: ism, to‘lov yoki boshqa mijoz ko‘rsatilmaydi
- [x] 6 ta holat yorlig‘i (`Yangi…Kelmadi`) to‘rt tilda, 17 ta yangi matn en/ru/kaa lug‘atlarida
- [x] Bron tayyor bo‘lgandan keyingi ekranda «Holatimni ko‘rish» tugmasi (telefon raqami avtomatik to‘lib kiradi)
- [x] Testlar: `pickRelevantAppointment` 5 holat + server-fn ochiq o‘qish ro‘yxatida; 431 test o‘tdi
- [ ] Jonli sinov: real bron havolasi bo‘yicha «Holatim» tabida tasdiqlangan va bekor qilingan bron tekshiriladi

## 2026-11-05 — Ommaviy qabul sahifasi: mobil screenshot’dan yetti kamchilik
- [x] Ish vaqti endi slotlar hisoblangan oynadan chiqadi (`workWindow`), sozlamadagi erkin matn emas — mijoz 09:00–18:00 deb yozilgan joyda 19:30 slotini ko‘rmaydi
- [x] «Onlayn qabul» kartochkasiga faol usta yo‘qligi ogohlantirishi qo‘shildi (xodim bo‘lmasa bron hech kimga bog‘lanmas edi)
- [x] Telefon havolasi `tel:` +998 ko‘rinishida — `90…` deb yozilgan raqamdan terilmaydigan xato tuzatildi
- [x] Mobil toshish: Xizmat/Xodim/Sana kataklari `min-w-0`, uzun xizmat nomi panelni kengaytirmaydi
- [x] Sahifaga til almashtirgich qo‘shildi (mijoz akkaunt ochmaydi, til tanlash boshqa yo‘li yo‘q edi)
- [x] SSR sarlavhasi: `getPublicBookingMeta` orqali `og:title`da biznes nomi — Instagram kartochkasi endi «Onlayn qabul — KetaOne» bo‘lib takrorlanmaydi
- [x] Eng yaqin bron daqiqasi (`businesses.booking_lead_minutes`, default 0): slotlar ham, saqlash ham tekshiradi; migratsiya qo‘llanilmagan baza uchun funksiya `null` qaytaradi va sozlama maydoni ko‘rsatilmaydi
- [x] Testlar: `minutesToClock`/`windowRangeLabel`/`normalizeWorkingHours` + `booking-lead-time.test.ts`; 438 test o‘tdi
- [ ] Neon SQL: `booking_lead_minutes` ustunini egasi qo‘lda qo‘yadi (default 0 — hech bir biznesning oynasi o‘zgarmaydi)
- [ ] Jonli sinov: real havola bo‘yicha mobil ekran (iPhone/Instagram ichida) qayta tekshiriladi
- [ ] Yangi topilgan (bu to‘plamga kirmaydi): yopiq yoki noto‘g‘ri havolada sahifa «Yuklanmoqda…» da qolib ketadi — `getPublicBookingPage` xatosi mijozga ko‘rsatilmaydi (deploy oldin ham shunday edi, regressiya emas)

## 2026-11-05 — AI yoqildi: GEMINI_API_KEY production’ga qo‘yildi
- [x] Tekshirildi: production muhitida `OPENROUTER_API_KEY`/`GEMINI_API_KEY`/`LOVABLE_API_KEY` yo‘q edi — shu sababli «AI yordamchi» va «AI CRM sozlash» chati har doim «sozlanmagan» deb qaytardi, Instagram DM agenti jim turardi
- [x] Egasi Google AI Studio’dan bepul kalit oldi va Vercel’ga `GEMINI_API_KEY` (Secret, production) qilib qo‘ydi — kod o‘zgarmadi: gateway to‘g‘ridan-to‘g‘ri Gemini’ning OpenAI-mos API’sini chaqiradi, model `gemini-2.5-flash`
- [x] Tarif qulfi to‘siq emas: `VITE_BILLING_ENFORCED` production’da yo‘q ⇒ `hasFeature(…, "ai_assistant")` hamma ish joyida `true`
- [ ] Jonli sinov: «AI yordamchi» savolga ma‘lumotli javob beradi va «AI CRM sozlash» chati ishlashi egasi tomonidan tekshiriladi

## 2026-11-05 — Google akkaunt bilan kirish (kalitsiz holatda yoqilmagan)
- [x] Arxitektura tanlovi: Better Auth'ning o'z ijtimoiy oqimi EMAS — unda sessiya cookie'si auth xizmatining domenida qoladi, bizning server esa faqat o'z (`keta.one`) domenimizdagi cookie'ni ko'radi. Shuning uchun code+PKCE oqimini o'zimiz yurgizamiz, ID token'ni JWKS orqali tekshiramiz, hisobni esa MAVJUD `/sign-up/email` + `/sign-in/email` nuqtalari orqali ochamiz
- [x] Eski parol yo'liga tegilmadi: `auth.server.ts` faqat qo'shimcha eksportlar oldi (`createSessionBySignUp`, `resolveSessionByPassword`, `sessionCookieHeader`) — 21 ishlaydigan ish joyining kirishi o'zgarmadi
- [x] Dublikat hisob mumkin emas: Google email'i `neon_auth."user"`da allaqachon bo'lsa provisioning to'xtaydi (`email_taken` xabari), baza xatosida ham fail-closed; `google_identities` jadvalida `lower(email)` va `user_id` unique indexlari qo'shimcha to'siq
- [x] Mashina paroli `public.google_identities.auth_secret`da AES-256-GCM bilan shifrlangan (kalit — `GOOGLE_LINK_KEY`, faqat muhitda); tokenlar hech qayerda loglanmaydi
- [x] CSRF/open-redirect himoyasi: state+nonce+PKCE shifrlangan qisqa muddatli HttpOnly SameSite=Lax cookie'nda (10 daqiqa), `?next=` faqat sayt ichidagi nisbiy manzil
- [x] Kalitlar bo'lmasa funksiya yo'q: `/api/auth/google/start` → 404 "Google bilan kirish sozlanmagan.", `/auth` sahifasida tugma ko'rinmaydi (`getAuthProviders` false) — shu holatda deploy jonli bazaga tegizmaydi
- [x] Tekshiruv: 458 test o'tdi, `tsc --noEmit` toza, `vite build` muvaffaqiyatli; jonli tekshiruv — `/` 200, `/auth` 307, `/api/health` ok, `callback` kalitsiz `/auth?mode=login` ga qaytadi
- [ ] Egasi Google Cloud Console'da OAuth client yaratadi (Web application, redirect `https://www.keta.one/api/auth/google/callback`)
- [ ] Vercel'ga uchta Secret: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_LINK_KEY`
- [ ] Neon SQL Editor'da `20261105150000_google_identities.sql` qo'llanadi (jadval bo'lmasa Google orqali birinchi kirish "failed" ga chiqadi)
- [ ] Cheklov (keyingi ish): faqat Google bilan ochilgan hisobda parol yo'q — Telegram bot ichidagi kirish (`authenticateWithoutSession`) email+parol so'raydi; "parol o'rnatish" qadami qo'shilmaguncha bunday akkaunt botga kira olmaydi
