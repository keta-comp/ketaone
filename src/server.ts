import "./lib/error-capture";

import { canonicalHostRedirect } from "./lib/canonical-host";
import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { runWithRequestLang } from "./lib/request-lang.server";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response, route: string): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  const error = consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`);
  console.error(error);
  await reportError(error, route, response.status);
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

// Dynamic import keeps the .server module out of anything that is not the server entry.
async function reportError(error: unknown, route: string, status: number) {
  try {
    const { captureError } = await import("./lib/error-events.server");
    await captureError({ error, route, status });
  } catch {
    // Monitoring must never take down a response.
  }
}

function requestRoute(request: Request): string {
  try {
    return new URL(request.url).pathname;
  } catch {
    return "unknown";
  }
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// CSP`ni to'liq qo'ymaymiz: SSR inline uslublar va Vite asset quvuri sinadi.
// frame-ancestors/base-uri/form-action esa framing va tashqi forma hujumlarini bosadi.
const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "content-security-policy": "frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
  // `microphone=(self)` shart: ovozli CRM mikrofonni shu hujjatdan so'raydi.
  // `microphone=()` bo'lsa brauzer umuman ruxsat so'ramaydi — getUserMedia
  // darhol rad etiladi, foydalanuvchi esa hech narsa ko'rmaydi.
  "permissions-policy": "geolocation=(self), camera=(), microphone=(self)",
};

function withSecurityHeaders(response: Response, request: Request): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  if (new URL(request.url).protocol === "https:") {
    headers.set("strict-transport-security", "max-age=15552000; includeSubDomains");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const offHost = canonicalHostRedirect(request);
      if (offHost) return offHost;
      // Expose the platform execution context so background work (Telegram AI
      // processing) survives after the response is returned.
      if (ctx && typeof (ctx as { waitUntil?: unknown }).waitUntil === "function") {
        (globalThis as unknown as Record<string, unknown>)["__lovableExecutionCtx"] = ctx;
      }
      const handler = await getServerEntry();
      const response = await runWithRequestLang(request, () => handler.fetch(request, env, ctx));
      return withSecurityHeaders(
        await normalizeCatastrophicSsrResponse(response, requestRoute(request)),
        request,
      );
    } catch (error) {
      console.error(error);
      await reportError(error, requestRoute(request), 500);
      return withSecurityHeaders(
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
        request,
      );
    }
  },
};
