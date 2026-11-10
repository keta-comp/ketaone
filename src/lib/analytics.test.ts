// @ts-nocheck — repo testlari shu usulda: `bun:test` uchun tur ta'rifi yo'q.
import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import {
  analyticsIds,
  ga4Id,
  ga4Script,
  ga4Src,
  gscSiteVerification,
  gtmId,
  gtmScript,
  verificationMeta,
} from "@/lib/analytics";

const GSC = "VITE_GOOGLE_SITE_VERIFICATION";
const GTM = "VITE_GTM_ID";
const GA4 = "VITE_GA4_MEASUREMENT_ID";

describe("analitik — env bo'lmasa jim", () => {
  test("hech qanday VITE_* sozlanmagan HTML o'zgarmaydi", () => {
    expect(gscSiteVerification({})).toBe("");
    expect(gtmId({})).toBe("");
    expect(ga4Id({})).toBe("");
    expect(verificationMeta({})).toEqual([]);
    expect(analyticsIds({})).toEqual({ gtm: "", ga4: "" });
  });

  test("bo'sh va bo'shliqqa aylantirilgan qiymatlar ham o'tmaydi", () => {
    expect(gtmId({ [GTM]: "" })).toBe("");
    expect(gtmId({ [GTM]: "   " })).toBe("");
    expect(ga4Id({ [GA4]: undefined })).toBe("");
  });
});

describe("analitik — ID faqat tekshirilgandan keyin skriptga kiradi", () => {
  test("GSC kaliti: uzunligi yetarli token qabul, chiqindiy rad", () => {
    expect(gscSiteVerification({ [GSC]: "aB3dE5fG7hI9" })).toBe("aB3dE5fG7hI9");
    expect(gscSiteVerification({ [GSC]: "  aB3dE5fG7hI9  " })).toBe("aB3dE5fG7hI9");
    expect(gscSiteVerification({ [GSC]: "qisqa" })).toBe("");
    expect(gscSiteVerification({ [GSC]: "<script>alert(1)</script>" })).toBe("");
    expect(gscSiteVerification({ [GSC]: "aB3d E5fG7h" })).toBe("");
  });

  test("GTM va GA4 formatlari", () => {
    expect(gtmId({ [GTM]: "GTM-ABC123" })).toBe("GTM-ABC123");
    expect(gtmId({ [GTM]: "GTM-" })).toBe("");
    expect(gtmId({ [GTM]: "UA-123456-1" })).toBe("");
    expect(gtmId({ [GTM]: "gtm-abc123" })).toBe("");
    expect(ga4Id({ [GA4]: "G-7QX1Z2K9" })).toBe("G-7QX1Z2K9");
    expect(ga4Id({ [GA4]: "G-" })).toBe("");
    expect(ga4Id({ [GA4]: "G-7qx1z2k9" })).toBe("");
  });

  test("rad etilgan kalit meta'ga ham skriptga ham tushmaydi", () => {
    const evil = { [GSC]: "x'.content\" onerror=alert(1)", [GTM]: "GTM-';alert(1);//" };
    expect(verificationMeta(evil)).toEqual([]);
    expect(analyticsIds(evil)).toEqual({ gtm: "", ga4: "" });
  });

  test("GTM bilan GA4 birga sozlanganda faqat bittasi yuklanadi — ikki marta sanalmasin", () => {
    expect(analyticsIds({ [GTM]: "GTM-ABC123", [GA4]: "G-7QX1Z2K9" })).toEqual({
      gtm: "GTM-ABC123",
      ga4: "",
    });
    expect(analyticsIds({ [GA4]: "G-7QX1Z2K9" })).toEqual({ gtm: "", ga4: "G-7QX1Z2K9" });
  });
});

describe("skript matnlari", () => {
  test("ID skript ichiga xavfsiz joylashadi", () => {
    expect(gtmScript("GTM-ABC123")).toContain("'GTM-ABC123'");
    expect(gtmScript("GTM-ABC123")).toContain("googletagmanager.com/gtm.js");
    expect(ga4Script("G-7QX1Z2K9")).toContain("gtag('config','G-7QX1Z2K9')");
    expect(ga4Src("G-7QX1Z2K9")).toBe("https://www.googletagmanager.com/gtag/js?id=G-7QX1Z2K9");
  });
});

describe("analitik <head>ga ulangan", () => {
  const root = readFileSync("src/routes/__root.tsx", "utf8");
  const component = readFileSync("src/components/app/analytics.tsx", "utf8");

  test("tasdiq meta'si va AnalyticsScripts bitta joydan qo'shiladi", () => {
    expect(root).toContain("verificationMeta()");
    expect(root).toContain("<AnalyticsScripts />");
  });

  test("komponent yopiq bo'lganda hech narsa chizmaydi", () => {
    expect(component).toContain("analyticsIds(");
    expect(component).toContain("return null");
  });
});
