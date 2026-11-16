import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Check, MessagesSquare, Send, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitPlatformFeedback } from "@/lib/feedback.functions";
import { t } from "@/lib/i18n";
import { friendlyError } from "@/lib/friendly-error";

const MESSAGE_LIMIT = 4000;

/**
 * Ommaviy murojaat formasi. Ism ixtiyoriy: bo'sh qoldirilsa xabar Super Admin
 * paneliga «Anonim» deb tushadi (`platform_feedback.author_name = NULL`).
 */
export function FeedbackPanel() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"suggestion" | "complaint">("suggestion");
  const [message, setMessage] = useState("");
  const [authorName, setAuthorName] = useState("");
  const [botField, setBotField] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const send = useServerFn(submitPlatformFeedback);

  const submit = async () => {
    setSending(true);
    try {
      await send({
        data: { kind, message, authorName: authorName.trim(), company: botField },
      });
      setSent(true);
      setMessage("");
      setAuthorName("");
      setBotField("");
    } catch (error) {
      toast.error(friendlyError(error, t("Yuborib bo'lmadi")));
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div id="feedback" className="clay-panel flex flex-col items-start gap-3 p-6 sm:p-8">
        <span className="grid size-11 place-items-center rounded-full bg-primary text-primary-foreground">
          <Check className="size-5" />
        </span>
        <h2 className="font-display text-2xl font-semibold">{t("Rahmat! Xabaringiz qabul qilindi.")}</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {t("Taklif va e'tirozlarni KetaOne jamoasi o'qib chiqadi — platforma shu javoblar bilan yaxshilanadi.")}
        </p>
        <Button
          variant="outline"
          className="rounded-full bg-card px-5"
          onClick={() => {
            setSent(false);
            setOpen(true);
          }}
        >
          {t("Yana bir murojaat yuborish")}
        </Button>
      </div>
    );
  }

  return (
    <div id="feedback" className="clay-panel p-6 sm:p-8">
      {/* Mavsum bezagi (`NyArt`) sahifa kovagining ichida absolute — u
         qatorning ustidan chiqib qoladi. Sarlavha qatori `z-10`da: tugma va
         matn hech qachon rasm ostida qolmaydi, rasm esa panelning o'z
         foni ustida ko'rina turadi. */}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
        <div className="flex gap-4">
          <span className="clay-inset grid size-11 shrink-0 place-items-center">
            <MessagesSquare className="size-5 text-foreground" />
          </span>
          <div>
            <h2 className="font-display text-2xl font-semibold">{t("Taklif va e'tirozlar")}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              {t(
                "KetaOne platformasini yanada yaxshilash uchun o'z fikr, taklif yoki e'tirozingizni yuboring. Ismingizni yozmasangiz — anonim jo'natiladi.",
              )}
            </p>
          </div>
        </div>
        {!open ? (
          <Button size="lg" className="rounded-full px-6" onClick={() => setOpen(true)}>
            {t("Fikr bildirish")} <ArrowRight className="ml-1 size-4" />
          </Button>
        ) : (
          <Button variant="ghost" size="sm" className="gap-1" onClick={() => setOpen(false)}>
            <X className="size-4" /> {t("Bekor qilish")}
          </Button>
        )}
      </div>

      {open ? (
        <div className="mt-6 space-y-4 border-t border-border pt-6">
          <div className="flex flex-wrap gap-2">
            {(["suggestion", "complaint"] as const).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={kind === option}
                onClick={() => setKind(option)}
                className={
                  "rounded-full px-4 py-2 text-sm font-medium transition-colors " +
                  (kind === option
                    ? "bg-primary text-primary-foreground"
                    : "clay-raised bg-card text-muted-foreground hover:text-foreground")
                }
              >
                {option === "suggestion" ? t("Taklif") : t("E'tiroz")}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <Label htmlFor="feedback-message">{t("Xabaringiz")}</Label>
            <Textarea
              id="feedback-message"
              rows={4}
              value={message}
              maxLength={MESSAGE_LIMIT}
              placeholder={t("Nima yaxshilanishi kerak yoki nimada shikoyatingiz bor?")}
              onChange={(event) => setMessage(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t("{v0} belgi", { v0: `${message.length}/${MESSAGE_LIMIT}` })}
            </p>
          </div>

          <div className="grid gap-3 sm:max-w-md">
            <div className="space-y-2">
              <Label htmlFor="feedback-name">{t("Ismingiz")}</Label>
              <Input
                id="feedback-name"
                value={authorName}
                maxLength={120}
                placeholder={t("Bo'sh qoldirsangiz — anonim")}
                onChange={(event) => setAuthorName(event.target.value)}
              />
            </div>
            {/* Honeypot: botlar to'ldiradi, odam ko'rmaydi. */}
            <input
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              value={botField}
              onChange={(event) => setBotField(event.target.value)}
              className="absolute size-0 opacity-0"
              style={{ position: "absolute", left: "-9999px" }}
            />
          </div>

          <Button
            size="lg"
            className="rounded-full px-6"
            disabled={message.trim().length < 5 || sending}
            onClick={() => void submit()}
          >
            <Send className="mr-1 size-4" /> {sending ? t("Yuborilmoqda…") : t("Yuborish")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
