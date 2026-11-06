// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test, describe } from "bun:test";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  authDateIsFresh,
  clearLoginStateCookieHeader,
  clearPendingCookieHeader,
  createPending,
  dataCheckString,
  describeRejection,
  loginStateCookieHeader,
  loginStateMatches,
  newLoginState,
  openPending,
  pendingCookieHeader,
  sealPending,
  telegramLoginSecrets,
  verifyTelegramAuthData,
  verifyTelegramAuthDataDetailed,
} from "./telegram-login.server";
import {
  parseTgAuthResult,
  telegramDataFields,
  telegramUserFromMessage,
  TELEGRAM_OAUTH_ORIGIN,
} from "./telegram-login.browser";

const BOT_TOKEN = "123456789:AAExampleTokenForTestVectors";

/** Telegram hujjatidagi formula — test maxsus yozadi, ish kodiga tayanmaydi. */
function sign(fields: Record<string, string>, botToken = BOT_TOKEN): Record<string, string> {
  const secret = createHash("sha256").update(botToken, "utf8").digest();
  const body = Object.keys(fields)
    .filter(
      (key) => key !== "hash" && key !== "next" && key !== "return_url" && key !== "state",
    )
    .sort()
    .map((key) => `${key}=${fields[key]}`)
    .join("\n");
  return { ...fields, hash: createHmac("sha256", secret).update(body, "utf8").digest("hex") };
}

const nowSeconds = () => Math.floor(Date.now() / 1000);

function validPayload(extra: Record<string, string> = {}) {
  return sign({
    auth_date: String(nowSeconds()),
    first_name: "Nursultan",
    id: "1234567890",
    username: "nursultan",
    ...extra,
  });
}

describe("widget hash tekshiruvi", () => {
  test("data_check_string maydonlarni alifbo tartibida va `hash`/`next`/`return_url`/`state` siz biriktiradi", () => {
    expect(
      dataCheckString({
        username: "nursultan",
        auth_date: "1700000000",
        first_name: "Nursultan",
        id: "123",
        hash: "bog'liq emas",
        next: "/dashboard",
        return_url: "https://www.keta.one/auth",
        // Biz qo'shgan bog'lama kaliti — Telegram uni imzolagan to'plamda yo'q.
        state: "kirish-niyati-kaliti",
      }),
    ).toBe("auth_date=1700000000\nfirst_name=Nursultan\nid=123\nusername=nursultan");
  });

  test("imzolangan javob qabul qilinadi", () => {
    const identity = verifyTelegramAuthData(validPayload(), BOT_TOKEN);
    expect(identity).not.toBeNull();
    expect(identity?.telegramId).toBe("1234567890");
    expect(identity?.name).toBe("Nursultan");
    expect(identity?.username).toBe("nursultan");
  });

  test("biz qo'shgan `next` maydoni tekshiruvni buzmaydi", () => {
    const payload = { ...validPayload(), next: "/dashboard" };
    expect(verifyTelegramAuthData(payload, BOT_TOKEN)).not.toBeNull();
  });

  test("ruxat sahifasi qaytaradigan `return_url` imzoga kirmaydi", () => {
    // `oauth.telegram.org` javobga `return_url`ni qo'shadi; u imzolangan
    // to'plamda YO'Q — kiritib yuborsak hash hamisha yonadi.
    const payload = { ...validPayload(), return_url: "https://www.keta.one/auth?mode=login" };
    expect(verifyTelegramAuthData(payload, BOT_TOKEN)).not.toBeNull();
  });

  test("biz qo'shgan `state` bog'lama kaliti tekshiruvni buzmaydi", () => {
    // `state` Telegram yubormaydi — uni biz qo'shamiz. Imzolangan to'plamga
    // kirsа har bir kirish yonardi, shuning uchun u ham `next` kabi tashqarida.
    const payload = { ...validPayload(), state: "kirish-niyati-kaliti" };
    expect(verifyTelegramAuthData(payload, BOT_TOKEN)).not.toBeNull();
  });

  test("matn o'zgartirilgan javob rad etiladi", () => {
    const payload = validPayload();
    expect(verifyTelegramAuthData({ ...payload, id: "9999999999" }, BOT_TOKEN)).toBeNull();
    expect(
      verifyTelegramAuthData({ ...payload, first_name: "Soxta" }, BOT_TOKEN),
    ).toBeNull();
  });

  test("boshqa bot tokeni bilan imzolangan javob rad etiladi", () => {
    expect(verifyTelegramAuthData(validPayload(), "123:AAIkalaToken")).toBeNull();
  });

  test("`hash` yoki `id` bo'lmasa javob rad etiladi", () => {
    const payload = validPayload();
    const withoutHash = { ...payload };
    delete withoutHash["hash"];
    expect(verifyTelegramAuthData(withoutHash, BOT_TOKEN)).toBeNull();
    expect(verifyTelegramAuthData({ ...payload, id: "" }, BOT_TOKEN)).toBeNull();
    expect(verifyTelegramAuthData({ ...payload, id: "1 or 1=1" }, BOT_TOKEN)).toBeNull();
  });

  test("ismlar bir biriktirilib, login talab qilinmaydi", () => {
    const identity = verifyTelegramAuthData(
      validPayload({ last_name: "Xalmuratov", photo_url: "https://t.me/i/userpic/320/x.jpg" }),
      BOT_TOKEN,
    );
    expect(identity?.name).toBe("Nursultan Xalmuratov");
    expect(identity?.username).toBe("nursultan");

    const noLogin = verifyTelegramAuthData(
      sign({ auth_date: String(nowSeconds()), first_name: "Nursultan", id: "1234567890" }),
      BOT_TOKEN,
    );
    expect(noLogin?.username).toBeNull();
    expect(noLogin?.name).toBe("Nursultan");
  });
});

describe("auth_date muddati", () => {
  test("endigina imzolangan javob yangi", () => {
    expect(authDateIsFresh(String(nowSeconds()), nowSeconds())).toBe(true);
  });

  test("15 daqiqadan eskirgan javob rad etiladi", () => {
    expect(authDateIsFresh(String(nowSeconds() - 16 * 60), nowSeconds())).toBe(false);
  });

  test("soat oldin boragan javob ham rad etiladi", () => {
    expect(authDateIsFresh(String(nowSeconds() + 3600), nowSeconds())).toBe(false);
  });

  test("son bo'lmagan `auth_date` qabul qilinmaydi", () => {
    expect(authDateIsFresh("", nowSeconds())).toBe(false);
    expect(authDateIsFresh("abc", nowSeconds())).toBe(false);
    expect(authDateIsFresh("1.5", nowSeconds())).toBe(false);
  });

  test("eskirgan payload imzo to'g'ri bo'lsa ham kirisha olmaydi", () => {
    const stale = sign({
      auth_date: String(nowSeconds() - 20 * 60),
      first_name: "Nursultan",
      id: "1234567890",
    });
    expect(verifyTelegramAuthData(stale, BOT_TOKEN)).toBeNull();
  });
});

describe("rad etish sababi (jonli log uchun)", () => {
  test("har bir bo'g'in o'z sababi bilan qaytadi", () => {
    expect(verifyTelegramAuthDataDetailed(validPayload(), BOT_TOKEN).rejection).toBeNull();
    expect(verifyTelegramAuthDataDetailed(validPayload(), "123:AAIkalaToken").rejection).toBe(
      "hash_mismatch",
    );
    const noHash = { ...validPayload(), hash: "" };
    expect(verifyTelegramAuthDataDetailed(noHash, BOT_TOKEN).rejection).toBe("no_hash");
    expect(verifyTelegramAuthDataDetailed({ ...validPayload(), id: "a or 1" }, BOT_TOKEN).rejection).toBe(
      "bad_id",
    );
    const stale = sign({
      auth_date: String(nowSeconds() - 20 * 60),
      first_name: "Nursultan",
      id: "1234567890",
    });
    expect(verifyTelegramAuthDataDetailed(stale, BOT_TOKEN).rejection).toBe("stale");
  });

  test("xulosa qiymatlarni ochib bermaydi", () => {
    const summary = describeRejection(
      { ...validPayload(), hash: "0".repeat(64) },
      "hash_mismatch",
    );
    expect(summary).toContain("hash_mismatch");
    expect(summary).not.toContain("Nursultan");
    expect(summary).not.toContain("1234567890");
    expect(summary).not.toContain("nursultan");
    expect(summary).not.toContain("0".repeat(64));
  });
});

describe("email qadami cookie'si", () => {
  const key = () => randomBytes(32);

  test("shifrlangan holat qaytadi", () => {
    const secret = key();
    const pending = createPending(
      { telegramId: "1234567890", name: "Nursultan", username: "nursultan" },
      "/dashboard",
    );
    const opened = openPending(secret, sealPending(secret, pending));
    expect(opened?.telegramId).toBe("1234567890");
    expect(opened?.name).toBe("Nursultan");
    expect(opened?.next).toBe("/dashboard");
  });

  test("boshqa kalit, buzilgan matn va muddati o'tgan holat qabul qilinmaydi", () => {
    const secret = key();
    const pending = createPending(
      { telegramId: "1234567890", name: null, username: null },
      "/dashboard",
    );
    expect(openPending(key(), sealPending(secret, pending))).toBeNull();
    expect(openPending(secret, "shifr-emas")).toBeNull();
    expect(openPending(secret, undefined)).toBeNull();
    expect(openPending(secret, sealPending(secret, { ...pending, expiresAt: Date.now() - 1 }))).toBeNull();
    expect(
      openPending(secret, sealPending(secret, { ...pending, telegramId: "1 or 1=1" })),
    ).toBeNull();
  });

  test("cookie HttpOnly, SameSite=Lax va Secure bilan yoziladi", () => {
    const https = pendingCookieHeader("abc", true);
    expect(https).toContain("HttpOnly");
    expect(https).toContain("SameSite=Lax");
    expect(https).toContain("Secure");
    expect(https).toContain("Max-Age=600");
    expect(pendingCookieHeader("abc", false)).not.toContain("Secure");
    expect(clearPendingCookieHeader(true)).toContain("Max-Age=0");
  });
});

describe("kirish niyatining bog'lamasi (login CSRF)", () => {
  const requestWith = (cookie: string) =>
    new Request("https://keta.one/api/auth/telegram/verify", { headers: { cookie } });

  test("har bosishda yangi, uzun kalit", () => {
    const first = newLoginState();
    expect(first).not.toBe(newLoginState());
    expect(first.length).toBeGreaterThanOrEqual(32);
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  test("cookie HttpOnly, SameSite=Lax va bir martalik", () => {
    const https = loginStateCookieHeader("abc", true);
    expect(https).toContain("keta_telegram_state=abc");
    expect(https).toContain("HttpOnly");
    expect(https).toContain("SameSite=Lax");
    expect(https).toContain("Secure");
    expect(https).toContain("Max-Age=600");
    expect(loginStateCookieHeader("abc", false)).not.toContain("Secure");
    expect(clearLoginStateCookieHeader(true)).toContain("Max-Age=0");
  });

  test("jismdagi kalit cookie'dagiga teng bo'lsa qabul", () => {
    const state = newLoginState();
    expect(loginStateMatches(requestWith(`keta_telegram_state=${state}`), state)).toBe(true);
    // Boshqa brauzerning kaliti, cookie yo'qligi, bo'sh qator va qisqa qiymat —
    // barchasi rad. Shu bilan tashqaridan o'g'irlangan javob tanilmaydi.
    expect(loginStateMatches(requestWith(`keta_telegram_state=${state}`), newLoginState())).toBe(
      false,
    );
    expect(loginStateMatches(requestWith("theme=dark"), state)).toBe(false);
    expect(loginStateMatches(requestWith(`keta_telegram_state=${state}`), "")).toBe(false);
    expect(loginStateMatches(requestWith(`keta_telegram_state=${state}`), undefined)).toBe(false);
    expect(loginStateMatches(requestWith("keta_telegram_state=qisqa"), "qisqa")).toBe(false);
    // Boshqa cookie nomiga yozilgan qiymat ishlamaydi.
    expect(loginStateMatches(requestWith(`keta_telegram_pending=${state}`), state)).toBe(false);
  });
});

describe("kirish route'lari xavfsizlik bo'g'inlari", () => {
  const route = (path: string) =>
    readFileSync(fileURLToPath(new URL(`../routes/api/auth/telegram/${path}`, import.meta.url)), "utf8");
  const verify = route("verify.ts");
  const signup = route("signup.ts");
  const state = route("state.ts");

  test("tashqi saytdan kelgan POST'lar qabul qilinmaydi", () => {
    expect(verify).toContain("crossSiteFormPost(request)");
    expect(signup).toContain("crossSiteFormPost(request)");
    expect(state).toContain("crossSiteFormPost(request)");
  });

  test("ruxat javobi kirish niyatiga bog'langan va kalit bir marta ishlatiladi", () => {
    expect(verify).toContain('telegram.loginStateMatches(request, fields["state"])');
    expect(verify).toContain("clearLoginStateCookieHeader(secure)");
    // Bog'lama tekshiruvi imzodan OLDIN: arzon tekshiruv avval ishlaydi.
    expect(verify.indexOf("loginStateMatches")).toBeLessThan(
      verify.indexOf("verifyTelegramAuthDataDetailed"),
    );
  });

  test("kalit faqat POST bilan va sozlangan bot uchun beriladi", () => {
    expect(state).toContain("POST: async ({ request })");
    expect(state).not.toContain("GET:");
    expect(state).toContain("telegram.telegramLoginSecrets()");
    expect(state).toContain("loginStateCookieHeader(state, requestSecure(request))");
    // Javob keshlanmasin — kalit brauzerda qolishi kerak.
    expect(state).toContain('"Cache-Control": "no-store"');
  });

  test("rad etish sabablari qiymat ochmaydi", () => {
    expect(verify).toContain('console.error("telegram_verify_state_mismatch")');
    // Log faqat sabab nomini yozadi: POST maydonlarining qiymati qatorga
    // qo'shilmaydi (sessiya kaliti va telefon raqami logka tushmasin).
    expect(verify).not.toContain("${fields[");
  });
});

describe("kalitlar va konfiguratsiya", () => {
  test("TELEGRAM_BOT_TOKEN bo'lmasa imkoniyat o'chiq", () => {
    const saved = process.env["TELEGRAM_BOT_TOKEN"];
    delete process.env["TELEGRAM_BOT_TOKEN"];
    expect(telegramLoginSecrets()).toBeNull();

    process.env["TELEGRAM_BOT_TOKEN"] = BOT_TOKEN;
    expect(telegramLoginSecrets()?.botToken).toBe(BOT_TOKEN);

    if (saved === undefined) delete process.env["TELEGRAM_BOT_TOKEN"];
    else process.env["TELEGRAM_BOT_TOKEN"] = saved;
  });

  test("shifr kaliti token'ning o'zi emas, lekin barqaror chiqadi", () => {
    const saved = process.env["TELEGRAM_BOT_TOKEN"];
    process.env["TELEGRAM_BOT_TOKEN"] = BOT_TOKEN;
    const first = telegramLoginSecrets();
    const second = telegramLoginSecrets();
    expect(first?.linkKey.length).toBe(32);
    expect(first?.linkKey.toString("hex")).not.toBe(
      createHash("sha256").update(BOT_TOKEN, "utf8").digest("hex"),
    );
    expect(second?.linkKey.toString("hex")).toBe(first?.linkKey.toString("hex"));

    process.env["TELEGRAM_BOT_TOKEN"] = "999:AAIkalaToken";
    expect(telegramLoginSecrets()?.linkKey.toString("hex")).not.toBe(
      first?.linkKey.toString("hex"),
    );

    if (saved === undefined) delete process.env["TELEGRAM_BOT_TOKEN"];
    else process.env["TELEGRAM_BOT_TOKEN"] = saved;
  });

  test("hisob ochish va qayta kirish parol oqimi orqali — o'z sessiyamizni yasamaymiz", () => {
    const source = readFileSync(
      fileURLToPath(new URL("./telegram-login.server.ts", import.meta.url)),
      "utf8",
    );
    expect(source).toContain("createSessionBySignUp");
    expect(source).toContain("resolveSessionByPassword");
    expect(source).not.toMatch(/keta_session/);
  });
});

describe("telegram_identities jadvali tenant ma'lumoti emas", () => {
  const migration = readFileSync(
    fileURLToPath(
      new URL("../../supabase/migrations/20261105170000_telegram_identities.sql", import.meta.url),
    ),
    "utf8",
  );

  test("RLS yoqilgan, app_user'ga huquq yo'q", () => {
    expect(migration).toContain("ALTER TABLE public.telegram_identities ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain("REVOKE ALL ON public.telegram_identities FROM PUBLIC");
    expect(migration).not.toContain("TO app_user");
    expect(migration).toContain('REFERENCES neon_auth."user"(id) ON DELETE CASCADE');
  });

  test("Neon sxemasida ham bir xil qator bor", () => {
    const neon = readFileSync(
      fileURLToPath(new URL("../../neon/0001_neon_schema.sql", import.meta.url)),
      "utf8",
    );
    expect(neon).toContain("CREATE TABLE IF NOT EXISTS public.telegram_identities");
    expect(neon).toContain("GRANT ALL ON public.telegram_identities TO app_service");
  });
});

describe("/auth sahifasidagi Telegram tugmasi", () => {
  const page = readFileSync(fileURLToPath(new URL("../routes/auth.tsx", import.meta.url)), "utf8");

  test("tugma Google'dan keyin va faqat bot nomi + ID bo'lsa ko'rinadi", () => {
    expect(page.indexOf("<GoogleMark />")).toBeLessThan(page.indexOf("<TelegramLoginButton"));
    expect(page).toContain("{telegramBot && (");
    // Ruxat sahifasi raqamli ID'ni so'raydi — u `getMe`dan keladi, env'dan emas.
    expect(page).toContain("botId={telegramBot.botId}");
    expect(page).toContain("const botId = providers.telegramBotId");
  });

  test("bosilganda Telegram'ning o'z ruxat sahifasiga o'tamiz", () => {
    expect(page).toContain("https://oauth.telegram.org/auth?bot_id=");
    expect(page).toContain("&origin=");
    expect(page).toContain("&return_to=");
    // Ruxat sahifasi faqat Telegram tillarini biladi — qaraqalpaqcha o'zbekchaga qaytadi.
    expect(page).toContain('lang=${TELEGRAM_LANG[lang]}');
    expect(page).toContain('{ uz: "uz", kaa: "uz", ru: "ru", en: "en" }');
    // Telefon+kode qadami «Bekor qilish»da window.close() qiladi — shuning uchun
    // ruxat ALOHIDA oynada: bizning sayt ko'rinib turadi, qaytish joyi saqlanadi.
    expect(page).toContain("window.open(");
    expect(page).toContain("`telegram_oauth_bot${botId}`");
    // Popup bloklansa — butun sahifa bilan o'tamiz (`#tgAuthResult` yo'li ishlaydi).
    expect(page).toContain("window.location.assign(url)");
  });

  test("oyna ochilishidan oldin kirish niyati kaliti olinadi", () => {
    // Kalitsiz POST server tomonida rad etiladi, shuning uchun kalit olinmasa
    // oyna umumin ochilmaydi — mijoz darhol xabarni ko'radi.
    expect(page).toContain('fetch("/api/auth/telegram/state"');
    expect(page).toContain("const state = await requestLoginState()");
    expect(page).toContain("if (!state) {");
    // Kalit ruxat sahifasiga qaytish manzilining ichida ketadi...
    expect(page).toContain("&state=${encodeURIComponent(state)}");
    // ... va hash orqali qaytgan sahifa uni manzildan o'qiydi.
    expect(page).toContain("loginState={loginState}");
    expect(page).toContain('if (typeof state === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(state))');
  });

  test("oyna javobni qaytara olishi uchun `window.opener` saqlanadi", () => {
    // `window.opener`ni o'chiradigan havola javobni yo'q qiladi: oyna jimgina
    // yopiladi va bizning `/verify`ga hech qanday POST bormaydi.
    expect(page).not.toContain('rel="noopener"');
    expect(page).not.toContain('target="_blank"');
  });

  test("javob uch yo'l bilan kelishi mumkin — uchalini ham olamiz", () => {
    // 1) `message` event'i dinlangan (javobning o'zi `telegram-login.browser.ts`da).
    expect(page).toContain('window.addEventListener("message", onMessage)');
    expect(page).toContain("telegramUserFromMessage(event.origin, event.data)");
    // 2) Zaxira so'rov: widget'ning o'zi ham shu yo'ldan oladi (cookie bilan).
    expect(page).toContain("${TELEGRAM_OAUTH_ORIGIN}/auth/get");
    expect(page).toContain('credentials: "include"');
    expect(page).toContain("body: `bot_id=${encodeURIComponent(String(botId))}");
    expect(page).toContain("telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, result.user)");
    // 3) Oyna yopilishi kuzatiladi; javob bir marta yuborilsa takror bo'lmaydi.
    expect(page).toContain("if (!popup.closed) return;");
    expect(page).toContain("if (postedRef.current) return;");
  });

  test("rasmiy iframe widget'iga qaytmaymiz — matnni o'zimiz beramiz", () => {
    expect(page).not.toContain("telegram.org/js/telegram-widget");
    expect(page).not.toContain("<iframe");
    expect(page).toContain("{label}");
    expect(page).toContain('t("Telegram bilan kirish")');
  });

  test("ruxatdan qaytgan javob yashirin form orqali POST bo'ladi", () => {
    expect(page).toContain('form.action = "/api/auth/telegram/verify"');
    expect(page).toContain('form.enctype = "application/x-www-form-urlencoded"');
    expect(page).toContain('addField("hash", String(user["hash"] ?? ""))');
    // Hash butun to'plam ustidan hisoblanadi: qaysi maydon kelgan bo'lsa, shu
    // yuboriladi — ro'yxatni biz qat'iy belgilamaymiz.
    expect(page).toContain("telegramDataFields(user)");
    expect(page).toContain('addField("next", next)');
    expect(page).toContain('addField("state", stateRef.current)');
  });

  test("email qadami server endpointiga POST bo'ladi", () => {
    expect(page).toContain('action="/api/auth/telegram/signup"');
    expect(page).toContain('name="email"');
  });
});

describe("brauzerdagi javobni o'qish (telegram-login.browser)", () => {
  const signed = (extra: Record<string, string> = {}) => ({
    auth_date: String(Math.floor(Date.now() / 1000)),
    first_name: "Nursultan",
    id: "1234567890",
    username: "nursultan",
    hash: "a1b2c3",
    ...extra,
  });

  const b64url = (value: unknown) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

  test("`#tgAuthResult=<base64url JSON>` yechiladi", () => {
    expect(parseTgAuthResult(`#tgAuthResult=${b64url(signed())}`)?.id).toBe("1234567890");
    expect(parseTgAuthResult("?tgAuthResult=" + b64url(signed()))).not.toBeNull();
    expect(parseTgAuthResult("#mode=login")).toBeNull();
    expect(parseTgAuthResult("#tgAuthResult=!!!")).toBeNull();
  });

  test("maydonlar ro'yxati imzoga kirmaydigan to'rttasini tushirib qoldiradi", () => {
    const fields = Object.fromEntries(
      telegramDataFields({
        ...signed(),
        next: "/dashboard",
        return_url: "https://x/y",
        state: "kalit",
        "bad key": "1",
        photo_url: null,
      }),
    );
    expect(Object.keys(fields).sort()).toEqual(
      ["auth_date", "first_name", "id", "username"].sort(),
    );
    expect(fields["id"]).toBe("1234567890");
  });

  test("widget'ning `{event: 'auth_result', result: {...}}` javobi qabul qilinadi", () => {
    // Rasmiy `telegram-widget.js` shu ko'rinishni yuboradi (manba o'qildi).
    const wrapped = { event: "auth_result", result: signed() };
    expect(telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, JSON.stringify(wrapped))?.id).toBe(
      "1234567890",
    );
    expect(telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, wrapped)?.id).toBe("1234567890");
    // Oyna `tgAuthResult=...` satrini ham, boshqa qoplarni ham yuborishi mumkin.
    expect(
      telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, { data: `tgAuthResult=${b64url(signed())}` })
        ?.id,
    ).toBe("1234567890");
    expect(telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, { user: signed() })?.hash).toBe("a1b2c3");
    // To'g'ridan-to'g'ri imzolangan to'plam (`/auth/get` javobidagi `user`).
    expect(telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, signed())?.username).toBe("nursultan");
  });

  test("manzil Telegramniki bo'lmasa yoki imzolanmagan bo'lsa javob olinmaydi", () => {
    const wrapped = { event: "auth_result", result: signed() };
    expect(telegramUserFromMessage("https://keta.one", wrapped)).toBeNull();
    expect(telegramUserFromMessage("https://evil.example", JSON.stringify(wrapped))).toBeNull();
    expect(telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, { event: "auth_result", result: { id: "1" } }))
      .toBeNull();
    expect(telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, { result: "matn-emas" })).toBeNull();
    expect(telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, null)).toBeNull();
  });

  test("qoplar bir necha bor bo'lsa ham imzolangan to'plam topiladi", () => {
    expect(
      telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, { result: { data: { user: signed() } } })?.id,
    ).toBe("1234567890");
    // ... lekin cheksiz chuqurlikka tushilmaydi: shu darajadan ortiqdagi qoplarda
    // javob qidirilmaydi (zararli yoki buzilgan payload'dan himoya).
    expect(
      telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, { result: { data: { extra: { user: signed() } } } }),
    ).toBeNull();
  });

  test("javob hash'da qoladi — ikkinchi bosishda takroriy POST bo'lmasligi kerak", () => {
    const page = readFileSync(fileURLToPath(new URL("../routes/auth.tsx", import.meta.url)), "utf8");
    expect(page).toContain("postedRef.current = true");
  });
});
