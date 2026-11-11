import { AsyncLocalStorage } from "node:async_hooks";

import { bindServerLangReader, type Lang } from "./i18n";
import { LEGAL_KINDS, LEGAL_PATHS } from "./legal";

const store = new AsyncLocalStorage<{ lang: Lang }>();

bindServerLangReader(() => store.getStore()?.lang ?? null);

/**
 * Google qoraqalpoqcha ko'rsin deb: ommaviy sahifalarning (`/`, `/pricing`,
 * `/b/<slug>` va huquqiy hujjatlar) server HTML'i `kaa` bilan quriladi, kabinet
 * esa avvalgidek o'zbekcha qoladi.
 */
const PUBLIC_KAA_PATHS = new RegExp(
  `^\\/(?:b\\/[^/]+|pricing|${LEGAL_KINDS.map((kind) => LEGAL_PATHS[kind].slice(1)).join("|")})?$`,
);

const KNOWN_LANGS: Lang[] = ["uz", "kaa", "ru", "en"];

function pick(value: string | null | undefined): Lang | null {
  const wanted = value?.trim().toLowerCase();
  return KNOWN_LANGS.find((lang) => lang === wanted) ?? null;
}

export function requestLang(request: Request): Lang {
  const url = new URL(request.url);
  const cookie = /(?:^|;\s*)ketaone-lang=([a-z]+)/.exec(request.headers.get("cookie") ?? "")?.[1];
  const chosen = pick(cookie) ?? pick(url.searchParams.get("lang"));
  if (chosen) return chosen;
  return PUBLIC_KAA_PATHS.test(url.pathname) ? "kaa" : "uz";
}

/** Butun SSR shu so'rovning tili ichida quriladi — ikki so'rov aralashmaydi. */
export function runWithRequestLang<T>(request: Request, work: () => T): T {
  return store.run({ lang: requestLang(request) }, work);
}
