import { createFileRoute } from "@tanstack/react-router";

type TelegramVoice = {
  file_id: string;
  duration?: number;
  mime_type?: string;
  file_size?: number;
};

type TelegramMessage = {
  message_id: number;
  text?: string;
  voice?: TelegramVoice;
  chat: { id: number; type: string };
  from?: { id: number; username?: string; first_name?: string; last_name?: string };
};

type TelegramUpdate = {
  update_id?: number;
  message?: TelegramMessage;
  edited_message?: TelegramMessage;
  callback_query?: {
    id: string;
    data?: string;
    from: { id: number; username?: string };
    message?: { chat: { id: number }; message_id?: number };
  };
};

/**
 * KetaOne report bot webhook. Answers Telegram in milliseconds and does the
 * report work in the background. Mijoz suhbati bu yerda yuritilmaydi — bot
 * faqat xodim/egaga xizmat qiladi: hisobot, qabullar va (matn yoki ovoz bilan)
 * biznes savollariga CRM ma'lumotlaridan javob.
 */
export const Route = createFileRoute("/api/public/telegram/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const [single, bot, perf, guard] = await Promise.all([
          import("@/lib/single-bot.server"),
          import("@/lib/telegram-report.server"),
          import("@/lib/perf.server"),
          import("@/lib/secure-compare.server"),
        ]);

        let token: string;
        try {
          token = single.singleBotToken();
        } catch (error) {
          console.error("[telegram-webhook] missing token", error);
          return Response.json({ ok: false, error: "bot_not_configured" }, { status: 500 });
        }

        const header = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
        // matchesSecret fail-closed: secret sozlanmagan bo'lsa bo'sh sarlavha ham rad etadi.
        if (!guard.matchesSecret(header, single.singleBotHeaderSecret(token))) {
          return new Response("Unauthorized", { status: 401 });
        }

        let update: TelegramUpdate;
        try {
          update = (await request.json()) as TelegramUpdate;
        } catch {
          return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
        }

        const callback = update.callback_query;
        const message = update.message ?? update.edited_message;

        const task = perf.runBackground(async () => {
          try {
            // Telegram javob kechiksa shu update'ni qayta yuboradi — ikkinchi marta
            // ishlash mijozga takroran xabar degani.
            if (!(await single.claimTelegramUpdate(update))) return;
            if (callback?.message?.chat?.id) {
              await bot.handleTelegramCallback({
                token,
                callbackId: callback.id,
                chatId: callback.message.chat.id,
                messageId: callback.message.message_id ?? 0,
                telegramUserId: String(callback.from.id),
                username: callback.from.username ?? null,
                data: callback.data ?? "",
              });
              return;
            }
            if (message?.from && message.text) {
              await bot.handleTelegramText({
                token,
                chatId: message.chat.id,
                telegramUserId: String(message.from.id),
                username: message.from.username ?? null,
                text: message.text,
                messageId: message.message_id,
              });
              return;
            }
            // Ovozli savol: yuklab olinadi → matnga aylanadi → xuddi yozgandek ishlanadi.
            if (message?.from && message.voice?.file_id) {
              await bot.handleTelegramVoice({
                token,
                chatId: message.chat.id,
                telegramUserId: String(message.from.id),
                username: message.from.username ?? null,
                messageId: message.message_id,
                voice: message.voice,
              });
            }
          } catch (error) {
            console.error("[telegram-webhook]", error);
            const chatId = callback?.message?.chat?.id ?? message?.chat.id;
            if (chatId) {
              await bot.sendMessage(token, chatId, bot.GENERIC_ERROR).catch(() => {});
            }
          }
        }, "telegram-report");

        if (!perf.hasWaitUntil()) {
          await task;
          await perf.drainBackground();
        }

        return Response.json({ ok: true });
      },
    },
  },
});
