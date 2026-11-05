// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { expect, test } from "bun:test";

import { canonicalHostRedirect } from "./canonical-host";
import { SITE_ORIGIN } from "./seo";

const ask = (host: string, path = "/", method = "GET") =>
  canonicalHostRedirect(new Request(`http://internal${path}`, { method, headers: { host } }));

test("www.keta.one doimiy 308 bilan apex'ga o'tadi — yo'l va so'rov parametrlari saqlanadi", () => {
  const response = ask("www.keta.one", "/auth?mode=login&next=%2Fdashboard");
  expect(response?.status).toBe(308);
  expect(response?.headers.get("location")).toBe("https://keta.one/auth?mode=login&next=%2Fdashboard");
});

test("POST ham 308 bilan qaytadi — metod va jism saqlanadigan status", () => {
  expect(ask("www.keta.one", "/api/public/telegram/webhook", "POST")?.status).toBe(308);
});

test("apex, preview va lokal host'lar yo'naltirilmaydi", () => {
  for (const host of ["keta.one", "KETA.ONE", "keta.one:443", "keta-sales-git-main.vercel.app", "localhost:8080", ""]) {
    expect(ask(host)).toBe(null);
  }
});

test("yo'naltirish manzili SITE_ORIGIN bilan bir xil host'da", () => {
  const location = new URL(ask("www.keta.one", "/b/salon")?.headers.get("location") as string);
  expect(`${location.protocol}//${location.host}`).toBe(SITE_ORIGIN);
});
