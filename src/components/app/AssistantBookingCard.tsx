import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { confirmAssistantBooking } from "@/lib/assistant-booking.functions";
import { isExpired, isInPast, proposalRows, type BookingProposal } from "@/lib/assistant-booking";
import { t } from "@/lib/i18n";
import { friendlyError } from "@/lib/friendly-error";

/**
 * AI yordamchining qabul taklifi: bazaga yozilmagan holat.
 *
 * Nega kartochka: «bu odamni ertaga 15:00 ga yoz» degan buyruq o'zi bajarilib
 * qolsa, qabulxona bilmay qoladigan xato yozuv paydo bo'ladi. Shuning uchun
 * bu yerda faqat birorta tugma bosilganda yoziladi — «Tasdiqlab yozish».
 */
export function AssistantBookingCard({
  proposal,
  onDone,
}: {
  proposal: BookingProposal;
  onDone?: () => void;
}) {
  const confirm = useServerFn(confirmAssistantBooking);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  const stale = isExpired(proposal) || isInPast(proposal);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await confirm({ data: proposal });
      setSaved(true);
      toast.success(t("Qabul yozildi"));
      // Qabullar sahifasi va bo'sh vaqtlar shu qatordan keyin yangilanadi.
      queryClient.invalidateQueries({ queryKey: ["appointments"] });
      queryClient.invalidateQueries({ queryKey: ["free-slots"] });
      onDone?.();
    } catch (caught) {
      setError(friendlyError(caught, t("Amalga oshmadi")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="clay-inset w-full space-y-3 rounded-2xl p-4 text-left">
      <p className="flex items-center gap-2 font-display text-sm">
        <Check className="size-4 shrink-0 text-primary" />
        {t("Qabulga yozish taklifi")}
      </p>

      <dl className="space-y-1.5">
        {proposalRows(proposal).map((row) => (
          <div key={row.label} className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <dt className="min-w-24 text-muted-foreground">{t(row.label)}</dt>
            <dd className="font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>

      {proposal.warnings.length ? (
        <ul className="space-y-1">
          {proposal.warnings.map((warning) => (
            <li
              key={warning}
              className="flex items-start gap-2 text-xs text-amber-600 dark:text-amber-400"
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              <span>{warning}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {stale ? (
        <p className="text-xs text-destructive">
          {t("Bu vaqt o‘tib ketdi — qabulni qayta so‘rang.")}
        </p>
      ) : null}

      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {saved ? (
        <p className="flex items-center gap-2 text-sm">
          <Check className="size-4 text-primary" /> {t("Qabul yozildi")}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || stale} onClick={() => void save()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            {t("Tasdiqlab yozish")}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onDone?.()}>
            <X className="size-4" /> {t("Bekor qilish")}
          </Button>
        </div>
      )}
    </div>
  );
}
