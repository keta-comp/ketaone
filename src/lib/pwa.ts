/**
 * PWA: ishga tushganda service worker'ni ulash.
 *
 * Dev rejimida ulanmaydi — aks holda issiq almashtirishda eski bundle keshda
 * qolib ketadi va o'zgarish ko'rinmaydi. Ilova HTTPS'da turadi (keta.one),
 * shu sababli mikrofon ham ruxsat so'ray oladi.
 */
export const SERVICE_WORKER_URL = "/sw.js";

/** Production + brauzer qo'llab-quvvatlasa — shundagina ulanadi. */
export function shouldRegisterServiceWorker(input: { prod: boolean; supported: boolean }): boolean {
  return input.prod && input.supported;
}

export function registerServiceWorker(): void {
  if (typeof window === "undefined") return;
  if (
    !shouldRegisterServiceWorker({
      prod: Boolean(import.meta.env?.PROD),
      supported: "serviceWorker" in navigator,
    })
  ) {
    return;
  }
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(SERVICE_WORKER_URL).catch((error) => {
      console.error("[pwa] service worker ulanmadi", error);
    });
  });
}
