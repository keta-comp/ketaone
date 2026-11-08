// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

import {
  passwordResealUpdates,
  resolvePasswords,
  setSocialPassword,
} from "./account-password.server";
import {
  decryptSecret,
  encryptSecret,
  openAccountPassword,
  openStoredPassword,
  sealAccountPassword,
  sealStoredPassword,
} from "./external-login.server";

const USER = "11111111-1111-4111-8111-111111111111";
const TG_KEY = () => randomBytes(32);

function tgRow(linkKey, password, source = "machine", identityId = "700") {
  return {
    provider: "telegram",
    identityId,
    secret: encryptSecret(linkKey, sealAccountPassword(password, source)),
  };
}

describe("auth_secret ichidagi parol belgisi", () => {
  test("odam va mashina parollari bir xil konvertga sig'adi", () => {
    expect(openAccountPassword(sealAccountPassword("salam123", "human"))).toEqual({
      password: "salam123",
      source: "human",
    });
    expect(openAccountPassword(sealAccountPassword("salam123", "machine"))).toEqual({
      password: "salam123",
      source: "machine",
    });
  });

  test("eski yozuv — konvertsiz parol, mashina paroli deb hisoblanadi", () => {
    expect(openAccountPassword("r4nd0m-bu1let-p4ssw0rd")).toEqual({
      password: "r4nd0m-bu1let-p4ssw0rd",
      source: "machine",
    });
    // Boshqa JSON ham parolning o'zi hisoblanadi: konvert belgisi mos kelishi shart.
    expect(openAccountPassword('{"envelope":"ketaone.other.v1","password":"x"}').source).toBe(
      "machine",
    );
    expect(openAccountPassword('{"envelope":"ketaone.other.v1","password":"x"}').password).toBe(
      '{"envelope":"ketaone.other.v1","password":"x"}',
    );
  });

  test("shifr + konvert birga: ochish va yozish bitta yo'l", () => {
    const linkKey = TG_KEY();
    const sealed = sealStoredPassword(linkKey, "yangi-parol", "human");
    expect(sealed).not.toContain("yangi-parol");
    expect(openStoredPassword(linkKey, sealed)).toEqual({
      password: "yangi-parol",
      source: "human",
    });
  });

  test("kalit yo'q yoki shifr buzilgan bo'lsa ochilmaydi", () => {
    const linkKey = TG_KEY();
    const sealed = sealStoredPassword(linkKey, "parol", "machine");
    expect(openStoredPassword(TG_KEY(), sealed)).toBeNull();
    expect(openStoredPassword(linkKey, null)).toBeNull();
    expect(openStoredPassword(linkKey, "shifrga o'xshamaydigan matn")).toBeNull();
    expect(sealStoredPassword(undefined, "parol", "human")).toBeNull();
  });
});

describe("hisob holatini identifikator yozuvlaridan hisoblash", () => {
  test("yozuv bo'lmasa — hisob email va parol bilan ochilgan", () => {
    expect(resolvePasswords([], {})).toEqual({
      linked: false,
      humanPassword: false,
      currentPassword: null,
      readable: 0,
      unreadable: 0,
    });
  });

  test("mashina paroli: qadam ko'rinadi, joriy parol shu", () => {
    const linkKey = TG_KEY();
    const state = resolvePasswords([tgRow(linkKey, "mashina-parol")], { telegram: linkKey });
    expect(state).toMatchObject({
      linked: true,
      humanPassword: false,
      currentPassword: "mashina-parol",
      readable: 1,
      unreadable: 0,
    });
  });

  test("odam paroli ustun: `/change-password`ga shu beriladi", () => {
    const telegramKey = TG_KEY();
    const googleKey = TG_KEY();
    const rows = [
      tgRow(telegramKey, "mashina-parol", "machine", "700"),
      {
        provider: "google",
        identityId: "g-1",
        secret: encryptSecret(googleKey, sealAccountPassword("odam-paroli", "human")),
      },
    ];
    const state = resolvePasswords(rows, { telegram: telegramKey, google: googleKey });
    expect(state).toMatchObject({
      humanPassword: true,
      currentPassword: "odam-paroli",
      readable: 2,
      unreadable: 0,
    });
  });

  test("kaliti yo'q yozuv ochilmagan deb sanaladi, lekin qadamni buzmaydi", () => {
    const linkKey = TG_KEY();
    const state = resolvePasswords(
      [tgRow(linkKey, "mashina-parol"), tgRow(TG_KEY(), "boshqa-kalit")],
      { telegram: linkKey },
    );
    expect(state).toMatchObject({ currentPassword: "mashina-parol", readable: 1, unreadable: 1 });
  });

  test("bitta yozuv ochilmasa ham boshqasidan joriy parol topiladi", () => {
    const linkKey = TG_KEY();
    const state = resolvePasswords(
      [
        { provider: "telegram", identityId: "701", secret: "buzilgan" },
        tgRow(linkKey, "ikkinchi-parol"),
      ],
      { telegram: linkKey },
    );
    expect(state.currentPassword).toBe("ikkinchi-parol");
  });
});

describe("parol qadami", () => {
  test("ijtimoiy yozuv bo'lmasa hech narsa qilinmaydi", async () => {
    const calls: unknown[] = [];
    const result = await setSocialPassword(
      { userId: USER, password: "yangi-parol" },
      {
        read: async () => [],
        keys: async () => ({}),
        change: async (...args) => calls.push(args),
        write: async (_u, updates) => (calls.push(updates), 0),
      },
    );
    expect(result).toEqual({ status: "not-social" });
    expect(calls).toEqual([]);
  });

  test("mashina paroli ochilmasa Better Auth'ga so'rov ketmaydi", async () => {
    const linkKey = TG_KEY();
    const calls: unknown[] = [];
    const result = await setSocialPassword(
      { userId: USER, password: "yangi-parol" },
      {
        read: async () => [tgRow(linkKey, "mashina-parol")],
        keys: async () => ({}),
        change: async (...args) => calls.push(args),
        write: async () => 0,
      },
    );
    expect(result).toEqual({ status: "unreadable" });
    expect(calls).toEqual([]);
  });

  test("joriy mashina paroli bilan almashtiriladi va yozuvlarga qayta shifrlanadi", async () => {
    const telegramKey = TG_KEY();
    const googleKey = TG_KEY();
    const rows = [
      tgRow(telegramKey, "eski-mashina-paroli", "machine", "700"),
      {
        provider: "google",
        identityId: "g-9",
        secret: encryptSecret(googleKey, sealAccountPassword("boshqa-parol", "machine")),
      },
    ];
    const changeCalls: string[][] = [];
    const written: { userId: string; updates: unknown[] }[] = [];
    const result = await setSocialPassword(
      { userId: USER, password: "odam-paroli-123" },
      {
        read: async () => rows,
        keys: async () => ({ telegram: telegramKey, google: googleKey }),
        change: async (current, next) => {
          changeCalls.push([current, next]);
        },
        write: async (userId, updates) => {
          written.push({ userId, updates });
          return updates.length;
        },
      },
    );
    expect(result).toEqual({ status: "set", resealed: 2, stale: 0 });
    expect(changeCalls).toEqual([["eski-mashina-paroli", "odam-paroli-123"]]);
    expect(written[0].userId).toBe(USER);
    for (const update of written[0].updates) {
      expect(openStoredPassword(update.provider === "telegram" ? telegramKey : googleKey, update.sealed)).toEqual({
        password: "odam-paroli-123",
        source: "human",
      });
    }
    // Identifikatorlar saqlanadi — yozuvlar o'z joyida yangilanadi.
    expect(written[0].updates.map((u) => u.identityId).sort()).toEqual(["700", "g-9"]);
  });

  test("kaliti yo'q provider qatori qayta yozilmaydi va foydalanuvchiga aytiladi", async () => {
    const telegramKey = TG_KEY();
    const rows = [
      tgRow(telegramKey, "mashina-parol", "machine", "700"),
      tgRow(TG_KEY(), "egon-kalit", "machine", "701"),
      {
        provider: "google",
        identityId: "g-9",
        secret: encryptSecret(TG_KEY(), sealAccountPassword("google-parol", "machine")),
      },
    ];
    const result = await setSocialPassword(
      { userId: USER, password: "yangi-parol" },
      {
        read: async () => rows,
        // TELEGRAM_BOT_TOKEN bor, GOOGLE_CLIENT_SECRET yo'q: Google qatoriga tegib bo'lmaydi.
        keys: async () => ({ telegram: telegramKey }),
        change: async () => {},
        write: async (_userId, updates) => {
          expect(updates.length).toBe(2);
          expect(updates.some((update) => update.provider === "google")).toBe(false);
          return updates.length;
        },
      },
    );
    expect(result).toEqual({ status: "set", resealed: 2, stale: 1 });
  });

  test("qayta yozish rejasi faqat kaliti bor qatorlarni oladi", () => {
    const telegramKey = TG_KEY();
    const updates = passwordResealUpdates(
      [tgRow(telegramKey, "parol", "machine", "700"), { provider: "google", identityId: "g-1", secret: "x" }],
      { telegram: telegramKey },
      "yangi-parol",
    );
    expect(updates.length).toBe(1);
    expect(updates[0].provider).toBe("telegram");
  });
});

describe("kirish oqimlari parolni bitta belgidan o'qiydi", () => {
  const telegram = readFileSync("src/lib/telegram-login.server.ts", "utf8");
  const google = readFileSync("src/lib/google-oauth.server.ts", "utf8");

  test("Telegram qayta kirishi ochilgan parolni ishlatadi", () => {
    expect(telegram).toContain("openStoredPassword(secrets.linkKey, stored.secret)");
    // Shifr ochilmasa sessiya yaratilmaydi — noto'g'ri parol bilan urinish bo'lmaydi.
    expect(telegram).toContain('reason: "secret"');
  });

  test("Google qayta kirishi ham shu belgidan o'tadi", () => {
    expect(google).toContain("openStoredPassword(secrets.linkKey, stored.secret)");
  });

  test("yangi ochilgan hisoblar mashina belgisi bilan yoziladi", () => {
    expect(telegram).toContain('sealStoredPassword(secrets.linkKey, password, "machine")');
    expect(google).toContain('sealStoredPassword(secrets.linkKey, password, "machine")');
  });

  test("parol qadami faqat sessiya egasining hisobiga tegishi", async () => {
    const functions = readFileSync("src/lib/account-password.functions.ts", "utf8");
    expect(functions).toContain("context.userId");
    expect(functions).not.toMatch(/userId:\s*data\./);
    const card = readFileSync("src/components/app/AccountPasswordCard.tsx", "utf8");
    expect(card).toContain("if (!state?.linked || state.humanPassword) return null");
    const settings = readFileSync("src/routes/_authenticated/dashboard.settings.tsx", "utf8");
    expect(settings).toContain("<AccountPasswordCard />");
  });
});
