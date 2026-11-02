// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { platformDefaultUrls, releaseRow } from "@/lib/distribution.functions";

const ANDROID_URL = "https://example.com/ketaclub.apk";
const WINDOWS_URL = "https://drive.google.com/uc?export=download&id=windows-setup";

describe("klub dasturi havolalari", () => {
  test("standart havolalar kodda emas — muhit o'zgaruvchilaridan olinadi", () => {
    expect(platformDefaultUrls(undefined, undefined)).toEqual({});
    expect(platformDefaultUrls("  ", "  ")).toEqual({});
    expect(platformDefaultUrls(ANDROID_URL, undefined)).toEqual({ android: ANDROID_URL });
    expect(platformDefaultUrls(undefined, WINDOWS_URL)).toEqual({ windows: WINDOWS_URL });
    expect(platformDefaultUrls(ANDROID_URL, WINDOWS_URL)).toEqual({
      android: ANDROID_URL,
      windows: WINDOWS_URL,
    });
  });

  test("muhitda havola bo'lmasa hech bir platforma tugma chizmaydi", () => {
    expect(releaseRow("android").url).toBe("");
    expect(releaseRow("windows").url).toBe("");
  });

  test("iOS va macOS platformalar ro'yxatdan tashqari — ular uchun fayl yo'q", () => {
    expect(platformDefaultUrls(ANDROID_URL, WINDOWS_URL)).not.toContainKeys(["ios", "macos"]);
  });

  test("qatori yo'q platforma sahifaga faqat o'z standarti bilan chiqadi", () => {
    const defaults = platformDefaultUrls(ANDROID_URL, WINDOWS_URL);
    expect(releaseRow("android", undefined, defaults.android ?? "").url).toBe(ANDROID_URL);
    expect(releaseRow("windows", undefined, defaults.windows ?? "").url).toBe(WINDOWS_URL);
  });

  test("biznes o'z havolasini yozsa — u muhitdagi standartdan ustun keladi", () => {
    const saved = releaseRow(
      "android",
      { url: ANDROID_URL, version: "1.2.0", instructions: "", updated_at: null },
      "https://owner.example/host-default.apk",
    );
    expect(saved.url).toBe(ANDROID_URL);
    expect(saved.version).toBe("1.2.0");
  });

  test("admin havolani bo'sh qilib saqlasa standart qaytib kelmaydi", () => {
    const saved = releaseRow(
      "android",
      { url: "", version: "", instructions: "", updated_at: "2026-11-01T10:00:00.000Z" },
      ANDROID_URL,
    );
    expect(saved.url).toBe("");
    expect(saved.updated_at).toBe("2026-11-01T10:00:00.000Z");
  });
});
