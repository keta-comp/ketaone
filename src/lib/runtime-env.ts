/**
 * Muhit o'zgaruvchilarini o'qishning bitta nuqtasi.
 *
 * Cloudflare Workers'da `process.env` so'rov davomida to'la bo'ladi, lekin
 * javob qaytarilgandan keyin ishlaydigan vazifalarda (`waitUntil` — Telegram
 * boti, fon hisobotlari) bo'sh qaytishi mumkin: kalit ko'rinmaydi va
 * yordamchi «javob bermaydi». Nitro har so'rovda binding'larni
 * `globalThis.__env__` ga yozadi — kalitlar shu ikki manbadan o'qiladi.
 *
 * Brauzerda `process` yo'q: funksiya bo'sh obyekt qaytaradi.
 */

type EnvRecord = Record<string, string | undefined>;

function fromBindings(): EnvRecord {
  const raw = (globalThis as { __env__?: unknown }).__env__;
  if (!raw || typeof raw !== "object") return {};
  const out: EnvRecord = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === "string") out[key] = value;
    else if (typeof value === "number" || typeof value === "boolean") out[key] = String(value);
  }
  return out;
}

function fromProcess(): EnvRecord {
  if (typeof process === "undefined") return {};
  return (process.env ?? {}) as EnvRecord;
}

/** Birlashtirilgan muhit: bindinglar asos, bo'sh bo'lmagan `process.env` uni bosadi. */
export function runtimeEnv(): EnvRecord {
  const merged: EnvRecord = { ...fromBindings() };
  for (const [key, value] of Object.entries(fromProcess())) {
    if (value) merged[key] = value;
  }
  return merged;
}

/** Bo'sh va belgilanmagan bir xil qaytadi — kalit yo'q. */
export function readEnv(name: string): string {
  return (runtimeEnv()[name] ?? "").trim();
}
