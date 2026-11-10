/**
 * Google Search Console tasdiqi va analitik yuklagich bir joyda. Qiymatlar build
 * paytida VITE_* muhit o'zgaruvchilaridan o'qiladi — sozlanmagan bo'lsa HTML'da
 * teglar umuman ko'rinmaydi, ya'ni sayt hozirgi holicha ishlaveradi.
 *
 * ID'lar faqat tekshirilgandan keyin skript matniga kiradi: bu yer xavfsizlik
 * chegarasi, shuning uchun istalgan satrni `<script>` ichiga yuborish mumkin emas.
 */
type Env = Record<string, string | undefined>;

const buildEnv: Env = import.meta.env ?? {};

function envValue(key: string, env: Env = buildEnv): string {
  return String(env[key] ?? "").trim();
}

/** GSC meta-tegi (`google-site-verification`), HTML-fayl yoki DNS o'rniga. */
export function gscSiteVerification(env?: Env): string {
  const value = envValue("VITE_GOOGLE_SITE_VERIFICATION", env);
  return /^[A-Za-z0-9_-]{10,}$/.test(value) ? value : "";
}

/** GTM konteyneri (`GTM-XXXXXX`). */
export function gtmId(env?: Env): string {
  const value = envValue("VITE_GTM_ID", env);
  return /^GTM-[A-Z0-9]{2,}$/.test(value) ? value : "";
}

/** GA4 o'lchash identifikatori (`G-XXXXXXX`). */
export function ga4Id(env?: Env): string {
  const value = envValue("VITE_GA4_MEASUREMENT_ID", env);
  return /^G-[A-Z0-9]{2,}$/.test(value) ? value : "";
}

/**
 * GTM konteyneri GA4 oqimlarini o'zi yubora oladi, shuning uchun ikkalasi birga
 * sozlangan bo'lsa faqat GTM yuklanadi — aks holda har bir tashrif ikki marta
 * sanaladi.
 */
export function analyticsIds(env?: Env): { gtm: string; ga4: string } {
  const gtm = gtmId(env);
  return { gtm, ga4: gtm ? "" : ga4Id(env) };
}

/** <head> uchun qo'shimcha meta'lar (bo'sh bo'lsa massiv band bo'lmaydi). */
export function verificationMeta(env?: Env): Array<Record<string, string>> {
  const token = gscSiteVerification(env);
  return token ? [{ name: "google-site-verification", content: token }] : [];
}

export function gtmScript(id: string): string {
  return `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`;
}

export function ga4Script(id: string): string {
  return `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');`;
}

export function ga4Src(id: string): string {
  return `https://www.googletagmanager.com/gtag/js?id=${id}`;
}
