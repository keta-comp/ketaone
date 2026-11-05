/**
 * Hosting platformidagi domain redirect'i `307 Temporary` beradi, Google esa
 * bir xil manzilni `301/308` deb ko'rsa belgilarni to'liq uzatadi. Shuning uchun
 * www → apex yo'naltirishini ilova o'zi, doimiy 308 bilan bajaradi.
 */
const CANONICAL_HOST = "keta.one";

/** Faqat boshqa mezbonlar apex'ga ko'chadi; preview va lokal host'lar tegilmaydi. */
const REDIRECT_HOSTS = new Set(["www.keta.one"]);

/** `Host` sarlavhasidagi port (lokal testlar) qisqartirib tashlanadi. */
function requestHost(host: string | null): string {
  return (host ?? "").trim().toLowerCase().replace(/:\d+$/, "");
}

export function canonicalHostRedirect(request: Request): Response | null {
  if (!REDIRECT_HOSTS.has(requestHost(request.headers.get("host")))) return null;

  const target = new URL(request.url);
  target.protocol = "https:";
  target.host = CANONICAL_HOST;

  return new Response(null, { status: 308, headers: { location: target.toString() } });
}
