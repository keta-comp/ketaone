import { createFileRoute } from "@tanstack/react-router";

/**
 * AI Operator skanerini ishga tushiradi. Scheduler (vercel.json) har 15 daqiqada
 * GET/POST qiladi; kalit `x-cron-secret` yoki `Authorization: Bearer` orqali.
 * Tasdiqlanmagan so'rov hech narsa yubormaydi.
 */
export const Route = createFileRoute("/api/public/ai-operator/scan")({
  server: {
    handlers: {
      GET: run,
      POST: run,
    },
  },
});

async function run({ request }: { request: Request }) {
  const { cronAuthorized } = await import("@/lib/secure-compare.server");
  if (!cronAuthorized(request)) return new Response("Unauthorized", { status: 401 });

  const { supabaseAdmin } = await import("@/lib/platform.server");
  const { runOperatorScan } = await import("@/lib/ai-operator.server");
  const result = await runOperatorScan(supabaseAdmin, new Date());
  return Response.json({ ok: !result.error, ...result });
}
