// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test, describe } from "bun:test";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  authDateIsFresh,
  clearPendingCookieHeader,
  createPending,
  dataCheckString,
  describeRejection,
  openPending,
  pendingCookieHeader,
  sealPending,
  telegramLoginSecrets,
  verifyTelegramAuthData,
  verifyTelegramAuthDataDetailed,
} from "./telegram-login.server";

const BOT_TOKEN = "123456789:AAExampleTokenForTestVectors";

/** Telegram hujjatidagi formula — test maxsus yozadi, ish kodiga tayanmaydi. */
function sign(fields: Record<string, string>, botToken = BOT_TOKEN): Record<string, string> {
  const secret = createHash("sha256").update(botToken, "utf8").digest();
  const body = Object.keys(fields)
    .filter((key) => key !== "hash" && key !== "next" && key !== "return_url")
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
  test("data_check_string maydonlarni alifbo tartibida va `hash`/`next`/`return_url` siz biriktiradi", () => {
    expect(
      dataCheckString({
        username: "nursultan",
        auth_date: "1700000000",
        first_name: "Nursultan",
        id: "123",
        hash: "bog'liq emas",
        next: "/dashboard",
        return_url: "https://www.keta.one/auth",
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
    expect(page).toContain("window.location.assign(consentUrl)");
  });

  test("oyna javobni qaytara olishi uchun `window.opener` saqlanadi", () => {
    // `window.opener`ni o'chiradigan havola javobni yo'q qiladi: oyna jimgina
    // yopiladi va bizning `/verify`ga hech qanday POST bormaydi.
    expect(page).not.toContain('rel="noopener"');
    expect(page).not.toContain('target="_blank"');
  });

  test("javob uch yo'l bilan kelishi mumkin — uchalini ham olamiz", () => {
    // 1) `message` event'i: faqat Telegram'ning ruxat manzilidan qabul qilinadi.
    expect(page).toContain('if (origin !== TELEGRAM_OAUTH_ORIGIN) return null');
    expect(page).toContain('window.addEventListener("message", onMessage)');
    // Widget yuboradigan `{event: "auth_result", result: {...}` ko'rinishi.
    expect(page).toContain('for (const key of ["data", "authData", "user", "result"])');
    // Faqat imzolangan to'plam qabul qilinadi.
    expect(page).toContain('typeof user["hash"] === "string"');
    // 2) Zaxira so'rov: widget'ning o'zi ham shu yo'ldan oladi (cookie bilan).
    expect(page).toContain("${TELEGRAM_OAUTH_ORIGIN}/auth/get");
    expect(page).toContain('credentials: "include"');
    expect(page).toContain("body: `bot_id=${encodeURIComponent(String(botId))}");
    // 3) Oyna yopilishi kuzatiladi va uning ID'ga bog'liq takroriy so'rov bo'lmaydi.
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
    // yuboriladi — faqat imzoga kirmaydigan uch tasi tashqarida.
    expect(page).toContain("telegramDataFields(user)");
    expect(page).toContain('key === "hash" || key === "next" || key === "return_url"');
  });

  test("email qadami server endpointiga POST bo'ladi", () => {
    expect(page).toContain('action="/api/auth/telegram/signup"');
    expect(page).toContain('name="email"');
  });
});

describe("#tgAuthResult javobini o'qish", () => {
  const page = readFileSync(fileURLToPath(new URL("../routes/auth.tsx", import.meta.url)), "utf8");

  test("hash Telegram'ning baz64url JSON javobi sifatida yechiladi", () => {
    expect(page).toContain("tgAuthResult=([^&]*)");
    expect(page).toContain('.replace(/-/g, "+").replace(/_/g, "/")');
    expect(page).toContain("JSON.parse(json)");
    // Javob hashda qoladi — ikkinchi bosishda takroriy POST bo'lmasligi kerak.
    expect(page).toContain("postedRef.current = true");
  });
});
