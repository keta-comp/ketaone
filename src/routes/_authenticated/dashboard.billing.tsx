import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { PageHeader, StatusBadge } from "@/components/app/primitives";
import { Button } from "@/components/ui/button";
import { computeAccess, daysLeft, PRICE_FAMILIES, type Feature, type PeriodKey, type PlanKey } from "@/lib/billing";
import { createCheckout, getBilling } from "@/lib/billing.functions";
import { formatMoney } from "@/lib/types";
import { t } from "@/lib/i18n";
import { friendlyError } from "@/lib/friendly-error";

export const Route = createFileRoute("/_authenticated/dashboard/billing")({
  head: () => ({
    meta: [
      { title: t("Tarif va to‘lov — KetaOne") },
      { name: "description", content: t("Tarifni tanlang va Payme yoki Click orqali to‘lang.") },
      { property: "og:title", content: t("Tarif va to‘lov — KetaOne") },
      { property: "og:description", content: t("Tarifni tanlang va Payme yoki Click orqali to‘lang.") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BillingPage,
});

const FEATURE_LABELS: Record<Feature, string> = {
  ai_assistant: "AI yordamchi",
  excel_export: "Excel eksport",
  telegram_reports: "Telegram hisobotlar",
  advanced_analytics: "Ilg‘or analitika",
};

const PERIODS: PeriodKey[] = ["month", "year"];

export function useBilling() {
  const fetchBilling = useServerFn(getBilling);
  return useQuery({ queryKey: ["billing"], queryFn: () => fetchBilling(), staleTime: 60_000 });
}

function BillingPage() {
  const q = useBilling();
  const checkout = useServerFn(createCheckout);
  const [busy, setBusy] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodKey>("month");
  const b = q.data;
  const access = b ? computeAccess(b) : null;
  const activeName = b ? b.catalog.find((c) => c.plan === b.plan)?.name : null;

  const pay = async (plan: PlanKey, provider: "payme" | "click") => {
    setBusy(plan + provider);
    try {
      const { url } = await checkout({
        data: { plan, period, provider, returnUrl: `${window.location.origin}/dashboard/billing` },
      });
      window.location.href = url;
    } catch (e) {
      toast.error(friendlyError(e instanceof Error ? t(e.message) : "", t("Xatolik")));
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title={t("Tarif va to‘lov")}
        description={
          b
            ? t("{v0} uchun narxlar · Ro‘yxatdan o‘tgach {n} kun bepul", {
                v0: t(PRICE_FAMILIES[b.family].name),
                n: b.trial_days,
              })
            : t("Narxlar sohangiz bo‘yicha hisoblanadi.")
        }
      />

      {b && (
        <div className="clay-panel p-5">
          {access === "trial" && (
            <p className="font-medium">{t("Bepul sinov: {n} kun qoldi", { n: daysLeft(b.trial_ends_at) })}</p>
          )}
          {access === "active" && (
            <p className="font-medium">
              {t("Faol tarif: {plan}", { plan: activeName ?? b.plan ?? "—" })} ·{" "}
              {t("{n} kun qoldi", { n: daysLeft(b.subscription_ends_at) })}
            </p>
          )}
          {access === "expired" && (
            <p className="font-medium">{t("Bepul muddat tugadi. CRMdan foydalanish uchun tarifni to‘lang.")}</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <Button
            key={p}
            size="sm"
            variant={period === p ? "default" : "outline"}
            onClick={() => setPeriod(p)}
          >
            {p === "month" ? t("Oylik") : t("Yillik — 2 oy bepul")}
          </Button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {b?.catalog.map((plan) => (
          <div key={plan.plan} className="clay-panel flex flex-col gap-4 p-6">
            <div>
              <h3 className="text-xl font-semibold">{plan.name}</h3>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {formatMoney(plan.prices[period], t("so‘m"))}
                <span className="text-sm font-normal text-muted-foreground">
                  {" "}
                  / {period === "month" ? t("oy") : t("yil")}
                </span>
              </p>
              {period === "year" ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("Har oyiga {v0}", { v0: formatMoney(Math.round(plan.prices.year / 12), t("so‘m")) })}
                </p>
              ) : null}
            </div>
            <ul className="flex-1 space-y-2 text-sm">
              <li className="flex gap-2">
                <Check className="size-4 shrink-0" />
                {t("{v0}: {v1}", { v0: t(b.meters.staff), v1: plan.limits.staff ?? t("cheksiz") })}
              </li>
              <li className="flex gap-2">
                <Check className="size-4 shrink-0" />
                {t("{v0}: {v1}", { v0: t(b.meters.records), v1: plan.limits.records ?? t("cheksiz") })}
              </li>
              {plan.features.map((f) => (
                <li key={f} className="flex gap-2">
                  <Check className="size-4 shrink-0" /> {t(FEATURE_LABELS[f])}
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-2">
              <Button disabled={!b.providers.payme || !!busy} onClick={() => pay(plan.plan, "payme")}>
                Payme
              </Button>
              <Button variant="outline" disabled={!b.providers.click || !!busy} onClick={() => pay(plan.plan, "click")}>
                Click
              </Button>
            </div>
          </div>
        ))}
        {!b && <div className="clay-panel p-6 text-sm text-muted-foreground">{t("Yuklanmoqda…")}</div>}
      </div>
      {b && !b.providers.payme && !b.providers.click ? (
        <p className="text-sm text-muted-foreground">
          {t("To‘lov tizimlari hali ulanmagan — tarifni faollashtirish uchun qo‘llab-quvvatlashga yozing.")}
        </p>
      ) : null}

      {b && b.invoices.length > 0 && (
        <div className="clay-panel p-4">
          <h3 className="mb-3 font-semibold">{t("To‘lovlar tarixi")}</h3>
          <div className="space-y-2 text-sm">
            {b.invoices.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between gap-2">
                <span>
                  #{inv.invoice_no} · {b.catalog.find((c) => c.plan === inv.plan)?.name ?? inv.plan} ·{" "}
                  {inv.period === "year" ? t("yillik") : t("oylik")} · {inv.provider}
                </span>
                <span className="tabular-nums">{formatMoney(inv.amount, t("so‘m"))}</span>
                <StatusBadge value={inv.status} />
                <span className="text-xs text-muted-foreground">{new Date(inv.created_at).toLocaleDateString("uz-UZ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
