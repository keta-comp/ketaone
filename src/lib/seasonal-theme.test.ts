// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { seasonTheme } from "./seasonal-theme";

function date(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}

describe("Yangi yil mavsumi", () => {
  test("16-noyabrdan 15-yanvargacha teri yonadi", () => {
    expect(seasonTheme(date("2026-11-16"))).toBe("newyear");
    expect(seasonTheme(date("2026-11-30"))).toBe("newyear");
    expect(seasonTheme(date("2026-12-01"))).toBe("newyear");
    expect(seasonTheme(date("2026-12-31"))).toBe("newyear");
    expect(seasonTheme(date("2027-01-01"))).toBe("newyear");
    expect(seasonTheme(date("2027-01-15"))).toBe("newyear");
  });

  test("mavsumdan tashqarida sahifa o'zining oq-qora ko'rinishida qoladi", () => {
    expect(seasonTheme(date("2026-11-15"))).toBeNull();
    expect(seasonTheme(date("2026-10-01"))).toBeNull();
    expect(seasonTheme(date("2027-01-16"))).toBeNull();
    expect(seasonTheme(date("2027-02-01"))).toBeNull();
    expect(seasonTheme(date("2027-07-04"))).toBeNull();
  });

  test("demo havolasi mavsumni kutmaydi, «off» esa o'chiradi", () => {
    expect(seasonTheme(date("2026-06-01"), "newyear")).toBe("newyear");
    expect(seasonTheme(date("2026-12-20"), "off")).toBeNull();
    // Boshqa yozuv — havolatga kirib kelgan begona parametr — qoidani buzmaydi.
    expect(seasonTheme(date("2026-12-20"), "katta")).toBe("newyear");
    expect(seasonTheme(date("2026-11-15"), undefined)).toBeNull();
  });
});
