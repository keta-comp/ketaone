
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

## 2026-11-05 — Google akkaunt bilan kirish: o'z code+PKCE oqimimizga qaytildi
- [x] Sabab: Neon Auth (hosted Better Auth) ID token'ni umuman qabul qilmaydi — production logida `/sign-in/social` javobi `status 200`, `keys: ['url','redirect']`, ya'ni server bizga token'ni tekshirmasdan authorize URL qaytardi. Uning Google oqimi faqat brauzer sakraydigan redirect; `redirect_uri` va sessiya cookie'si esa Better Auth'ning `baseURL`'ida — ya'ni Neon'ning o'z domenida — quriladi (kod darili: `better-auth/dist/utils/url.mjs`, `context/helpers.mjs`; `x-forwarded-host` faqat `advanced.trustedProxyHeaders: true` bo'lsa o'qiladi, bizda unga kirish yo'q). Demak proxy orqali ham `keta.one` domenida birinchi tomonlama sessiya cookie'si olinmaydi.
- [x] Arxitektura (qaytarildi): brauzer `/api/auth/google/start` → Google (code + PKCE + state + nonce) → `/api/auth/google/callback`. ID token'ni o'zimiz tekshiramiz (JWKS, `iss`, `aud`, `nonce`, `email_verified: true`), hisobni esa MAVJUD parol oqimi orqali ochamiz: `/sign-up/email` — mashina paroli bilan, so'ng `/sign-in/email` orqali `keta_session`.
- [x] Sirlar: `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` (Vercel Secret). Uchinchi env talab qilinmaydi — `google_identities.auth_secret` AES-256-GCM kaliti client secret'dan HKDF bilan chiqariladi. DIQQAT: client secret almashtirilsa eski mashina parollari ochilmaydi, ya'ni o'sha Google hisoblar bilan qayta kirib bo'lmaydi.
- [x] Tenant avtomatik ochiladi: `neon_auth."user"` INSERT triggeri (`handle_new_user`) biznesni aynan parol orqali ro'yxatdan o'tgandek ochadi.
- [x] Dublikat yo'q: `public.google_identities` (`google_sub` PK, `user_id` va `lower(email)` unique) + band email tekshiruvi — email bazada bo'lsa ikkinchi hisob OCHILMAYDI, mijozga «parolingiz bilan kiring» deyiladi.
- [x] Eski foydalanuvchilarga ta'siri nol: `/sign-up/email`, `/sign-in/email`, `upstreamMessage` va parol orqali kirish o'zgarmadi; Google tugmasi kalitlar sozlanmagan holatda umuman ko'rinmaydi (`getAuthProviders` → `google: false`).
- [x] ID-token qatlami o'chirildi: `google-gsi.ts`, `GoogleSignInButton.tsx`, `google-auth.test.ts`, `signInWithGoogleIdToken`, `googleClientId`.
- [x] Tekshiruv: 459 test / 42 fayl o'tdi, `tsc --noEmit` toza, `vite build` muvaffaqiyatli
- [ ] Google Cloud Console: «Authorized redirect URI» → `https://www.keta.one/api/auth/google/callback` (lokal sinov uchun `http://localhost:8080/api/auth/google/callback`); JavaScript origin'lari esa GSI uchun kerak edi — endi shart emas
- [ ] Google Cloud Console: OAuth client secret yaratiladi yoki ko'chiriladi
- [ ] Vercel: `GOOGLE_CLIENT_SECRET` (Secret, Production) + redeploy (`GOOGLE_CLIENT_ID` allaqachon qo'yilgan)
- [ ] Neon SQL: `supabase/migrations/20261105150000_google_identities.sql` (idempotent — jadval bo'lsa «skipping» deydi)
- [ ] Cheklov (keyingi ish): faqat Google bilan ochilgan hisobda inson biladigan parol yo'q — Telegram bot ichidagi kirish (`authenticateWithoutSession`) email+parol so'raydi; «parol o'rnatish» qadami qo'shilmaguncha bunday akkaunt botga kira olmaydi

## 2026-11-05 — Telegram akkaunt bilan kirish (o'z tugmamiz + `oauth.telegram.org/auth`)
- [x] Arxitektura: brauzerda Telegram tugmasi → ruxat sahifasidan qaytgan `authData`ni biz hech qanday o'zgartirishsiz `/api/auth/telegram/verify`ga POST qilamiz → server tekshiradi → sessiya `keta.one` domenida o'zimiz qo'yiladigan `keta_session` cookie orqali ochiladi. Google oqimi bilan bir xil sabab: sessiya cookie'sini faqat bizning serverimiz o'z domenida yaza oladi.
- [x] Tekshiruv (https://core.telegram.org/api/widgets): `hash = HEX(HMAC_SHA256(SHA256(bot_token), data_check_string))`, bunda `data_check_string` — `hash`/`next`/`return_url`dan tashqari barcha maydonlar alifbo tartibida `key=value`, `\n` bilan ulangan; `auth_date` 15 daqiqa yangi (+60s buron); solishtirish doimiy vaqtda; `photo_url` ham ro'yxatda qoladi (tushirib qolsak hash yonadi).
- [x] Hisob mavjud parol oqimi orqali: yangi akkaunt `/sign-up/email` — `machinePassword()` bilan ochiladi, so'ng `resolveSessionByPassword` sessiya cookie'sini qaytaradi. Eski foydalanuvchilarning parol yo'liga tegilmaydi.
- [x] Sirlar: ALOHIDA ENV YO'Q — mavjud `TELEGRAM_BOT_TOKEN`ning o'zi yetadi. `telegram_identities.auth_secret` AES-256-GCM kaliti token'dan HKDF bilan (`info: "telegram.machine-password"`, salt `ketaone.telegram`) chiqadi, shuning uchun Google kalitidan ajraladi. DIQQAT: token almashtirilsa Telegram orqali ochilgan hisoblarning mashina parollari ochilmaydi.
- [x] Email Telegram javobida KELMAYDI: bir marta so'raladi (`/auth?mode=telegram` qadami). Tekshirilgan javob `keta_telegram_pending` cookie'sida — AES-256-GCM bilan shifrlangan, HttpOnly, SameSite=Lax, 10 daqiqa.
- [x] Dublikat yo'q: email bazada bo'lsa (`neon_auth."user"`) ikkinchi hisob OCHILMAYDI — mijoz parol bilan kirishga qaytadi (`?notice=email_taken`); `user_id` va `lower(email)` unique + `ON CONFLICT` poyga qayta o'qish bilan qoplanadi.
- [x] Tenant ma'lumoti emas: RLS yoqilgan, `app_user`ga birorta huquq/siyosat yo'q, faqat `app_service`; `user_id → neon_auth."user"(id) ON DELETE CASCADE`.
- [x] Open redirect yo'q: `?next=` faqat sayt ichidagi nisbiy manzil (`safeNext` — Google bilan endi bitta umumiy modul `external-login.server.ts`dan olinadi).
- [x] Kalit sozlanmagan / `getMe` yonilgan bo'lsa tugma ko'rinmaydi (`getAuthProviders` → `telegramUsername` va `telegramBotId`: `null`), parol sahifasi o'zgarmaydi. Bot nomi va raqamli ID env'da saqlanmaydi — `getMe`dan olinadi va 10 daqiqaga keraklanadi.
- [x] i18n: 4 ta yangi qator en/ru/kaa (+uz asli) — tasdiqlash sarlavhasi, email qadami, tugma va xato xabari (`telegram_failed`).
- [x] Tekshiruv: 483 test / 43 fayl o'tdi, `tsc --noEmit` toza, `vite build` muvaffaqiyatli
- [x] BotFather: `/setdomain` → `www.keta.one` (egasi qo'ydi — iframe endi «Bot domain invalid» demaydi, tugma chiqadi)
- [x] Neon SQL qo'llandi: 8 ta so'rov (CREATE TABLE + 2 indeks + ALTER/REVOKE/GRANT + 2 COMMENT) «Statement executed successfully»
- [x] Jonli tekshiruvdan keyingi ikki tuzatish (egasi rasm ko'rsatdi):
  - [x] Tugma matni Inglizcha edi, sahifa esa Qaraqalpaqsha → `data-lang` qo'shildi. Telegram jadvalida `kaa` yo'q (tekshirildi: `lang=uz` → «Telegram bilan kirish», `lang=ru` → «Войти через Telegram», `kaa`/`kk`/`az` → Inglizcha), shuning uchun kaa → uz (xuddi `intl: "uz-UZ"` kabi).
  - [x] Tugma atrofi qora to'rtburchak: Telegram'ning `widget-frame.css` `:root { color-scheme: light dark }` — iframe ichki sahifasi operatsion tizim rejimiga ergashadi, qorong'i Windows'da canvas qora bo'ladi (bizning sayt doim yorug'). Host divga `color-scheme: light` va `overflow-hidden rounded-[14px]` qo'yildi — burchaklar endi biz tomonimizdan qirqiladi.
  - [x] Ikkinchi qadam: «Telegram arqalı kiriw» matni uchun iframe'ni BUTUNLAY o'chirdik. `telegram-widget.js?22`da `allowedAttrs = size, userpic, init_auth, request_access, radius, min_width, max_width, lang` — matn atributi yo'q, `lang=kaa`/`kk` esa Inglizchaga qaytadi. Endi tugma bizniki (Google tugmasi bilan bir xil `clay-raised` ko'rinishi), matni sayt tilidan olinadi, qora kanvas ham qolmaydi.
    - O'tish manzili — Telegram'ning o'zi ishlatadigan sahifa: `https://oauth.telegram.org/auth?bot_id=<getMe.id>&origin=<sayt origin>&lang=<uz|ru|en>&return_to=https://www.keta.one/auth?mode=login&redirect=<next>`.
    - Ruxatdan keyin Telegram `#tgAuthResult=<base64url JSON>` bilan qaytadi (shu shartnomani `telegram-widget.js`dagi `haveTgAuthResult()` ham tasdiqlaydi): sahifa uni yechib, eski yashirin form orqali `/api/auth/telegram/verify`ga POST qiladi va javobni URL'dan tozalaydi. Server tekshiruvi umuman o'zgarmadi.
    - Tekshiruv: 486 test / 43 fayl o'tdi, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
  - [x] Uchinchi qadam — haqiqiy javob rad bo'lishining sababi: `return_url`. Ruxat sahifasi javobga `return_url`ni qo'shadi, lekin Telegram `hash`ni uni hisobga olmaydi (`data_check_string`dan `hash`, `next`, `return_url` tashqarida). Server `return_url`ni kiritgani uchun imzo HARMON yoqmas edi — to'g'ri javob ham «juwmaklanbadı» bilan qaytardi. Endi brauzer kelgan barcha maydonni yuboradi, server faqat shu uchtasini tushirib qoldiradi.
    - Rad etish endi jim emas: `console.error` bilan sabab (`no_hash`/`bad_id`/`stale`/`hash_mismatch`), kelgan maydon nomlari, `hash` uzunligi va `auth_date` yoshi logga yoziladi — qiymatlar va identifikator chiqmaydi.
    - Jonli tasdiq (d844aab, `keta-sales-csb4d9il7` ● Ready): CDN'dagi `auth-CD1IskQY.js`da `n==="return_url"` sharti bor, `telegram-widget.js` yo'q; soxta (imzosiz) POST `302 → ?notice=telegram_failed` berdi va logda `telegram_verify_rejected {"rejection":"hash_mismatch",...}` o'qildi — ya'ni diagnostic ishlaydi.
    - Tekshiruv: 489 test / 43 fayl o'tdi, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
  - [x] To'rtinchi qadam — «bosganda sayt yopilib qolyapti»: jonli logda uning urinishi `POST /api/auth/telegram/verify`ga HECH QACHON yetmagan (so'nggi 3 soatda faqat bizning ikki probe so'rovi bor). Sabab — Telegram sahifasi `oauth.telegram.org/auth`da brauzerda Telegram sessiyasi bo'lmasa telefon raqami va kodeni so'raydi, «Bekor qilish» esa `window.close()` chaqiradi (`js/oauth.js` + sahifadagi inline skript tekshirildi). Bir oynada ketgani uchun bizning saytimiz yo'qolib, qaytish joyi ham qolmas edi. Endi tugma ALOHIDA oyna ochadi: sayt ko'rinib turadi, ruxat bo'lsa o'sha oyna javobni qaytaradi va avtomatik POST bo'ladi.
    - [x] To'rtinchi qadamning o'zi xato bo'lgan: `rel="noopener"` qo'yilgani uchun javob JIMGINA yo'qolgan («tez ochilib-yopiladi, lekin kirmaydi» — aynan shu). `telegram-widget.js?22` manbasi o'qildi (20 474 bayt) va unda javobning biz kutmagan yo'llari bor:
      - `window.open(popup_url, 'telegram_oauth_bot'+bot_id, 'width=..,height=..,left=..,top=..')` — oyna skript tomonidan ochilgandagina u `window.close()` bilan o'zini yopa oladi.
      - `onMessage`: `JSON.parse(event.data)` → `data.event == 'auth_result'` → `data.result`, ya'ni oyna javobni `window.opener.postMessage(JSON.stringify({event:'auth_result', result:{...imzolangan maydonlar}}))` bilan qaytaradi. `event.source !== popups[bot_id].window` bilan tekshiriladi. Shuning uchun `window.opener` bo'lishi SHART.
      - `checkClose` (har 100 ms): oyna yopilgan bo'lsa va javob kelmagan bo'lsa — `POST oauth.telegram.org/auth/get` (`withCredentials`, body `bot_id=..&lang=..`) javobidagi `{origin, user}` oladi. Bu — uchinchi zaxira yo'l.
      - `oauth.js`da `postMessage`/`window.close`/`tgAuthResult` so'zlari YO'Q (0 ta uchrash): u faqat telefon+kodeni so'raydigan qadam; sessiyasi bor brauzerda javob yuqoridagi ikki yo'ldan birorida chiqadi.
    - Endi tugma shu mexanizmni o'zlashtiradi: `<button onClick>` → `window.open(...)` + `message` dinchisi (faqat `https://oauth.telegram.org` origin'dan, `{event, result}`/`data`/`authData`/`user` qoplari yechiladi) + oyna yopilganda `/auth/get` so'rovi + popup bloklansa `window.location.assign(consentUrl)` (`#tgAuthResult` yo'li). Uchala javob ham eski `POST /api/auth/telegram/verify`ga tushadi — server tekshiruvi o'zgarmadi.
    - [x] Beshinchi qadam — birinchi deploy'dan keyingi jonli probe javob hali ham YO'QOLISHINI ko'rsatdi. `www.keta.one/auth`da `{event:"auth_result", result:{...}}` ko'rinishidagi `message` event'i yuborildi: sahifa `?notice=...`ga chiqmadi va logda POST bo'lmadi. Sabab — qoplarni yechuvchi funksiya JSON'ni o'qib, ichidagi `result`ga kirmagandi (formatni oldindan bilmaganimiz uchun yozilgan birinchi versiya xato edi).
    - O'qish `src/lib/telegram-login.browser.ts`ga chiqarildi. NOM MUHIM: TanStack `**/*.client.*` importini route'lar uchun taqiqlaydi — `vite build` «[import-protection] Import denied in server environment» berdi. Endi funksiya haqiqiy unit testlar bilan qoplangan: qoplangan matn va obyekt javoblari, `/auth/get`'dagi `user`, noto'g'ri manzil, imzolanmagan to'plam, 4+ chuqurlikdagi qop.
    - Jonli tasdiq (4a63fbd, `keta-sales-nuqec8hwa` ● Ready): xuddi shu probe endi `POST /api/auth/telegram/verify`gacha yetib bordi — sahifa `?mode=login&notice=telegram_failed`ga qaytdi (imzo soxta bo'lgani uchun to'g'ri rad) va logda `telegram_verify_rejected {"rejection":"hash_mismatch","keys":["auth_date","first_name","hash","id","next","username"],"hashLength":64,"authDateAge":2,"dataCheckLength":74}` o'qildi. Ya'ni brauzer → server qovog'i production'da ishlaydi; tugma ham `button "Telegram arqalı kiriw"` bo'lib chiqadi (snapshotda tasdiqlangan).
    - Tekshiruv: 496 test / 43 fayl o'tdi, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
    - [x] Oltinchi qadam — egasining haqiqiy bosishi ishledi. Vercel `requests` logi (Windows Chrome 156, `clientIpCountry: UZ`): `17:47:26 POST /api/auth/telegram/verify → 302` (imzo qabul qilindi — rad yozuvi yo'q) va `17:47:35 POST /api/auth/telegram/signup → 302` — ya'ni email qadami ham o'tdi, hisob ochilib Telegram bilan bog'landi. Uning urinishida `telegram_verify_rejected`/`telegram_sign_in_failed` loglari umuman chiqmadi.
- [x] Jonli sinov: egasi `/auth`da Telegram tugmasi bilan kiritadi — birinchi bo'lib email qadami, keyingi kirish to'g'ridan-to'g'ri sessiyaga (email qadami 2026-11-05 tasdiqlangan)
- [ ] Ikkinchi kirish sinovi: endi u Telegram tugmasi bosilganda to'g'ridan-to'g'ri kabinaga tushishi kerak (email qadamisiz) — keyingi ochilishda tekshiriladi
- [ ] Cheklov: Telegram bilan ochilgan hisobda ham inson biladigan parol yo'q — bot ichidagi kirish (`authenticateWithoutSession`) email+parol so'raydi; «parol o'rnatish» qadami ikkala ijtimoiy oqim uchun ham keyingi ish

## 2026-11-05 — Ish vaqti sozlamasi bron slotlarini boshqarsin
- [x] Sabab: «Ish vaqti» (`business_settings.working_hours`) faqat yozuv uchun edi — slotlar esa `presetWindows`/`defaultWindows` ichida preset soatlaridan (`defaults.workStart/workEnd`) hisoblanardi, xodim jadvali bo'lmasa. Shuning uchun 00:00-00:00 deb yozish bron sahifasida o'zgarmadi.
- [x] Yechim: `src/lib/work-hours.server.ts` — `businessWorkWindows()` bitta manba; avval sozlamadagi matnni `parseWorkingHours()` bilan o'qiydi, o'qilmasa presetga qaytadi. Dashboard (`appointments.functions.ts`) va ommaviy bron (`public-booking.functions.ts`) endi shuni chaqiradi (ikki nusxadagi `defaults.workStart` o'chirildi).
- [x] Xavfsizlik qoidasi: hech kimsining tuzatmagan standart yozuv (`SHIPPED_WORKING_HOURS = "09:00 - 20:00"`) hisobga olinmaydi — aks holda klub 12:00-23:00 o'rniga 09:00-20:00 ko'rsatib qo'yar edi. Xodimning o'z `work_schedules` qatori ustun bo'lib qoladi.
- [x] «00:00-00:00» — sutka bo'yi ochiq deb olinadi (0-1440), yorliq "00:00–24:00"; teskari tartib (`18:00 09:00`) va o'qilmaydigan matn — `null`, ya'ni zaxira jadval ishlaydi.
- [x] Sozlamalar sahifasida maydonga placeholder va izoh qo'shildi (4 til: uz/kaa/ru/en).
- [x] Tekshiruv: 500 test / 43 fayl, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
- [x] Deploy + jonli tekshiruv (`c6a148c`, `keta-sales-3f03dcs64` ● Ready, www.keta.one): `/b/b58f9b67663e419d` yorlig'i endi «00:00–24:00», ertaga (2026-11-06) uchun slotlar 00:00→22:00 — oxirgi boshlanish 22:00, chunki tanlangan xizmat 120 daqiqa va 24:00 dan oshmasligi kerak; bugun uchun o'tgan vaqtlar taklif qilinmaydi («Bul kúnge bosh waqıt joq»).
- [x] Birinchi deploy (`6dee813`)dan keyin tekshiruvda `/b/b58f9b67663e419d` hali 09:00–18:00 ko'rsatdi. Sabab — `working_hours` `businesses`da emas, `business_settings`da (PostgREST nodto'g'ri jadvaldan jimina `null` qaytaradi). Manzil to'g'rilandi va testga qo'yildi: `work-hours.server.ts` `from("business_settings")` o'qishi shart.

## 2026-11-06 — Landing qayta qurildi: taklif va e'tirozlar + soha reestri + ish ekrani demosi
- [x] Talab: oq-qora-metall rangesida yangi landing; «Taklif va e'tirozlar» formasi (anonim yoki ism bilan) to'g'ridan-to'g'ri Super Adminga tushsin; sohalar bo'limida faqat haqiqatda bor sohalar; bosh panel rasmi o'rniga real ish ekrani; ozgina animatsiya.
- [x] Murojaat jadvali: `public.platform_feedback` (`kind` — suggestion/complaint, `message` 5–4000 belgi, `author_name` NULL bo'lsa — anonim, `status` new/reviewed/resolved). Uch joyda: `supabase/migrations/20261105200000_platform_feedback.sql`, `neon/0001_neon_schema.sql` ko'zgusi, `src/db/schema.ts`.
- [x] Izolyatsiya: RLS yoqilgan, bitta ham policy yo'q, `REVOKE ALL FROM PUBLIC` + `GRANT ALL TO app_service`. Hech bir CRM kabines jadvalni o'qiy yozolmaydi — ma'lumot faqat platforma tomonida.
- [x] Ommaviy yo'l: `src/lib/feedback.functions.ts` — POST, sessiyasiz (ro'yxatdan `server-fn-guards.test.ts`'dagi PUBLIC_WRITE_FNS orqali o'tadi), zod chegaralari + honeypot (`company`) + 24 soatlik bir xil matn dedupi.
- [x] Super Admin: `listPlatformFeedback` / `setPlatformFeedbackStatus` (faqat `requireSuperAdmin`, holat o'zgarishi `logAudit`ga yoziladi) va `/super-admin/feedback` sahifasi + menyuda «Murojaatlar» (Inbox).
- [x] Landing (`src/routes/index.tsx`): hero + animatsion ish ekrani demosi, imkoniyatlar, sohalar, afzalliklar, real statistika, murojaat formasi, CTA va footer. Sohalar ro'yxati `INDUSTRIES` reestridan chiziladi — soxta soha («Fitnes va sport zallari») paydo bo'la olmaydi, yangi preset avtomatik chiqadi.
- [x] Demo — yuborilgan skrinshot emas, kod bilan qurilgan nusxa: skrinshotda eganing haqiqiy email manzili bor edi, ommaviy sahifaga uni qo'yish mumkin emas. Belgisi ochiq: «Demo — KetaOne ish ekrani».
- [x] Statistika: `CountUp` sonlari + agar bazada hali hech narsa bo'lmasa bo'sh panel o'rniga qisqa izoh (`Raqamlar bizneslar qo'shilgani sari...`). Lokal dev DB bo'sh — production'da 21/21/21 chiqishi tekshirildi.
- [x] Animatsiyalar (`src/styles.css`): `landing-rise` (kartochkalar ko'tarilishi), `landing-draw` (chiziq chizilishi), `landing-sheen` (metall porlash), `Reveal` (IntersectionObserver) — hammasi `prefers-reduced-motion`'da o'chadi; matn JS'siz ham ko'rinadi (SSR'dan keyin faqat ekrandan tashqari bloklar yashiriladi).
- [x] i18n: yangi 70 ta kalit en/ru/kaa luğatlariga yozildi; `src/lib/landing.test.ts` endi ularning barchasini tekshiradi. Jonli tekshiruvda ikki xato topildi va tuzatildi: kaa/ru/en sarlavhasida «bir/на одной/on one» ikki marta chiqardi (lug'at qatorlari to'g'irlandi).
- [x] Tekshiruv: 512 test / 44 fayl, `tsc --noEmit` toza, `vite build` muvaffaqiyatli; lokal brauzerda uz/ru/kaa ko'rinishi, forma ochilishi, animatsiya klasslari va gorizontal oqmaslik tekshirildi.
- [x] Neon'ga `platform_feedback` DDL'i qo'llandi (ega SQL'ni o'zi Neon konsoliga qo'ydi) — jonli yozuv muvaffaqiyati jadval mavjudligini tasdiqlaydi.
- [x] Deploy (`46b15f4` + `f517a88`, www.keta.one HTTP 200): landing HTML'ida «Fikr bildirish», «Ish ekrani» demosi va «Real statistika» bor.
- [x] Jonli murojaat: ikki xabar yuborildi (biri anonim, biri «Qoder testi» ismi bilan va E'tiroz turida) — ikkalasi ham «Rahmet! Xabarıńız qabıldı» bilan tugadi, demak yozuv ishlayapti.
- [ ] `/super-admin/feedback` ro'yxatini ko'rish — tekshiruv brauzerida Super Admin sessiyasi yo'q, `/auth`ga qaytarildi: eganing email+paroli yoki o'zining bir bosishi kutilmoqda.

## 2026-11-06 — Bron sahifasi ish vaqtini bir soniyaga «00:00-00:00» qilib tashlamasin
- [x] Sabab: sahifa ochilganda ish vaqti `business_settings.working_hours` xom matnidan olinardi (`normalizeWorkingHours`), slotlar esa boshqa qoidadan — xodim jadvali/biznes oynasidan. «00:00-00:00» yozuvi ikki soat teng bo'lgani uchun yorliqqa aylana olmas edi va o'zi chiqib qolardi; ma'lumot kelgach raqam «09:00–18:00»ga (yoki «00:00–24:00»ga) o'zgardi.
- [x] Yechim: qoida bitta faylga — `booking.ts::staffDayWindows(staff, scheduleRows, timeOffRows, businessWindows, dayStart, dayEnd)`. Uni endi ikki joy chaqiradi: `getPublicSlots` (`usedWindows`) va yangi `work-hours.server.ts::bookingDayWindows()` — ommaviy sahifaning GET javobiga `workWindow` yozuvi shundan qo'shildi.
- [x] Sahifa (`b.$slug.tsx`) yorlig'i: `slots.data?.workWindow || workWindow` — zaxira ham slotlar bilan bir xil manbadan, xom matn yo'q. `normalizeWorkingHours` butunlay o'chirildi (hech qayerda chaqirilmaydi), `getPublicBookingPage` endi `working_hours` maydonini ham o'qimaydi.
- [x] «Bu o'zgargani yo'q»ning sababi: xodimning o'z `work_schedules` qatori sozlamadan ustun (shu qoida oldin ham yozilgan). Egasi «Ish vaqti»ni 00:00-00:00 qilsa-da, ustasi jadvali 09:00–18:00 bo'lsa — sahifada 09:00–18:00 qoladi; o'zgarishi uchun Xodimlar → ish grafigi tozalanishi kerak.
- [x] Testlar: `booking.test.ts`da `staffDayWindows` uchun 3 ta sinov (jadval/biznes oynasi ustunligi, butun kun bo'sh xodim hisobga olinmasligi, xodim bo'lmasa biznes oynasi), `public-booking-page.test.ts`da ikki manba bir qoidaga borib taqalishi va xom matn qaytmasligi qattiq bog'landi.
- [x] Tekshiruv: 515 test / 44 fayl, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
- [x] Jonli tekshiruv (`/b/b58f9b67663e419d`, sozlamasi 00:00-00:00): MutationObserver yorliqqa o'rnatilib sana 2026-11-20 ga o'zgartirildi (slotlar qayta so'raladi) — o'zgarishlar ro'yxati bo'sh, yorliq bo'yi «00:00–24:00», slotlar 00:00 dan boshlandi. Eski kodda ayni shu paytda «00:00-00:00» ko'rinardi.

## 2026-11-06 — Hero'dagi ish ekrani endi haqiqiy skrinshot (email qoplangan)
- [x] Talab: qiyshaytirilgan kod bilan qurilgan maket o'rniga `public/Dashboard.png` — o'ng tomonda, biroz 3D perspektivada, ichki interfeys/matn/raqam o'zgarmagan, proporsiya saqlangan, metallik chegara + yumshoq soya, mobilga moslashuvchan.
- [x] `dashboard-preview.tsx` maketi (menyu, KPI, sparkline, donut) o'chirildi; rasm `width={1672} height={941}` + `h-auto w-full` — lokal o'lchovda nisbat 1.7775 vs 1.7768, ya'ni cho'zilish yo'q.
- [x] `src/styles.css`: `landing-frame` (1px oklch(0.72 0 0 / 55%) chegara + 4 qatlam yumshoq soya), `landing-tilt` (`perspective: 1200px`), `landing-tilted` (`rotateY(-9deg) rotateX(2deg)`, hover'da tekislanadi, ≤640px da −4deg, `prefers-reduced-motion`da transition o'chadi).
- [x] Xafsizlik: skrinshotning o'ng ustida eganing haqiqiy email manzili bor — ommaviy landing'da qolmasligi uchun rasm ustiga fon rangidagi (#f8f8f9) qatlam qoplandi. Qatlam rasmning 76.7%/2.55%, 13.4%×2.76% qismiga to'g'ri keladi (piksel tahlili: matn chegarasi x 1289..1500, y 29..44), faylning o'ziga tegilmadi.
- [x] Hajm: PNG lossless qayta siqildi — 1 524 122 → 1 226 798 bayt (−19,5%); dekodlangan xom pikselleri asl fayl bilan bir xil ekanligi dastur bilan solishtirib tekshirildi.
- [x] Testlar: `landing.test.ts` endi rasm faylining mavjudligi, proporsiya berilishi, ramka/perspektiva klasslari CSS'da borligi, maket qaytmasligi va email qatlamining geometriyasini tekshiradi. 517 test / 44 fayl, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.

## 2026-11-06 — Landing'ning qoraqalpoqsha matni eganing yozib bergan matniga keltirildi
- [x] Talab: ega butun landing matnini qoraqalpoqsha yozib berdi — `src/lib/i18n/kaa.ts`'da 33 ta qator shu boyicha qayta yozildi. Kalitlar (o'zbekcha manba matnlar) va en/ru luğatlari tegilmadi, shuning uchun boshqa tillar o'zgarmadi.
- [x] Kirill yozuvida qolib ketgan ikki landing kaliti lotinga o'tkazildi: «Қабыллаў ҳәм бронь» → «Qabıllaw hám bron», «Хызметкерлер» → «Xızmetkerler». Yangi test endi landing qatorlarida kirill hartiga yo'l qo'ymaydi.
- [x] Imlo: landing'dagi «ha'm» → «hám» (luğatning asl uslubı — faylda 164 ta «hám»ga qarshi 7 ta «ha'm» qolgan edi, qolganlari kabinet matnlari).
- [x] So'zni ma'nosi ham aniqlashtirildi: «Mijozlar (CRM)» → «Klientler (CRM)», «Ombor» → «Qoymaxana», «Moliya va buxgalteriya» → «Finans hám buxgalteriya», «Sohangiz yo'qmi?» → «Tarawıńız joq pa?», «Nazorat va tartib» → «Qadaǵalaw hám tártip», footer shiori → «Sizdiń biznesińiz. Bir platforma.»
- [x] topilmagan 2 kalit: hero'dagi «Tez va oson ishga tushadi» va «Har qanday qurilmada ishlaydi» massiv literalida turgani uchun `t("…")` tekshiruviga tushmas edi — uch luğatda ham yo'q edi va qoraqalpoqsha (ruscha/inglizcha ham) sahifada o'zbekcha ko'rinardi. Endi en/ru/kaa'da bor va testda qattiq bog'landi.
- [x] Tekshiruv: 519 test / 44 fayl, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
- [x] Jonli tekshiruv (`35201dd`, Production ● Ready 1m, www.keta.one HTTP 200): brauzerda til KAA'ga o'girilib butun sahifa o'qildi — nav, hero, 7 modul, 13 soha, afzalliklar, statistika (21/21/21), murojaat bo'limi, CTA va footer eganing yozib bergan matn bilan bir xil; sahifada o'zbekcha qolgan yozuv topilmadi (yagona «Real statistika» — qoraqalpoqchada ham shunday).
- [x] Ega tuzatgani (`e9d3f95`): soha kartochkasida «shashtarashxanalar» emas, «shashtarezxanalar». Jonli sahifada 13 kartochkaning hammasi o'qildi — eski yozuv butun sahifada uchramaydi; xato yozuvning qaytmasligi `landing.test.ts`ga bog'landi (519 test / 0 fail).
- [x] Ega tuzatgani (`fe7930b`): luğatda «alıwshılar» qalmadı — 5 qator «klientler»ga o'zgardi (hero paragrafi, «Doimiy mijozlar», «Mijozlar bo'yicha», «mijoz» atamasi). Test endi `kaa.ts` ichida «alıwsh» yozuviga yo'l qo'ymaydi (519 test / 0 fail).
- [ ] Qolgan ish: `kaa.ts`'da hali 94 qator kirill yozuvida — ular landing'da emas, kabinet menyu va bron jadvalida («Қабыллаў ҳәм бронь — KetaOne», «Кесте», «Хызметкер», «Бронь қосыў»…). Ega xohlasa, ular ham lotin yozuviga o'tkaziladi.

## 2026-11-06 — GSC «Redirect error»: kanonik manzil apex `https://keta.one` bo'ldi
- [x] Talab: `http/https × keta.one/www.keta.one` to'rtala URLning status kodi va butun zanjiri o'lchansin, asosiy domen `https://keta.one/` bo'lsin, `sitemap.xml`/`robots.txt` va Googlebot uchun bosh sahifa 200 tasdiqlansin. Boshqa funksiyalarga tegilmasin.
- [x] Sabab (o'lchandi, taxmin emas): tuzatishdan oldin **apex'dagi har bir URL** — `/`, `/robots.txt`, `/sitemap.xml` — boshqa host'ga 308 ketardi. Manba Vercel'dagi domen rekordini `redirect` maydoni: platforma yo'naltirishi runtime'dan oldin ishlaydi. Google uchun yuborilgan sitemap'ning o'zi redirect bo'lgani «Redirect error» berardi; loop yoki 4xx/5xx yo'q edi — zanjirlar 200 bilan tugayardi.
- [x] `vercel.json` dagi `has: host` (nexora) qoidalari hech qachon ishlamagan: Nitro Output API `.vercel/output/config.json` bilan routing'ni to'liq almashtiradi (`headers /assets/(.*)` → `filesystem` → `/(.*)` → `/__server`), root `vercel.json` `redirects` e'tibersiz qoladi.
- [x] Tuzatish 1 (`226dc32`) — kod ichidagi URL manbalari apex'ga o'girildi: `src/lib/seo.ts` (`SITE_ORIGIN`), `public/robots.txt`, `public/sitemap.xml`, `src/lib/telegram.server.ts` (`DEFAULT_PUBLIC_URL`), `scripts/telegram-setup.mjs`, `docs/SELF-HOSTING.md`, `docs/VERCEL.md`. `seo.test.ts` ga robots/sitemap drift qo'riqchisi qo'shildi (www qatorlarida «www.keta.one» bo'lmasligi).
- [x] Tuzatish 2 (`4e75d13`) — `src/lib/canonical-host.ts` + `src/server.ts`: www'dan kelgan so'rov handler'ga kirmasdan 308 oladi, yo'l va query saqlanadi (`/auth?mode=login&next=%2Fdashboard` tekshirildi), POST ham shu javobni oladi. Ro'yxatda faqat `www.keta.one` — apex o'zi, preview host'lari va `localhost` o'tkazib yuboriladi.
- [x] Tuzatish 3 (platforma) — sayt `keta-sales` (prj_vHAbgFjozil2qaZLdv6WPOsBdxLN) loyihasiga biriktirilgan; `keta.one` domen rekordini `redirect` maydoni API orqali tozalandi (`{redirect:null}`). MUHIM: `{redirectType:308}` alohida yuborilsa butun rekordni yozib almashtiradi va `redirectType` o'zi e'tiberga olinmaydi — platforma yo'naltirishi doim **307** beradi, shuning uchun doimiy 308 ilova kodidan chiqadi.
- [x] Tuzoq qayd: Vercel panel'da `keta.one → www` yo'naltirishi qayta yoqib yuborilsa, ilovadagi www→apex bilan birga **redirect loop** bo'ladi. Apex rekordini `Redirect` holatiga qaytarish mumkin emas.
- [x] Jonli natija (o'lchangan): `http://keta.one` → 308 → `https://keta.one/` 200 (1 qadam) · `https://keta.one` → **200** (0 qadam) · `http://www.keta.one` → 308 → `https://www.keta.one` → 308 → `https://keta.one/` 200 (2 qadam) · `https://www.keta.one` → **308** (`Location: https://keta.one/`) → 200 · `https://keta.one/robots.txt` va `/sitemap.xml` → 200 (`Sitemap: https://keta.one/sitemap.xml`, `<loc>https://keta.one/</loc>`) · Googlebot UA bilan `https://keta.one/` → **200**, 51487 bayt.
- [x] Tekshiruv: 524 test / 45 fayl, `tsc --noEmit` toza, `vite build` muvaffaqiyatli, `keta-sales` production ● Ready.
- [ ] Oqibat (ega tokeni kerak): Telegram webhook'ni hali `https://www.keta.one/api/public/telegram/webhook` ga ulangan — jonli POST endi 308 qaytaradi (apex'dagi yo'lovchi POST esa 401, ya'ni funcsiya ishlayapti), Telegram esa 2xx kutadi. `TELEGRAM_BOT_TOKEN` faqat Vercel Secret'ida (`.env.local`dagi qiymat joytutuvchi), shuning uchun `node scripts/telegram-setup.mjs --url=https://keta.one --apply` eganing tokeni bilan bajariladi.
- [ ] Bir martalik yon ta'sir: `keta_session` cookie'si host-only (do'men atributi yo'q, ataylab kengaytirilmadi) — www'da kirilgan sessiyalar apex'da bir marta qayta kirishni so'raydi.
- [ ] Zararsiz qoldiq: `https://www.keta.one/robots.txt|sitemap.xml` hali 200 (Nitro `filesystem` funksiyadan oldin ishlaydi) — mazmuni apex bilan bir xil, qo'shimcha nusxa. Tashqi bosqichni (`/api/public/telegram/webhook`) va admin yo'llarini www'da ushlab qolish SEO uchun muhim emas.
- [ ] nexora-crm.uz hali alohida sayt sifatida xizmat qiladi (#114) — bu ish doirasida tegilmadi.

## 2026-11-06 — Google saytni endi qoraqalpoqcha ko‘radi (SSR tili + dinamik sitemap)
- [x] Talab: ega SERP skrinshotini ko‘rsatdi — natija `keta.one` bo‘lib chiqadi, lekin sarlavha/tavsif o‘zbekcha. Maqsad: qidiruvdagi sahifa qoraqalpoqcha bo‘lsin va sahifalar chindan ham indekslansin.
- [x] Sabab (o‘lchandi): server HTML’i qachon ham `lang="uz"` edi. `i18n.tsx`da til brauzerdagina yashaydi (`localStorage`/cookie), SSR esa uz luğatidan boshqasini bilmas edi — Googlega faqat o‘zbekcha nusxa borib turgan. Qo‘shimcha ravishda `/b/<slug>` sahifalariga `robots: noindex,follow` berilar edi, ya’ni biznes havolalari qidiruvga umuman chiqmas edi.
- [x] `src/lib/request-lang.server.ts` (yangi): til `AsyncLocalStorage` ichida so‘rov bo‘yicha saqlanadi. Tartib: `ketaone-lang` cookie → `?lang=` → yo‘l nominali (`/` va `/b/<slug>` → `kaa`, qolgan hammasi → `uz`). Shu bilan ikki parallel so‘rov tilinin aralashmasligi kafolatlanadi.
- [x] `src/server.ts`: butun `handler.fetch` shu kontext ichida quriladi (`runWithRequestLang`). `src/lib/i18n.tsx`: `bindServerLangReader` orqali SSR tilini o‘qiydi, kontext bo‘lmasa (kron, test) avvalgi holiga qaytadi; brauzer esa `document.documentElement.lang`dan SSR tilini meros oladi — aks holda gidratsiya birinchi bosishda tilni buzib qo‘yardi.
- [x] Meta endi tilga moyil: `__root.tsx` (`<html lang>`, BRAND_TITLE/DESCRIPTION, `og:locale`), `index.tsx` (`t()`), `seo.ts` (`ogLocale()`, JSON-LD `inLanguage` va tavsifi ham tarjimadan). `kaa` Facebook/Telegram ro‘yxatida yo‘q, shuning uchun `og:locale` `uz_UZ` bo‘lib qoladi — HTML `lang` esa `kaa`.
- [x] `b.$slug.tsx`: `noindex` olib tashlandi — sarlavha allaqachon biznes nomi bilan noqischa (`«Qurilish — onlayn jazılıw»`), ya’ni «noqischa nusxa» xavfi yo‘q.
- [x] Sitemap dinamik bo‘ldi: statik `public/sitemap.xml` o‘chirildi (Nitro `filesystem` funksiyadan oldin ishlagani uchun uni route bilan bosib bo‘lmaydi), o‘rniga `src/routes/sitemap[.]xml.ts` + `src/lib/sitemap.ts`. Ro‘yxat bazadan: `booking_enabled = true`, `status = 'active'`, `booking_slug` to‘liq, `lastmod` esa `updated_at`dan W3C kunga qisqartiriladi (`mode: 'string'` satrlari bilan).
- [x] `BRAND_DESCRIPTION` uchun luğatlar to‘ldirildi: qoraqalpoqsha/ruscha/inglizcha qatorlar yo‘q edi, ular `t()` orqali tarjima bo‘lib ko‘rinishi uchun `kaa`/`ru`/`en`ga qo‘shildi. Ommaviy sahifadagi «120 мин» ham lotincha `min`ga o‘tkazildi.
- [x] Testlar: `request-lang.test.ts` (cookie/query/yo‘l tartibi, kabinet `uz`, ikki so‘rov aralashmasligi), `sitemap.test.ts` (apex `loc`, `lastmod` qisqarishi va yaroqsiz sananing tashlanishi, XML qochirish), `seo.test.ts` (KAA title/description, `og:locale`, sitemap dinamik va statik fayl qaytmasligi), `public-booking-page.test.ts` (`robots:` meta endi yo‘q).
- [x] Tekshiruv: 536 test / 47 fayl, `tsc --noEmit` toza, `vite build` muvaffaqiyatli. Lokal SSR (`vite dev`) ham shu natijani berdi: `/` → kaa, cookie `uz` → uz, `/dashboard` → uz, `/sitemap.xml` → 200.
- [x] Jonli natija (`b2c16ca`, Googlebot UA, `https://keta.one/`): **200**, 51 606 bayt, `<html lang="kaa">`, `<title>KetaOne — Qaraqalpaqstan biznesleri ushın zamanagóy CRM</title>`, description «KetaOne — klientler, sawda, qoymaxana, komanda hám onlayn qabıllawdı bir jayda basqarıwshı CRM…», canonical `https://keta.one/`.
- [x] Jonli boshqa holatlar: `cookie: ketaone-lang=uz` → o‘zbekcha sarlavha · `?lang=en` → «Modern CRM for Karakalpakstan businesses» · `/dashboard` va `/auth?mode=login` → o‘zbekcha, `lang="uz"` (kabinetga umuman tegilmadi) · `/b/b58f9b67663e419d` → 200, `lang="kaa"`, robots meta yo‘q · `/sitemap.xml` → 200, `application/xml`, 29 `<loc>` + `<lastmod>2026-11-06</lastmod>` · `/robots.txt` → 200, `Sitemap: https://keta.one/sitemap.xml`.
- [x] Brauzer tekshiruvi: landing va bron sahifasi qoraqalpoqcha to‘liq o‘qildi, konsolda xato/hydratsiya ogohlantirishi yo‘q; `localStorage`/cookie bo‘shaganing o‘zida sahifa SSR tilida qoldi.
- [ ] Ega boshi (GSC): `Sitemaplar` bo‘limida eski xabar qayta tekshirilsin — sitemap endi 29 manzilni beradi, #113.
- [ ] Yon natija (o‘lchandi): `https://www.keta.one/sitemap.xml` endi **308** → apex, chunki statik fayl o‘chirilgani uchun so‘rov funksiyaga yetib boradi va kanonik host qo‘riqchisi oldin ishlaydi. `https://www.keta.one/robots.txt` esa hali 200 (statik fayl, mazmuni apex bilan bir xil) — zararsiz qo‘shma nusxa.

## 2026-11-06 — P1 teshiklarni yamadik: Telegram kirishida CSRF va ommaviy bron «so‘zlash» usullari
- [x] Kelib chiqishi: ruxsat berilgan pentest ikkita P1 topdi — #155 (Telegram kirishida login CSRF) va #156 (`/api/public/*` bron funksiyalarida sanash/limit dizayni).
- [x] #155 sabab: `oauth.telegram.org` javobidagi imzolangan to‘plam (`#tgAuthResult`) 15 daqiqa bo‘yi yangi hisoblanadi va uni bizning `/verify`ga POST qiladigan har qanday sahifa o‘z ota-onasining hisobiga emas, hujumchi tanlagan hisobga kira olardi. Origin tekshiruvi yolg‘iz yetarli emas — zararli kod qurbonning OWN sahifasi orqali havolani avtomatik yuboradi.
- [x] `src/lib/form-csrf.server.ts` (yangi): `crossSiteFormPost()` — `Origin` (bo‘lak sahifalarda `null` ham rad etiladi) va `Sec-Fetch-Site: cross-site` qo‘riqchilari brauzer yozolmaydigan header’lar orqali; `requestSecure()` — `Secure` flagi endi so‘rov sxemasidan emas, host’dan oladi (prokey `http` qilib qaytaradi), `localhost`/LAN/`[::1]` esa bundan tashqari.
- [x] Bog‘lama kaliti: `/api/auth/telegram/state` (yangi route, faqat POST) kirish niyatida `randomBytes(24)` qaytaradi va uni `keta_telegram_state` HttpOnly/SameSite=Lax/Max-Age=600 cookie’siga yozadi — kalit faqat URL orqali qaytib keladi, shuning uchun uzoq sahifa uni ola olmaydi. `state` yordamchi maydon deb e’lon qilindi (`NON_DATA_FIELDS`, `telegramDataFields`), ya’ni Telegram imzosini buzmaydi.
- [x] `/verify`: origin qo‘riqchi → `loginStateMatches()` (uzunligi tekshirilgan `timingSafeEqual`) → hash tekshiruvi → sessiya. Ketma-ketlik test bilan qotirilgan; bir martalik cookie’lar (`keta_telegram_pending` + `keta_telegram_state`) har chiqishda tozalanadi. `/signup` ham endi xuddi shu origin qo‘riqchisidan o‘tadi.
- [x] Mijoz: Telegram tugmasi endi oyna ochishdan oldin `/state`ga so‘rov yuboradi, kalitni `return_to`'ning query qismiga qo‘yadi va uni POST tanasida ham yuboradi (`stateRef`). `?state=` `validateSearch`dagi regex’dan o‘tganida saqlanadi. Kalitni brauzerda yasash (double-submit) usulidan ataylab voz kechildi: bo‘lak qayta yuborilganda sahifa yangi kalit yuborib, himoyani bekor qilardi.
- [x] #156 sabab: «Holatim» qidiruvi telefon+business bo‘yicha mavjud/yo‘q javobini bir xil tezlikda va bir xil xabar bilan qaytarardi, mahalliy `Map` esa har isolate’da noldan boshlanadi — ya’ni bir kalitli sanash amalda hech kimi to‘xtatmas edi.
- [x] `src/lib/public-throttle.server.ts` (yangi): `rateLimited(key, limit, windowMs)` + `callerKey()` (IP yo‘qoqida tekshiruv ataylab o‘tkazib yuboriladi — CGNAT ostidagi haqiqiy mijozlar bloklanmasligi uchun). Eski `statusLookupAllowed` o‘chirildi.
- [x] `getPublicBookingStatus`: ikita mustaqil limit — maqsad bo‘yicha (`businessId:telefon` yadrosi, 10 / 10 daqiqa) va chaqiruvchi bo‘yicha (IP, 120 / 10 daqiqa). Xabar oldin tarjimasi bor bo‘lgan qatordan olindi, yangi i18n kaliti kerak emas.
- [x] `createPublicBooking`: telefon limitidan (5/soat) tashqari biznes bo‘yicha soatlik byudjet qo‘shildi (200/soat, `booking_requests` sanog‘idan) — bronda IP sanashi umuman qilinmaydi, chunki xato bo‘yicha haqiqiy mijozni qaytarish xavfi katta.
- [x] Qoldiq (eganing qarovi bilan, #156 to‘liq yechim): holatni faqat token orqali ko‘rish uchun `appointments`ga status_token_hash ustuni yoki `data->>'status_token'` kerak — DDL emas, tayyor SQL + tekshiruv so‘rovi beriladi; eski telefon-qidiruvli yozuvlarni «kechirish» masalasi yechilsa, kod token o‘qishga o‘tkaziladi.
- [x] Testlar: `form-csrf.test.ts` (origin/port/`null`/`sec-fetch-site` matritsasi, `Secure` flagi host bo‘yicha), `public-throttle.test.ts` (limit, deraza yopilishi, kalitlar ajralishi, IP bo‘lmasa tekshiruv o‘tishi), `telegram-login.test.ts`ga «kirish niyatining bog‘lamasi» va route’lardagi himoya bo‘g‘inlari qo‘shildi.
- [x] Tekshiruv: 558 test / 49 fayl (5147 expect), `tsc --noEmit` toza, `vite build` muvaffaqiyatli (`routeTree.gen.ts` qayta ishlangan).
- [x] Lokal jonli sinov (dev server, 8 prob): `/state` same-origin → 200 + `HttpOnly` cookie + `no-store`; cross-site → 403. `/verify` cross-site → 302 reset; cookie’siz → `telegram_verify_state_mismatch`; mos cookie bilan → hash bosqichigacha yetib boradi (`dataCheckLength` hisobiga `state` kirmagani o‘lchandi). `/signup` cross-site → 302. `/auth` va `/b/nur-salon` 200.
- [x] Deploy (`bfb2e56`) va jonli tekshiruv (`https://keta.one`): `/state` same-origin POST → 200, `set-cookie: keta_telegram_state=…; Max-Age=600; HttpOnly; SameSite=Lax; Secure` (production’da `Secure` ham yoziladi) + `cache-control: no-store`; cross-site POST → 403. `/verify` cross-site → 302 `notice=telegram_failed` va ikkala bir martalik cookie `Max-Age=0` bilan tozalanadi; same-origin, cookiesiz so‘rov ham shu 302 bilan qaytadi — bog‘lama tekshiruvi hash’dan oldin ishlaydi. Yuborilgan `auth-BfRqJpKV.js` chunk’ida `/api/auth/telegram/state` chaquvi va `&state=` bor.
- [x] Jonli brauzer tekshiruvi: «Holatım» oqimi buzilmadi — `/b/b226e02bad3c408a` sahifasida bir xil (bosh) nomer bilan 8 qidiruv berildi, hammasi oddiy «Bul nomer menen bron tabılmadı» javobini qaytardi, ya’ni yangi limit (10) haqiqiy mijozni chetga surmaydi. Telegram tugmasi ochilgan `oauth.telegram.org` havolasida `return_to=…&state=<24 bayt>` bor; ruxsat berilmadi, hisobga tegilmadi.
- [ ] Ega boshi: deploy’dan so‘ng Telegram bilan qayta kirish (oyna ochilgan holda) va popup bloklangan holat — bu yo‘lda `state` Telegram `return_to`ni aynan qaytarishiga tayanadi.
- [x] Kuzatish (avvalgi xatti-harakat, bu yamaga tegishli emas): mavjud bo’lmagan slug (`/b/nur-salon`) ommaviy sahifasi abadiy «Júklewde…» holatida qoladi — mijozga hech qanday xabar chiqmaydi. **2026-11-06’enda tuzatildi — quyidagi «#157 yopildi» bo’limi.**

## 2026-11-06 — Parol kirishiga urinishlar cheklandi (brute-force), #56 yopildi
- [x] Kelib chiqishi: pentest #56 — parol tekshiruvida hech qanday limit yo'q edi. Neon Auth'ning o'z cheharasi faqat isolate ichida va bizning chaqiruvlari serverdan ketadi, shuning uchun bir hisobni cheksiz urib bo'lardi.
- [x] `src/lib/rate-limit.server.ts`: avvalgi `public-throttle.server.ts` shu nomga o'tkazildi — endi u faqat ommaviy sahifalarning emas, umumiy primitiv: `limited()` (faqat qaraydi), `registerHit()` (yozadi), `resetHits()` (tozalaydi), `rateLimited()` (qaraydi + yozadi), `callerKey()` (IP bo'lmasa `null`). Hisob jarayon xotirasida — isolate sovuq startda nolga qaytadi, ya'ni bu qatlam arzon skanerlashni sekinlashtiradi, g'oyibon devor emas.
- [x] `src/lib/login-throttle.server.ts` (yangi): 10 daqiqa oynasi, bir emailga 5 xato, bitta IP'ga 10 xato. Uchta qoida:
  - Hisob FAQAT xato parol uchun yuradi. `isCredentialFailure()` 5xx va Neon Auth'ning o'z limiti (429) hamda 403 «invalid origin»ni sanamaydi — aks holda bizning sozlash xatoyimiz (masalan yangi domenni ro'yxatga kiritmaslik) bir soatdan haqiqiy mijozni tashqarida qoldirardi.
  - Email kaliti `trim().toLowerCase()` bilan normalizatlanadi — katta harf/bo'sh joy bilan almashtirish hujumchini to'xtatmaydi.
  - To'g'ri parol faqat email hisobini yuvadi (`resetLoginFailures`), IP hisobi ataylab yuvilmaydi: ofisdan kirgan bitta haqiqiy mijoz skanerlash jarayonini cheksiz «sifrlab» qo'ymasligi kerak.
- [x] Bitta cho'qqi: `auth.server.ts`dagi `verifyPassword()` — vebdagi kirish, Telegram/Google'dan keyingi email qadami (`resolveSessionByPassword`) va bot ichidagi kirish (`authenticateWithoutSession`) hammasi shu yerdan o'tadi. Tarmoq chaqiruvidan OLDIN `loginAllowed()`, xatoda `recordLoginFailure()`, muvaffaqiyatda `resetLoginFailures()`.
- [x] Botda IP kaliti o'chirilgan (`verifyPassword(input, false)`): u yerda so'rov manzili Telegram serverlariniki, bitta IP butun bot mijozlarining hisobini to'ldirib, hammani bloklardi.
- [x] Xato sanamaganligi uchun ofis/kurs jamoasida xavf yo'q: muvaffaqiyatli kirishlar IP hisobiga hech narsa qo'shmaydi — faqat rad etilgan parollar sanaladi.
- [x] Mijozga chiqadigan xabar: «Juda ko'p urinish — 10 daqiqadan so'ng qayta urinib ko'ring.» (`TOO_MANY_ATTEMPTS`). Boshqa tillarga tarjimasi #140 qatorida turadi (u yerda parol qadami umuman yo'q edi).
- [x] Testlar: `login-throttle.test.ts` (17 ta: limit, oynaning yopilishi, kalit normalizatsiyasi, hisoblar ajralishi, `loginAllowed` sanamasligi, yuvish faqat emailga tegishi, 400/401/403/429/5xx/302 matritsasi, `auth.server.ts` manba qotirmalari — qo'riqchi tarmoq chaqiruvidan oldin, botda `false`, `/sign-in/email` endpointi boshqa hech bir faylda takrorlanmaydi), `rate-limit.test.ts` qayta yozildi (`limited`/`registerHit`/`resetHits` ajratma testi + bron limitlari qotirmalari yangi import yo'liga ko'chirildi).
- [x] Tekshiruv: 578 test / 50 fayl (5223 expect), `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
- [x] Deploy (`ca60f32`) va jonli tekshiruv (`https://keta.one/auth`, email maydoni to'ldirilib 8 marta yolg'on parol bosildi):
  - 1–5 urinish: «Email yoki parol xato.» — ya'ni Neon Auth javobi avvalgidek mijozga yetib boradi.
  - 6–8 urinish: «Juda ko'p urinish — 10 daqiqadan so'ng qayta urinib ko'ring.» — chegarasi ishlaydi, rad etilgan urinishlar hisobni uzaytirmaydi.
  - Boshqa email bilan (IP bir xil) 1–2 urinish: yana «Email yoki parol xato.» — demak bitta hisobning jarimasi qo'shni hisobga o'tmaydi, IP limiti (10) esa hali to'lmagan.
  - Prob uchun `throttle-probe-…@keta.one` manzillari ishlatildi — bunday hisob yo'q, shuning uchun bazaga hech qanday yozuv qolmadi, faqat rad javobi olindi.
- [x] Vercel API (`api.vercel.com`) bu mashinadan hali ham javob bermaydi (curl 000) — shuning uchun deploy holati yuqoridagi jonli xatti-harakat bilan tasdiqlandi, CLI bilan emas.

## 2026-11-06 — Ommaviy bron: o'lgan havola endi «Júklewde…» emas, aniq javob (#157 yopildi)
- [x] Kelib chiqishi: yuqoridagi «Kuzatish» bandi — `/b/nur-salon` kabi mavjud bo'lmagan yoki yopilgan slug abadiy yuklanish holatida qolardi. Mijoz Instagram bio/story'dan kelsa, ekranda birorta xabar bo'lmaydi.
- [x] Sabab uchga bo'lindi:
  - Server HTML'ida faqat spinner turardi — HTTP 200 «soft-404», ya'ni Googlebot va JS'siz mijoz hech qachon javobga erisha olmadi.
  - Mijoz tomondagi `useQuery` xatoni 3 marta qayta urinib ko'radi, panel shundan keyina chiqardi — «abadiy» aynan shu sekundlar edi.
  - Panel matni `friendlyError(page.error, …)` orqali serverning O'ZBEKCHA xabarini o'zgartirmasdan chiqarardi — qoraqalpoqcha sahifada chet til matn, ustiga chiqish yo'li ham yo'q.
- [x] `public-booking.functions.ts`: `BookingUnavailable` (xatosimon signal klassi) — slug yo'q/yopilgan endi tizim xatosi emas, sahifaning javobi. `getPublicBookingMeta` shu farqni `{ name, available }` qilib beradi; haqiqiy xato avvalgidek yuqoriga ko'tariladi.
- [x] `b.$slug.tsx`: loader `unavailable`ni server tomonda bilib oladi → `head` faqat shu holatda `robots: "noindex"` qo'shadi → sahifa `page.isPending`dan OLDIN `BookingUnavailableNotice`ni bo'yaydi → `getPublicBookingPage` so'rovi `enabled: !loaderData?.unavailable` bilan umuman ketmaydi (keraksiz 3 urinish bekor qilindi).
- [x] Panelda uchta narsa: mijoz tilidagi «Sahifa topilmadi» + «Bu havola yoki onlayn qabul yopiq bo'lishi mumkin.» (kalitlari en/ru/kaa lug'atlarida avval bor edi, yangi tarjima kerak emas), til almashtirgich va «Bosh sahifaga» havolasi (`Button asChild` + `Link`). Eski `friendlyError(page.error` qatori o'chirildi — ikkala holat bitta tarjima panelga boradi.
- [x] Nega HTTP 404 qilinmadi: TanStack Router 1.170.41'da `statusCode` faqat redirect javoblarida ochiq, SSR route komponenti uchun aniq status qo'yish yo'li yo'q. Shuning uchun xatti-harakat darajasi tanlandi — o'lgan havola qidiruvga chiqmaydi (`noindex`), tirigi chiqadi.
- [x] Testlar: `public-booking-page.test.ts`da «`robots:` umuman bo'lmasin» qotirmasi shartli ko'rinishga o'girdi (bir dona, faqat `unavailable ? { robots: "noindex" } : {}` ichida) va ikkita yangi test qo'shildi — holat serverdan kelishi, panel spinner'dan oldin tekshirilishi, so'rov umukanmasligi, `friendlyError(page.error` qaytmasligi; hamda uchta lug'atda panel kalitlarining borligi.
- [x] Tekshiruv: 580 test / 50 fayl (5239 expect), `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
- [x] Deploy (`b8495ed`) va jonli tekshiruv (`https://keta.one`):
  - Pushdan OLDIN holat: `/b/nur-salon` → HTTP 200, HTML'da faqat spinner, `noindex` yo'q.
  - Pushdan KEYIN: `/b/nur-salon` → HTML'da «Bet tabılmadı / Bul silteme qáteli yaki onlayn qabıllaw jabıq. / Bas betke» va `<meta name="robots" content="noindex">`, spinner yo'q (7520 bayt, ya'ni panel bo'yalgan holda qaytadi).
  - Brauzer: birinchi kadrdayoq panel, 4 soniyadan keyin ham o'sha (spinner ga qaytmaydi); «Bas betke» tugmasi `/`ga havola; til almashtirilganda panel o'zbekcha bo'yaldi («Sahifa topilmadi / Bu havola yoki onlayn qabul yopiq bo'lishi mumkin. / Bosh sahifaga») — tekshiruvdan keyin brauzerdagi til kaliti asl holiga qaytarildi.
  - Regressiya: tirik `/b/0816580fb4d94b51`da `noindex` YO'Q, sarlavha o'zgarishsiz («Salon — onlayn jazılıw»), forma gidratsiyalandi — xizmat, 09:00–20:00 ish vaqti va 18:30/19:00 bo'sh vaqtlar chiqdi.
- [ ] Qolgan (bu yamaga kirmaydi): tirik havolaning SSR HTML'ida ham faqat spinner turadi — xizmat ro'yxati mijoz `getPublicBookingPage`dan keyin ko'rinadi, shuning uchun Googlebot forma matnini hali ham o'qiy olmaydi. Yechim loader'ga sahifa ma'lumotini ham olish (bir qadam), lekin u bron oqimiga tegadi.

## 2026-11-07 — Google'da bitta sahifa: SEO holati o'qildi va favicon.ico to'ldirildi
- [x] Kelib chiqishi: `site:keta.one` so'rovida faqat bosh sahifa chiqdi, ikonka o'rnida shar tasmasi, description'da esa `keta.comp.dev` so'zi ko'rindi.
- [x] `keta.comp.dev` xavfsiz: bu eski domen emas, footer va JSON-LD'dagi support email'imiz (`keta.comp.dev@gmail.com`, `src/lib/seo.ts`). Canonical, `og:url`, title va description hammasi `https://keta.one`da — texnik jihatdan bosh sahifa to'g'ri.
- [x] Indeksda bitta sahifa qolishining sabablari (o'qib aniqlandi): sitemap'da 30 URL (bosh sahifa + 29 ta `/b/`), robots.txt to'g'ri, lekin GSC'da sayt tasdiqlanmagan va sitemap yuborilmagan (#113); `/b/` sahifalarining SSR HTML'ida faqat spinner turadi (JS'siz Googlebot bo'sh varaq ko'radi); bosh sahifadan `/b/`ga ichki havola umuman yo'q; bu sahifalar avval `noindex` bo'lgan — Google'da eski holit turishi mumkin.
- [x] Ikonka: `/favicon.png` (256×256) bor va `<link rel="icon">` to'g'ri e'lon qilingan edi, lekin `/favicon.ico` 404 qaytarardi — Google avval aynan shu manzilni urib ko'radi. `public/favicon.ico` qo'shildi: 16/24/32/48/64 px, PNG-tibitli kadrlar, 8.8 KB (sharp'da `.ico` chiqishi yo'q, konteyner qo'lda yig'ildi).
- [x] Deploy (`c413e39`) va jonli tekshiruv: `/favicon.ico` → HTTP 200, `image/vnd.microsoft.icon`, baytlari lokal fayl bilan sha256 bo'yicha bir xil; Chrome faylni ochdi (64×64 kadr tanlandi). Sahifadagi `<link rel="icon">` PNG'da qoldi — sifat yuqoriroq, Google esa endi `.ico`ni ham oladi.
- [ ] Google tomondagi kechikish: SERP ikonkasi va `/b/` sahifalarining chiqishi Google'ning o'z qayta izlash jadvaliga bog'liq — tezlashtirish uchun GSC'da sayt tasdiqlanib sitemap yuboriladi va bir necha sahifa «Request indexing» qilinadi (#113, eganing kliklari).

## 2026-11-07 — Avans yig'ish: mijoz to'laydi, skrinshot Telegram'ga FOTO bo'lib boradi (bayroq O'CHIQ)
- [x] Kelib chiqishi: bron yaratilganda joy band bo'ladi (`status:"new"` ∈ `BOOKED_STATUSES`), lekin avansni kim to'lagani hech qayerda yozilmaydi — usta «kelmaydigan» mijozga ish joyini bo'sh turib beradi. Egasi telefonda pulni o'zi so'raydi, dalilni qo'lda yig'adi.
- [x] Tanlangan oqim: mijoz o'zi o'tkazadi (karta raqami yoki to'lov havolasi — ikkalasi ham saytda sozlanadi, havola ustuvor), skrinshotni yuklaydi, rasm biznes egasining Telegram'iga `sendPhoto` bilan FOTO bo'lib boradi va ostida allaqachon ishlaydigan «✅ Tasdiq / ❌ Bekor» tugmalari turadi. Tasdiq — eski RBAC-himoyalangan yo'l (appt:confirm), shuning uchun pul yozuvi, holat va slot butunligi o'zgarmaydi.
- [x] `src/lib/deposit-collection.server.ts` — sof qatlam (faqat `node:crypto`): `normalizeDepositCollection` (ustun bo'lmasa = O'CHIQ), `cleanDepositLink` (faqat http(s), `javascript:` rad), `issueReceiptToken`/`hashReceiptToken`/`receiptTokenMatches` (18 bayt, bazada faqat sha256 hashi, `timingSafeEqual`), `checkReceiptFile` (content-type + magik baytlar + 2 MB), `receiptPath` (biznes UUID'i bilan boshlanadi — `crm_attachments` tenant chegarasi), `read/withReceipt*` (jsonb `appointments.data`), `depositPaymentInfo` (bayroq o'chiq yoki manzil bo'lmasa `null`).
- [x] `public-booking.functions.ts`: bron yaratilgandan KEYIN `attachDepositToken` — xato bo'lsa `null`, ya'ni avans hech qachon bronni buzmaydi; `uploadDepositReceipt` (sessiyasiz) — token holatdan OLDIN tekshiriladi, begona `id` ham xuddi «kalit eskirgan» javobini oladi, broniga 5 / IP'ga 20 urinish, fayl qayta tekshiriladi, Telegram xatosi yutiladi; `saveDepositCollection` — `can(role,"members.manage")` va yoqishda kamida bitta manzil shart.
- [x] `telegram-report.server.ts`: `sendPhoto` (multipart, `sendDocument` andozasi bo'yicha); `telegram-appointments.server.ts`: `bookingTargets`/`appointmentButtons`/`formatBookingTime` ajratildi, shuning uchun bron kartochkasi va skrinshot BIR XIL manzil ro'yxati va BIR XIL tugmalar bilan boradi.
- [x] UI: `/b/<slug>` sahifasida «1-qadam: Avansni to'lang» + «2-qadam: skrinshot» (havola tugmasi, karta raqami + «Nusxalash», fayl tanlagich); Sozlamalarda «Mijoz avansni o'zi to'lab, skrinshotini yuborsin» tugmasi, karta va havola maydonlari; Qabul jadvalida «Chek» tugmasi — skrinshot imzoLangan (600 soniya) manzildan ochiladi, serverda esa `appointments.manage` ro'yxatidan o'tadi.
- [x] Eski foydalanuvchiga ziyon yo'qligi (uch qatlam): (1) `business_settings.deposit_enabled` yo'q yoki `false` = butun qadam ko'rinmaydi; (2) Sozlamalardagi tugma `depositReady` — ya'ni ustun bazada paydo bo'lguniga qadar — yashirin; (3) bron javobida `deposit: null` bo'lsa sahifa avvalgidek yopiladi. Shuning uchun SQL bilan kodning qaysi biri oldin tushishi farq qilmaydi.
- [x] qoraqalpoqcha: 19 yangi kalit en/ru/kaa lug'atlarida, kaa matni haqiqiy qoraqalpoqcha («Tólem siltemesi», «Karta nomeri», «Suraw tańlaw»).
- [x] Testlar: `deposit-collection.test.ts` (14 ta — bayroq o'chiq o'qilishi, kalit hashi, magik baytlar, hajm, jsonb buzilmasligi) va `deposit-collection-wiring.test.ts` (10 ta qotirma — tugma `depositReady` ostida, token holatdan oldin, kalitsiz begona `id` tekshirib bo'lmaydi, `crm_attachments` chegarasi, xavfsiz imzoLangan URL, Telegram xatosi yutilishi, RBAC, kaa lug'ati). `server-fn-guards.test.ts` ochiq yozuv ro'yxatiga `uploadDepositReceipt` qo'shildi (token + ikki rate limit bilan ochiq sahifa amali).
- [x] Darvozalar: 604 test / 52 fayl (5358 expect) muvaffaqiyatli, `tsc --noEmit` toza, `vite build` muvaffaqiyatli.
- [ ] Ega tomonida: Neon'ga paste-ready DDL (#158) — `ALTER TABLE public.business_settings ADD COLUMN IF NOT EXISTS deposit_enabled boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS deposit_card text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS deposit_link text NOT NULL DEFAULT '';` (bizning xohishimiz bo'yicha bajarilmaydi).
- [ ] Keyin: bayroqni bitta biznesda yoqib, to'lov → skrinshot → Telegram foto → «Tasdiq» → depozit yozuvi oqimini jonli klik-test bilan tekshirish.
