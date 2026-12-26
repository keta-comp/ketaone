// @ts-nocheck
/**
 * `runtime-env` — kalitlarni o'qishning bitta nuqtasi.
 *
 * Nega test: Cloudflare Workers'da javob qaytarilgandan keyin ishlaydigan
 * vazifalarda (`waitUntil` — Telegram boti) `process.env` bo'sh qaytadi. Bitta
 * manbadan o'qimasak yordamchi «kalit sozlanmagan» deb javobsiz qoladi — xuddi
 * production'da bo'lgani kabi.
 */
import { expect, test, describe } from "bun:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { readEnv, runtimeEnv } from "./runtime-env";

const LIB = fileURLToPath(new URL("./", import.meta.url));

function withEnv(bindings: Record<string, unknown>, run: () => void) {
  const had = Object.prototype.hasOwnProperty.call(globalThis, "__env__");
  const before = had ? (globalThis as any).__env__ : undefined;
  (globalThis as any).__env__ = bindings;
  try {
    run();
  } finally {
    if (had) (globalThis as any).__env__ = before;
    else delete (globalThis as any).__env__;
  }
}

describe("runtime env", () => {
  test("process.env'da yo'q kalit binding'dan olinadi", () => {
    withEnv({ KETA_TEST_KEY: "binding-qiymati" }, () => {
      delete process.env["KETA_TEST_KEY"];
      expect(runtimeEnv()["KETA_TEST_KEY"]).toBe("binding-qiymati");
      expect(readEnv("KETA_TEST_KEY")).toBe("binding-qiymati");
    });
  });

  test("process.env'dagi to'liq qiymat binding'dan ustun", () => {
    withEnv({ KETA_TEST_KEY: "binding" }, () => {
      process.env["KETA_TEST_KEY"] = "jarayon";
      try {
        expect(readEnv("KETA_TEST_KEY")).toBe("jarayon");
      } finally {
        delete process.env["KETA_TEST_KEY"];
      }
    });
  });

  test("bo'sh process.env qiymati binding'ni yashirmaydi", () => {
    withEnv({ KETA_TEST_KEY: "binding" }, () => {
      process.env["KETA_TEST_KEY"] = "";
      try {
        expect(readEnv("KETA_TEST_KEY")).toBe("binding");
      } finally {
        delete process.env["KETA_TEST_KEY"];
      }
    });
  });

  test("binding'dagi matn bo'lmagan qiymatlar e'tiborsiz qoldiriladi", () => {
    withEnv(
      { HYPERDRIVE: { connectionString: "x" }, KETA_TEST_NUM: 7, KETA_TEST_FLAG: true },
      () => {
        expect(runtimeEnv()["HYPERDRIVE"]).toBeUndefined();
        expect(readEnv("KETA_TEST_NUM")).toBe("7");
        expect(readEnv("KETA_TEST_FLAG")).toBe("true");
      },
    );
  });

  test("binding bo'lmasa xato qilmaydi", () => {
    delete (globalThis as any).__env__;
    expect(readEnv("KETA_TEST_YO'Q")).toBe("");
    expect(runtimeEnv()["KETA_TEST_YO'Q"]).toBeUndefined();
  });
});

describe("kalitlar bitta nuqtadan o'qiladi", () => {
  // To'g'ridan-to'g'ri `process.env` qatorlari fon vazifasida ko'rinasan bo'ladi.
  const directRead =
    /process\.env\["(GEMINI_API_KEY|OPENROUTER_API_KEY|LOVABLE_API_KEY|TELEGRAM_BOT_TOKEN)"\]/;

  for (const file of ["ai-gateway.server.ts", "voice-stt.server.ts", "single-bot.server.ts"]) {
    test(`${file} kalitni runtime-env orqali oladi`, () => {
      const source = readFileSync(`${LIB}${file}`, "utf8");
      expect(source, file).not.toMatch(directRead);
      expect(source, file).toContain("runtime-env");
    });
  }
});
