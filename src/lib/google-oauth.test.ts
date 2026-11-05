// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test, describe } from "bun:test";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  authorizeUrl,
  clearStateCookieHeader,
  createFlow,
  googleSecrets,
  openFlow,
  pkceChallenge,
  sealFlow,
  stateCookieHeader,
} from "./google-oauth.server";
import {
  decryptSecret,
  encryptSecret,
  normalizeEmail,
  safeNext,
} from "./external-login.server";

const key = () => randomBytes(32);

describe("mashina parolini shifrlash", () => {
  test("AES-256-GCM round-trip", () => {
    const secret = key();
    const sealed = encryptSecret(secret, "g00gle-machine-password");
    expect(sealed).not.toContain("g00gle-machine-password");
    expect(decryptSecret(secret, sealed)).toBe("g00gle-machine-password");
  });

  test("buzilgan matn va boshqa kalit rad etiladi", () => {
    const secret = key();
    const sealed = encryptSecret(secret, "parol");
    const tampered = sealed.slice(0, -4) + (sealed.endsWith("AAAA") ? "BBBB" : "AAAA");
    expect(decryptSecret(secret, tampered)).toBeNull();
    expect(decryptSecret(key(), sealed)).toBeNull();
    expect(decryptSecret(secret, "")).toBeNull();
    expect(decryptSecret(secret, "hech-qanday-shifr-emas")).toBeNull();
  });
});

describe("OAuth state cookie", () => {
  test("flow shifrdan o'tib qaytadi", () => {
    const secret = key();
    const flow = createFlow("/dashboard");
    const opened = openFlow(secret, sealFlow(secret, flow));
    expect(opened?.state).toBe(flow.state);
    expect(opened?.nonce).toBe(flow.nonce);
    expect(opened?.verifier).toBe(flow.verifier);
    expect(opened?.next).toBe("/dashboard");
  });

  test("muddati o'tgan va buzilgan state qabul qilinmaydi", () => {
    const secret = key();
    const expired = { ...createFlow("/dashboard"), expiresAt: Date.now() - 1000 };
    expect(openFlow(secret, sealFlow(secret, expired))).toBeNull();
    expect(openFlow(secret, "emas")).toBeNull();
    expect(openFlow(secret, undefined)).toBeNull();
    expect(openFlow(key(), sealFlow(secret, createFlow("/dashboard")))).toBeNull();
  });

  test("cookie HttpOnly, SameSite=Lax va Secure bilan yoziladi", () => {
    const https = stateCookieHeader("abc", true);
    expect(https).toContain("HttpOnly");
    expect(https).toContain("SameSite=Lax");
    expect(https).toContain("Secure");
    expect(https).toContain("Max-Age=600");
    expect(clearStateCookieHeader(true)).toContain("Max-Age=0");
    expect(stateCookieHeader("abc", false)).not.toContain("Secure");
  });

  test("state va nonce har bir boshlashda yangi", () => {
    const a = createFlow("/dashboard");
    const b = createFlow("/dashboard");
    expect(a.state).not.toBe(b.state);
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.verifier).not.toBe(b.verifier);
  });
});

describe("Google'ga yo'naltirish", () => {
  test("PKCE challenge RFC 7636 namunasi bilan bir xil", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  test("authorize URL barcha xavfsizlik parametrlarini o'z ichiga oladi", () => {
    const flow = createFlow("/dashboard");
    const url = new URL(
      authorizeUrl(
        { clientId: "client-id.apps.googleusercontent.com", clientSecret: "s", linkKey: key() },
        "https://www.keta.one/api/auth/google/callback",
        flow,
      ),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("client_id")).toBe("client-id.apps.googleusercontent.com");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://www.keta.one/api/auth/google/callback",
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("state")).toBe(flow.state);
    expect(url.searchParams.get("nonce")).toBe(flow.nonce);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(pkceChallenge(flow.verifier));
    expect(url.searchParams.get("prompt")).toBe("select_account");
  });
});

describe("keylar va manzil tekshiruvi", () => {
  test("kalitlar to'liq bo'lmasa imkoniyat o'chiq", () => {
    const saved = { ...process.env };
    delete process.env["GOOGLE_CLIENT_ID"];
    delete process.env["GOOGLE_CLIENT_SECRET"];
    expect(googleSecrets()).toBeNull();

    process.env["GOOGLE_CLIENT_ID"] = "id";
    expect(googleSecrets()).toBeNull();

    process.env["GOOGLE_CLIENT_SECRET"] = "secret";
    expect(googleSecrets()?.clientId).toBe("id");

    for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) delete process.env[name];
    Object.assign(process.env, saved);
  });

  test("shifr kaliti client secret'dan chiqadi, secret'ning o'zi emas", () => {
    const saved = { ...process.env };
    process.env["GOOGLE_CLIENT_ID"] = "id.apps.googleusercontent.com";
    process.env["GOOGLE_CLIENT_SECRET"] = "secret";
    const first = googleSecrets();
    const second = googleSecrets();
    expect(first?.linkKey.length).toBe(32);
    expect(first?.linkKey.toString("hex")).not.toBe("secret");
    // Bir xil kalitlar → bir xil shifr kaliti (aks holda eski yozuvlar ochilmasdi).
    expect(second?.linkKey.toString("hex")).toBe(first?.linkKey.toString("hex"));
    // Client ID ham kalitga aralashadi: boshqa loyiha secret'i boshqa kalit beradi.
    process.env["GOOGLE_CLIENT_ID"] = "boshqa.apps.googleusercontent.com";
    expect(googleSecrets()?.linkKey.toString("hex")).not.toBe(first?.linkKey.toString("hex"));

    for (const name of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]) delete process.env[name];
    Object.assign(process.env, saved);
  });

  test("next faqat sayt ichidagi manzil", () => {
    expect(safeNext(null)).toBe("/dashboard");
    expect(safeNext("/dashboard")).toBe("/dashboard");
    expect(safeNext("/dashboard/crm?tab=1")).toBe("/dashboard/crm?tab=1");
    expect(safeNext("//evil.com")).toBe("/dashboard");
    expect(safeNext("https://evil.com")).toBe("/dashboard");
    expect(safeNext("/\\evil.com")).toBe("/dashboard");
    expect(safeNext("javascript:alert(1)")).toBe("/dashboard");
    expect(safeNext("/a\u0000b")).toBe("/dashboard");
    expect(safeNext("   ")).toBe("/dashboard");
  });

  test("email normalizatsiyasi dublikatni oldini oladi", () => {
    expect(normalizeEmail("  NurSultan@Keta.ONE  ")).toBe("nursultan@keta.one");
  });
});

describe("Google oqimi eski parol yo'liga tegizmaydi", () => {
  const source = readFileSync(
    fileURLToPath(new URL("./google-oauth.server.ts", import.meta.url)),
    "utf8",
  );

  test("sessiya o'zimizi yasadigan kod yo'q — mavjud auth oqimi chaqiriladi", () => {
    expect(source).toContain("createSessionBySignUp");
    expect(source).toContain("resolveSessionByPassword");
    expect(source).not.toMatch(/keta_session/);
    expect(source).not.toContain('createHmac("sha256"');
  });

  test("band email bilan yangi hisob ochilmaydi", () => {
    expect(source).toMatch(/identityExistsByEmail\(identity\.email\)\.catch\(\(\) => true\)/);
    expect(source).toContain('notice: "email_taken"');
  });

  test("jadval app_user uchun yopiq", () => {
    const migration = readFileSync(
      fileURLToPath(
        new URL("../../supabase/migrations/20261105150000_google_identities.sql", import.meta.url),
      ),
      "utf8",
    );
    expect(migration).toContain("ALTER TABLE public.google_identities ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain("REVOKE ALL ON public.google_identities FROM PUBLIC");
    expect(migration).not.toContain("TO app_user");
    expect(migration).toContain('REFERENCES neon_auth."user"(id) ON DELETE CASCADE');
  });

  test("kirish tugmasi faqat kalitlar borida ko'rinadi", () => {
    const page = readFileSync(
      fileURLToPath(new URL("../routes/auth.tsx", import.meta.url)),
      "utf8",
    );
    expect(page).toContain("{googleEnabled && (");
    expect(page).toContain("/api/auth/google/start?next=");
  });

  test("tugmada Google'ning to'rt rangli belgisi bor", () => {
    const page = readFileSync(
      fileURLToPath(new URL("../routes/auth.tsx", import.meta.url)),
      "utf8",
    );
    // Belgining o'zi Google brend qoidasidagi to'rt rangda chiziladi:
    // tugma qorong'i rejimda ham bir xil ko'rinishi uchun rang `currentColor` emas.
    for (const color of ["#FFC107", "#FF3D00", "#4CAF50", "#1976D2"]) expect(page).toContain(color);
    expect(page).not.toMatch(/<GoogleMark[^>]*fill="currentColor"/);
    // Rasm matndan ajralib turishi kerak va ekran o'quvchisi uni o'qimasligi lozim.
    expect(page).toContain("<GoogleMark />");
    expect(page).toContain('aria-hidden="true"');
  });
});
