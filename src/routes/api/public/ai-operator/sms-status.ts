import { createFileRoute } from "@tanstack/react-router";

/**
 * smsxabarnoma.uz webhook'i: SMS holati o'zgarganda shlyuz bu manzilga POST
 * qiladi (3 urinish). Kalit `?t=` yoki `x-webhook-secret` sarlavhasida keladi;
 * sozlanmagan muhitda istalgan POST rad etiladi — shlyuz imzo yubormaydi.
 */
export const Route = createFileRoute("/api/public/ai-operator/sms-status")({
  server: {
    handlers: {
      POST: receive,
    },
  },
});

async function receive({ request }: { request: Request }) {
  const { smsWebhookAuthorized, parseSmsWebhook } = await import("@/lib/ai-operator.sms.server");
  if (!(await smsWebhookAuthorized(request))) return new Response("Unauthorized", { status: 401 });

  const payload = await request.json().catch(() => null);
  const event = parseSmsWebhook(payload);
  if (!event) return Response.json({ ok: false, error: "Jism o'qilmadi" }, { status: 400 });

  const { supabaseAdmin } = await import("@/lib/platform.server");
  const { applySmsStatusEvent } = await import("@/lib/ai-operator.server");
  const applied = await applySmsStatusEvent(supabaseAdmin, event);
  // Topilmagan yozuv ham 200: shlyuz keraksiz qayta urinishlarni to'xtatsin.
  return Response.json({ ok: true, applied });
}
