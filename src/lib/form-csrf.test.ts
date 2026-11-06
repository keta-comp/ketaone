// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test, describe } from "bun:test";

import { crossSiteFormPost, requestSecure } from "./form-csrf.server";

const VERIFY = "https://keta.one/api/auth/telegram/verify";

function post(url: string, headers: Record<string, string> = {}): Request {
  return new Request(url, { method: "post", headers });
}

describe("POST kimdan keldi (login CSRF)", () => {
  test("bizning sahifamizdan yuborilgan forma — o'z manzili", () => {
    expect(crossSiteFormPost(post(VERIFY, { origin: "https://keta.one" }))).toBe(false);
    // Portal sahifasi `www`'da ochilса ham host'lar teng.
    expect(
      crossSiteFormPost(
        post("https://www.keta.one/api/auth/telegram/verify", { origin: "https://www.keta.one" }),
      ),
    ).toBe(false);
  });

  test("tashqi sayt yoki `null` manzil rad etiladi", () => {
    expect(crossSiteFormPost(post(VERIFY, { origin: "https://evil.example" }))).toBe(true);
    expect(crossSiteFormPost(post(VERIFY, { origin: "https://www.keta.one" }))).toBe(true);
    expect(crossSiteFormPost(post(VERIFY, { origin: "https://keta.one:8443" }))).toBe(true);
    expect(crossSiteFormPost(post(VERIFY, { origin: "null" }))).toBe(true);
    expect(crossSiteFormPost(post(VERIFY, { origin: "haqiqat-emas" }))).toBe(true);
    // Origin'ni o'chirib, faqat `Sec-Fetch-Site` qolsa ham tanib olamiz.
    expect(crossSiteFormPost(post(VERIFY, { "sec-fetch-site": "cross-site" }))).toBe(true);
  });

  test("Origin yo'q, lekin xavfli belgi ham yo'q — mijozni yo'qotmaymiz", () => {
    // Sarlavhalarni faqat brauzer o'chiradi (skript o'chira olmaydi), shuning
    // uchun bunday so'rov jabr emas: masalan maxfiylik brauzerlari.
    expect(crossSiteFormPost(post(VERIFY))).toBe(false);
    expect(crossSiteFormPost(post(VERIFY, { "sec-fetch-site": "same-origin" }))).toBe(false);
  });
});

describe("cookie `Secure` bayrog'i", () => {
  test("HTTPS'da doim Secure", () => {
    expect(requestSecure(post(VERIFY))).toBe(true);
  });

  test("proksi `http` deb ko'rsatsa ham ochiq domenda Secure", () => {
    expect(requestSecure(post("http://keta.one/api/auth/telegram/verify"))).toBe(true);
    expect(requestSecure(post("http://keta-one.vercel.app/api/auth/telegram/verify"))).toBe(true);
  });

  test("lokal ishga tushirish va tarmoqdagi telefon — Secure EMAS", () => {
    // U yerda sertifikat yo'q: `Secure` cookie brauzerda saqlanmay, kirish
    // jimgina buzilardi.
    expect(requestSecure(post("http://localhost:8080/auth"))).toBe(false);
    expect(requestSecure(post("http://127.0.0.1:8080/auth"))).toBe(false);
    expect(requestSecure(post("http://192.168.1.20:3000/auth"))).toBe(false);
    expect(requestSecure(post("http://172.20.0.5:3000/auth"))).toBe(false);
    expect(requestSecure(post("http://[::1]:8080/auth"))).toBe(false);
  });
});
