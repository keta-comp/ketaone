/*
 * KetaOne service worker — PWA uchun statik fayllarni saqlaydi.
 *
 * Nega HTML va /api keshlanmaydi: sahifalar SSR orqali foydalanuvchining o'z
 * ma'lumoti bilan chiqadi. Bitta telefon brauzerida ikkinchi xodim kirsa,
 * keshlangan hisobot birinchi xodimning raqamlarini ko'rsatib qo'yishi mumkin.
 * Shuning uchun offline rejim — faqat ikonka, shrift va JS/CSS.
 */

const CACHE = "ketaone-static-v1";
const CORE = ["/manifest.webmanifest", "/icons/app-icon.png", "/favicon.png"];

// Tenant ma'lumoti chiqadigan yo'llar — keshga umuman kirmaydi.
const PRIVATE_PREFIXES = [
  "/api/",
  "/auth/",
  "/dashboard",
  "/super-admin",
  "/ustoz",
  "/onboarding",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .catch(() => {})
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

function isPrivate(pathname) {
  return PRIVATE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") return;
  if (isPrivate(url.pathname)) return;
  if (url.pathname === "/sw.js") return;

  const staticAsset =
    url.pathname.startsWith("/_build/") ||
    url.pathname.startsWith("/assets/") ||
    /\.(?:js|css|woff2?|png|jpe?g|webp|svg|webmanifest)$/i.test(url.pathname);
  if (!staticAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => cached);
    }),
  );
});
