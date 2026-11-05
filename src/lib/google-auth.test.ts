// @ts-nocheck
/**
 * Google bilan kirish — Neon Auth (Better Auth) ID-token oqimi tekshiruvi.
 *
 * Bu yerda ikki narsa himoyalanadi:
 *  1) Sirlar. Google Client ID ommaviy, client secret esa bizning serverda
 *     umuman ishtirok etmaydi — tekshiruvni Neon Auth o'zi qiladi.
 *  2) Parol oqimi. Email+parol yo'li byte-byte o'zgarmasligi kerak: sessiya yozish
 *     bir xil `persist`, tenant ochish bir xil trigger.
 */
import { expect, test, describe } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { newGoogleNonce } from "@/lib/google-gsi";

const LIB_DIR = fileURLToPath(new URL("./", import.meta.url));
const SRC_DIR = fileURLToPath(new URL("../", import.meta.url));
const ROOT_DIR = fileURLToPath(new URL("../../", import.meta.url));
const read = (relative) => readFileSync(`${SRC_DIR}${relative}`, "utf8");

const authServer = read("lib/auth.server.ts");
const authFunctions = read("lib/auth.functions.ts");
const authPage = read("routes/auth.tsx");
const button = read("components/app/GoogleSignInButton.tsx");

describe("Google nonce", () => {
  test("har chaqiruvda yangi, [A-Za-z0-9_-] va 32 belgi", () => {
    const first = newGoogleNonce();
    const second = newGoogleNonce();
    expect(first).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(second).not.toBe(first);
  });

  test("server validatsiyasining chegaralari bilan mos", () => {
    // signInWithGoogle: nonce min 16 / max 64, token max 8000.
    expect(newGoogleNonce().length).toBeGreaterThanOrEqual(16);
    expect(newGoogleNonce().length).toBeLessThanOrEqual(64);
  });
});

describe("Google oqimi Neon Auth'da qoladi", () => {
  test("ID token Neon Auth'ning ijtimoiy endpoint'iga beriladi", () => {
    expect(authServer).toContain('authFetch("/sign-in/social"');
    expect(authServer).toContain('provider: "google"');
    expect(authServer).toContain("idToken: { token: input.token, nonce: input.nonce }");
  });

  test("Google sessiyasi parol oqimidagi bitta `persist` orqali yoziladi", () => {
    const start = authServer.indexOf("export async function signInWithGoogleIdToken");
    expect(start).toBeGreaterThan(-1);
    const block = authServer.slice(start, authServer.indexOf("\n}", start));
    expect(block).toContain("persist(response.cookie)");
    // Yangi mexanizm (cookie nomi, maxAge, secure sozlamasi) qayta yozilmaydi.
    expect(block).not.toContain("setCookie(");
  });

  test("rad sababi logga yoziladi, lekin token/nonce/cookie yozilmaydi", () => {
    const start = authServer.indexOf("export async function signInWithGoogleIdToken");
    const block = authServer.slice(start, authServer.indexOf("\n}", start));
    const log = block.slice(block.indexOf("console.error"), block.indexOf("throw new Error"));
    expect(log).toContain("status: response.status");
    expect(log).toContain("keys: Object.keys(body)");
    // Arxitektura tanlovi shu parametrga bog'liq: qaysi callback kutilmoqda.
    expect(log).toContain("upstreamRedirectUri(body[\"url\"])");
    // Logga tushadigan yagona manba — xizmat javobidagi matnlar, xomasa token emas.
    expect(log).not.toContain("input.token");
    expect(log).not.toContain("input.nonce");
    expect(log).not.toContain("response.cookie");
    expect(log).not.toContain("state");
  });

  test("authorize URL'dan faqat redirect_uri olinadi", () => {
    const start = authServer.indexOf("function upstreamRedirectUri");
    const block = authServer.slice(start, authServer.indexOf("\n}", start));
    expect(block).toContain('searchParams.get("redirect_uri")');
    expect(block).not.toContain("searchParams.get(\"state\")");
    // Noto'g'ri URL tushib kelsa ham kirish yo'li xato bermaydi.
    expect(block).toContain("catch");
  });

  test("client secret bizning kodimizda yo'q — faqat ommaviy Client ID", () => {
    expect(authServer).toContain('process.env["GOOGLE_CLIENT_ID"]');
    expect(authServer).not.toContain("GOOGLE_CLIENT_SECRET");
    for (const file of [
      "lib/auth.server.ts",
      "lib/auth.functions.ts",
      "lib/google-gsi.ts",
      "components/app/GoogleSignInButton.tsx",
      "routes/auth.tsx",
    ]) {
      expect(read(file)).not.toContain("GOOGLE_CLIENT_SECRET");
    }
  });

  test("eski o'z PKCE oqimi (Route C) butunlay o'chirilgan", () => {
    expect(existsSync(`${LIB_DIR}google-oauth.server.ts`)).toBe(false);
    expect(existsSync(`${SRC_DIR}routes/api/auth/google/start.ts`)).toBe(false);
    expect(existsSync(`${SRC_DIR}routes/api/auth/google/callback.ts`)).toBe(false);
    expect(authServer).not.toContain("google_identities");
    expect(read("db/schema.ts")).not.toContain("googleIdentities");
    const migrations = readdirSync(`${ROOT_DIR}supabase/migrations`).filter((name) =>
      name.includes("google"),
    );
    expect(migrations).toEqual([]);
  });
});

describe("Email va parol oqimi buzilmagan", () => {
  test("parol endpoint'lari o'z joyida", () => {
    expect(authServer).toContain('authFetch("/sign-up/email"');
    expect(authServer).toContain('authFetch("/sign-in/email"');
    expect(authServer).toContain('authFetch("/sign-out"');
  });

  test("Google xabalari parol xaballariga aralashmaydi", () => {
    // `upstreamMessage` Google shartlarini olmagan: aks holda parol yo'lidagi
    // matn ham o'zgarib ketadi.
    const start = authServer.indexOf("function upstreamMessage");
    const block = authServer.slice(start, authServer.indexOf("\nexport", start));
    expect(block).not.toContain("Google");
    expect(block).toContain("Email yoki parol xato.");
  });

  test("ro'yxatdan o'tishda biznes nomi yangilash saqlanib qolgan", () => {
    expect(authFunctions).toContain('from("businesses")');
    expect(authFunctions).toContain('.eq("owner_id", userId)');
  });
});

describe("Google rad javoblari holatga mos aytiladi", () => {
  const start = authServer.indexOf("function googleErrorMessage");
  const block = authServer.slice(start, authServer.indexOf("\n}", start));

  test("bog'lash kiliti `/email/` tarmog'idan oldin tekshiriladi", () => {
    // «Account not linked - different emails not allowed» matnida «email» ham bor;
    // teskari tartibda bo'lsa eski hisob «email qabul qilinmagan»ga yonaltiriladi.
    expect(block).toContain("not linked");
    expect(block.indexOf("not linked")).toBeLessThan(block.indexOf("/email/i"));
  });

  test("eski hisobga sabab va keyingi qadam aytiladi", () => {
    expect(block).toContain("Google tugmasi yangi akkauntlar uchun.");
  });

  test("«Invalid id token» konfiguratsiya xatosi deb aytilmaydi", () => {
    expect(block).not.toContain("|id token");
  });
});

describe("Tugma faqat sozlanganda va kirish/ro'yxatdan o'tishda ko'rinadi", () => {
  test("server funksiyalari sessiyasiz ochiq, Client ID'dan boshqa sir chiqmaydi", () => {
    expect(authFunctions).toContain(
      'export const getAuthProviders = createServerFn({ method: "GET" })',
    );
    expect(authFunctions).toContain(
      'export const signInWithGoogle = createServerFn({ method: "POST" })',
    );
    const providers = authFunctions.slice(
      authFunctions.indexOf("export const getAuthProviders"),
      authFunctions.indexOf("export const signInWithGoogle"),
    );
    expect(providers).toContain("googleClientId()");
    expect(providers).not.toContain("process.env");
  });

  test("sahifa tugmani kalitsiz, admin rejimi va parolni tiklashda ko'rsatmaydi", () => {
    expect(authPage).toContain("getAuthProviders");
    expect(authPage).toMatch(
      /google\.clientId && !adminOnly && mode !== "recover"[\s\S]*?<GoogleSignInButton/,
    );
  });

  test("brauzer tokenni server funksiyamizga beradi, boshqa manzilga emas", () => {
    expect(button).toContain("signInWithGoogle({ data: { token, nonce } })");
    expect(button).toContain("await signInWithGoogle");
    expect(button).not.toContain("fetch(");
    // Token'ga yozilgan nonce yuboriladi: so'rov va javob bir-biriga mos qoladi.
    expect(button).toContain("onCredential: (response) => credentialRef.current(response, nonce)");
    expect(authPage).toContain(
      'onSuccess={() => void navigate({ to: redirectTo ?? "/dashboard" })}',
    );
  });
});
