// Google akkaunt bilan kirish qatlami.
//
// Nega Better Auth'ning o'z ijtimoiy oqimi emas: unda sessiya cookie'si auth
// xizmatining o'z domenida qoladi, bizning server esa faqat o'z domenimizdagi
// sessiya cookie'sini ko'radi va uni Neon'dagi jadvaldan tekshiradi.
// Shuning uchun Google javobini (ID token) o'zimiz tekshiramiz, hisobni esa
// MAVJUD parol oqimi orqali ochamiz: /sign-up/email — mashina paroli bilan.
// Natijada kirish mexanizmi yangi bo'lmaydi, eski foydalanuvchilarning parol
// yo'liga umuman tegilmaydi.
//
// Mashina paroli `public.google_identities.auth_secret`da AES-256-GCM bilan
// shifrlangan holda turadi. Shifr kaliti alohida env o'zgaruvchisi EMAS — u
// GOOGLE_CLIENT_SECRET'dan HKDF bilan chiqariladi: bir kalitni to'lov unutmang,
// lekin ochiq matn to'g'ridan-to'g'ri kalit bo'lib ham qilmaymiz.
// MUHIM: GOOGLE_CLIENT_SECRET almashtirilsa, jadvaldagi eski shifrlar ochilmaydi
// va o'sha Google hisoblar bilan qayta kirib bo'lmaydi — kalitni ayltirmang.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";

import { ownerSql } from "./db";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const STATE_COOKIE = "keta_google_oauth";
const STATE_MAX_AGE = 10 * 60;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const FALLBACK_NEXT = "/dashboard";

export type GoogleNotice = "failed" | "state" | "email_taken";

type GoogleSecrets = { clientId: string; clientSecret: string; linkKey: Buffer };

/**
 * Client secret'ni shifr kalitiga aylantiradi.
 * `salt` — ommaviy Client ID: bir xil secret ikkinchi loyihada boshqa kalit beradi.
 */
function deriveLinkKey(clientId: string, clientSecret: string): Buffer {
  return Buffer.from(
    hkdfSync("sha256", Buffer.from(clientSecret, "utf8"), Buffer.from(clientId, "utf8"), "ketaone.google.machine-password", 32),
  );
}

/** Kalitlar to'liq bo'lmasa `null` — Google tugmasi ko'rsatilmaydi. */
export function googleSecrets(): GoogleSecrets | null {
  const clientId = process.env["GOOGLE_CLIENT_ID"]?.trim();
  const clientSecret = process.env["GOOGLE_CLIENT_SECRET"]?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret, linkKey: deriveLinkKey(clientId, clientSecret) };
}

function base64url(bytes: Buffer): string {
  return bytes.toString("base64url");
}

/** RFC 7636: `code_challenge = BASE64URL(SHA256(code_verifier))`. */
export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

export function encryptSecret(linkKey: Buffer, plain: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv("aes-256-gcm", linkKey, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return base64url(Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
}

/** Kalit yoki matn buzilgan bo'lsa `null` — GCM tegi tekshiriladi. */
export function decryptSecret(linkKey: Buffer, sealed: string): string | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    if (raw.length <= IV_LENGTH + TAG_LENGTH) return null;
    const decipher = createDecipheriv("aes-256-gcm", linkKey, raw.subarray(0, IV_LENGTH), {
      authTagLength: TAG_LENGTH,
    });
    decipher.setAuthTag(raw.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH));
    return Buffer.concat([
      decipher.update(raw.subarray(IV_LENGTH + TAG_LENGTH)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

export type GoogleFlow = {
  state: string;
  nonce: string;
  verifier: string;
  next: string;
  expiresAt: number;
};

export function createFlow(next: string): GoogleFlow {
  return {
    state: base64url(randomBytes(24)),
    nonce: base64url(randomBytes(24)),
    verifier: base64url(randomBytes(32)),
    next,
    expiresAt: Date.now() + STATE_MAX_AGE * 1000,
  };
}

/** State'ni brauzerda saqlash uchun: shifrlangan, o'qib bo'lmaydigan va buzib bo'lmaydigan. */
export function sealFlow(linkKey: Buffer, flow: GoogleFlow): string {
  return encryptSecret(linkKey, JSON.stringify(flow));
}

export function openFlow(linkKey: Buffer, sealed: string | undefined): GoogleFlow | null {
  if (!sealed) return null;
  const json = decryptSecret(linkKey, sealed);
  if (!json) return null;
  try {
    const flow = JSON.parse(json) as GoogleFlow;
    if (
      typeof flow.state !== "string" ||
      typeof flow.nonce !== "string" ||
      typeof flow.verifier !== "string"
    )
      return null;
    if (typeof flow.expiresAt !== "number" || flow.expiresAt < Date.now()) return null;
    return flow;
  } catch {
    return null;
  }
}

export function stateCookieHeader(sealed: string, secure: boolean): string {
  return `${STATE_COOKIE}=${sealed}; Path=/; Max-Age=${STATE_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function clearStateCookieHeader(secure: boolean): string {
  return `${STATE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

export function readStateCookie(request: Request): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === STATE_COOKIE) return rest.join("=") || undefined;
  }
  return undefined;
}

export function authorizeUrl(
  secrets: GoogleSecrets,
  redirectUri: string,
  flow: GoogleFlow,
): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", secrets.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", flow.state);
  url.searchParams.set("nonce", flow.nonce);
  url.searchParams.set("code_challenge", pkceChallenge(flow.verifier));
  url.searchParams.set("code_challenge_method", "S256");
  // Mijoz bir nechta Google akkaunt islatadi — tanlash oynasiz biri avtomatik olinadi.
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

async function exchangeCode(
  secrets: GoogleSecrets,
  redirectUri: string,
  code: string,
  verifier: string,
): Promise<string | null> {
  const body = new URLSearchParams({
    code,
    client_id: secrets.clientId,
    client_secret: secrets.clientSecret,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
    code_verifier: verifier,
  });
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });
  if (!response.ok) {
    // Jismda token bo'lishi mumkin — uni yozmaymiz.
    console.warn("[google-oauth] token almashinuvi rad etildi", response.status);
    return null;
  }
  const payload = (await response.json().catch(() => null)) as { id_token?: unknown } | null;
  return typeof payload?.id_token === "string" ? payload.id_token : null;
}

const jwks = createRemoteJWKSet(new URL(JWKS_URL));

export type GoogleIdentity = { sub: string; email: string; name: string | null };

/** ID token — asosiy ishonqarli manba: imzo, `iss`, `aud` va `nonce` tekshiriladi. */
export async function verifyIdToken(
  secrets: GoogleSecrets,
  idToken: string,
  nonce: string,
): Promise<GoogleIdentity | null> {
  try {
    const { payload } = await jwtVerify(idToken, jwks, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: secrets.clientId,
    });
    // Google'ga xos claimlar — `JWTPayload` ularni index sig'natura orqali saqlaydi.
    const claims = payload as {
      sub?: unknown;
      nonce?: unknown;
      email?: unknown;
      name?: unknown;
      email_verified?: unknown;
    };
    if (claims.nonce !== nonce) return null;
    if (typeof claims.sub !== "string" || !claims.sub) return null;
    // Parol bilan ochilgan hisoblar ustidan yozishning oldini oladigan yagona qat'iy shart.
    if (claims.email_verified !== true || typeof claims.email !== "string") return null;
    const name = typeof claims.name === "string" && claims.name.trim() ? claims.name.trim() : null;
    return { sub: claims.sub, email: normalizeEmail(claims.email), name };
  } catch {
    return null;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** `?next=` faqat shu sayt ichidagi nisbiy manzil bo'lishi mumkin (open redirect emas). */
export function safeNext(value: string | null | undefined): string {
  if (!value) return FALLBACK_NEXT;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/")) return FALLBACK_NEXT;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("://"))
    return FALLBACK_NEXT;
  // Boshqa belgi (backslash) yoki boshqaruv belgisi — manzilni buzishi mumkin.
  if (trimmed.includes("\\") || [...trimmed].some((char) => (char.codePointAt(0) ?? 0) < 0x20))
    return FALLBACK_NEXT;
  return trimmed;
}

type StoredIdentity = { userId: string; email: string; secret: string };

async function findIdentityBySub(sub: string): Promise<StoredIdentity | null> {
  const rows = await ownerSql()<StoredIdentity[]>`
    select user_id as "userId", email, auth_secret as secret
    from public.google_identities
    where google_sub = ${sub}
    limit 1
  `;
  return rows[0] ?? null;
}

async function identityExistsByEmail(email: string): Promise<boolean> {
  const rows = await ownerSql()<{ one: number }[]>`
    select 1 as one
    from neon_auth."user"
    where lower(email) = ${email}
    limit 1
  `;
  return rows.length > 0;
}

async function touchLastLogin(sub: string): Promise<void> {
  try {
    await ownerSql()`
      update public.google_identities set last_login_at = now() where google_sub = ${sub}
    `;
  } catch {
    // Kirish natijasiga ta'sir qilmaydi.
  }
}

/**
 * Google identifikatorini kabinetga kiritish: tanish bo'lsa parolni shifrdan
 * chiqarib mavjud sessiya oqimidan foydalanamiz, aks holda hisob ochamiz.
 * Email bazada bo'lsa yangi hisob OCHILMAYDI — eski mijozning biznesi shu hisobda.
 *
 * Sessiya cookie'si qiymat bilan qaytadi: uni route o'z Response'ida yozadi.
 */
export async function completeGoogleSignIn(
  secrets: GoogleSecrets,
  identity: GoogleIdentity,
): Promise<SignedIn | { ok: false; notice: GoogleNotice }> {
  const { createSessionBySignUp, resolveSessionByPassword } = await import("./auth.server");

  let stored: StoredIdentity | null;
  try {
    stored = await findIdentityBySub(identity.sub);
  } catch {
    // Baza o'qilmaganda hisob ochmaymiz — aks holda dublikat paydo bo'lardi.
    return { ok: false, notice: "failed" };
  }
  if (stored) {
    const password = decryptSecret(secrets.linkKey, stored.secret);
    if (!password) return { ok: false, notice: "failed" };
    try {
      const session = await resolveSessionByPassword({ email: stored.email, password });
      void touchLastLogin(identity.sub);
      return { ok: true, userId: session.userId, cookie: session.cookie };
    } catch {
      return { ok: false, notice: "failed" };
    }
  }

  if (await identityExistsByEmail(identity.email).catch(() => true)) {
    return { ok: false, notice: "email_taken" };
  }

  // Mashina paroli hech qachon hech kimga ko'rsatilmaydi va qayta ishlatilmaydi.
  const password = base64url(randomBytes(32));
  let created: { userId: string; cookie: string };
  try {
    created = await createSessionBySignUp({
      email: identity.email,
      password,
      name: identity.name ?? identity.email,
    });
  } catch {
    return { ok: false, notice: "failed" };
  }

  try {
    await ownerSql()`
      insert into public.google_identities (google_sub, user_id, email, auth_secret)
      values (${identity.sub}, ${created.userId}, ${identity.email}, ${encryptSecret(secrets.linkKey, password)})
    `;
  } catch {
    // Ikkinchi urinish bir vaqtda hisob ochgan bo'lishi mumkin — qatorni qayta o'qiymiz.
    const raced = await findIdentityBySub(identity.sub).catch(() => null);
    if (!raced) return { ok: false, notice: "failed" };
  }

  return { ok: true, userId: created.userId, cookie: created.cookie };
}

export type SignedIn = { ok: true; userId: string; cookie: string };

/** Barcha tashqi chaqiruvlar bitta ketma-ketlikda: state → token → ID token → hisob. */
export async function runGoogleCallback(options: {
  secrets: GoogleSecrets;
  redirectUri: string;
  code: string;
  flow: GoogleFlow;
}): Promise<SignedIn | { ok: false; notice: GoogleNotice }> {
  const { secrets, redirectUri, code, flow } = options;
  const idToken = await exchangeCode(secrets, redirectUri, code, flow.verifier);
  if (!idToken) return { ok: false, notice: "failed" };
  const identity = await verifyIdToken(secrets, idToken, flow.nonce);
  if (!identity) return { ok: false, notice: "failed" };
  return completeGoogleSignIn(secrets, identity);
}
