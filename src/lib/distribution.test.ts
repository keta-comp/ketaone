// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { platformDefaultUrls, releaseRow } from "@/lib/distribution.functions";

const DEFAULT_URL = "https://example.com/ketaclub.apk";

describe("klub dasturi havolalari", () => {
  test("standart havola kodda emas — KLUB_PROGRAM_URL muhit o'zgaruvchisidan olinadi", () => {
    expect(platformDefaultUrls(undefined)).toEqual({});
    expect(platformDefaultUrls("  ")).toEqual({});
    expect(platformDefaultUrls(DEFAULT_URL)).toEqual({ android: DEFAULT_URL });
  });

  test("muhitda havola bo'lmasa Android uchun ham tugma chizilmaydi", () => {
    expect(releaseRow("android").url).toBe("");
    expect(releaseRow("windows").url).toBe("");
    expect(releaseRow("macos").url).toBe("");
    expect(releaseRow("ios").url).toBe("");
  });

  test("qatori yo'q platforma sahifaga faqat o'z standarti bilan chiqadi", () => {
    const defaults = platformDefaultUrls(DEFAULT_URL);
    expect(releaseRow("android", undefined, defaults.android ?? "").url).toBe(DEFAULT_URL);
    // Windows/macOS uchun standart yo'q — APK'ni «Windows» tugmasi ostida bermaymiz.
    expect(releaseRow("windows", undefined, defaults.windows ?? "").url).toBe("");
  });

  test("biznes o'z havolasini yozsa — u muhitdagi standartdan ustun keladi", () => {
    const saved = releaseRow(
      "android",
      { url: DEFAULT_URL, version: "1.2.0", instructions: "", updated_at: null },
      "https://owner.example/host-default.apk",
    );
    expect(saved.url).toBe(DEFAULT_URL);
    expect(saved.version).toBe("1.2.0");
  });

  test("admin havolani bo'sh qilib saqlasa standart qaytib kelmaydi", () => {
    const saved = releaseRow(
      "android",
      { url: "", version: "", instructions: "", updated_at: "2026-11-01T10:00:00.000Z" },
      DEFAULT_URL,
    );
    expect(saved.url).toBe("");
    expect(saved.updated_at).toBe("2026-11-01T10:00:00.000Z");
  });
});
