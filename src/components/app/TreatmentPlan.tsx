import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus, Printer } from "lucide-react";

import { Metric } from "@/components/app/DentalChart";
import { useCustomerLinkedRecords } from "@/components/app/CustomerLinkedRecords";
import { ReceiptSheet } from "@/components/app/ReceiptSheet";
import { Button } from "@/components/ui/button";
import {
  displayDate,
  stageStyle,
  treatmentStagesForPatient,
  treatmentSummary,
  type TreatmentStage,
} from "@/lib/dental";
import { formatMoney } from "@/lib/types";
import { t } from "@/lib/i18n";
import { buildReceipt } from "@/lib/receipt";
import { useSectionVisibility } from "@/lib/section-visibility";
import { cn } from "@/lib/utils";

/**
 * Treatment plan of one patient, read from the CRM rows of the plan module
 * (`davolash` in stomatology, `davolash_rejasi` in the clinic). Prices, stages and
 * payments already live in those rows, so the panel adds no table and can never
 * disagree with the CRM editor.
 */
export function TreatmentPlan({
  customerId,
  patientName,
  moduleKey,
}: {
  customerId: string;
  patientName: string;
  moduleKey: string;
}) {
  const linked = useCustomerLinkedRecords(customerId);
  const { businessName } = useSectionVisibility();
  const [receiptOpen, setReceiptOpen] = useState(false);
  const rows = (linked.data ?? []).filter((row) => row.moduleKey === moduleKey);
  const stages = treatmentStagesForPatient(rows, customerId);
  const summary = treatmentSummary(stages);

  const openModule = (
    <Link
      to="/dashboard/crm/$moduleKey"
      params={{ moduleKey }}
      className="text-xs font-medium text-primary underline underline-offset-4"
    >
      {t("Barcha yozuvlar")}
    </Link>
  );

  if (linked.isPending) {
    return <p className="clay-panel p-5 text-sm text-muted-foreground">{t("Yuklanmoqda…")}</p>;
  }

  const progress = summary.total === 0 ? 0 : Math.round((summary.done / summary.total) * 100);
  // Kvitansiya shu paneldagi qatorlardan yig'iladi: ekrandagi summa bilan qog'ozdagi
  // summa bir manbali, ikkinchi hisob yo'q.
  const receipt =
    stages.length === 0
      ? null
      : buildReceipt({ business: businessName, patient: patientName, customerId, stages });

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-4">
        <Metric label={t("Reja bo‘yicha")} value={formatMoney(summary.price, "UZS")} />
        <Metric label={t("To‘langan")} value={formatMoney(summary.paid, "UZS")} />
        <Metric label={t("Qarzdorlik")} value={formatMoney(summary.debt, "UZS")} tone="alert" />
        <Metric label={t("Bajarilgan bosqichlar")} value={`${summary.done} / ${summary.total}`} />
      </div>

      {summary.total > 0 ? (
        <div
          className="h-1.5 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t("Rejaning bajarilishi")}
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      ) : null}

      <section className="clay-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">{t("Davolash bosqichlari")}</p>
            <p className="text-xs text-muted-foreground">
              {summary.remaining === 0
                ? t("Barcha bosqichlar yakunlangan.")
                : t("Qolgan bosqichlar: {v0}", { v0: summary.remaining })}
              {summary.credit > 0
                ? ` • ${t("Oldindan to‘lov")} ${formatMoney(summary.credit, "UZS")}`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {openModule}
            {stages.length > 0 ? (
              <Button size="sm" variant="outline" onClick={() => setReceiptOpen(true)}>
                <Printer className="size-4" /> {t("Kvitansiya chop etish")}
              </Button>
            ) : null}
            <Button asChild size="sm" variant="outline">
              <Link
                to="/dashboard/crm/$moduleKey"
                params={{ moduleKey }}
                search={{
                  new: "1",
                  field: "bemor",
                  value: patientName || undefined,
                  valueId: customerId,
                }}
              >
                <Plus className="size-4" /> {t("Bosqich qo‘shish")}
              </Link>
            </Button>
          </div>
        </div>

        {stages.length === 0 ? (
          <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
            {t(
              "Hozircha davolash rejasi bo‘sh. Odontogrammadagi tavsiyani shu yerdan bosqichga aylantiring.",
            )}
          </p>
        ) : (
          stages.map((stage) => <StageRow key={stage.id} stage={stage} moduleKey={moduleKey} />)
        )}
      </section>

      {receipt ? (
        <ReceiptSheet
          receipt={receipt}
          open={receiptOpen}
          onOpenChange={setReceiptOpen}
        />
      ) : null}
    </div>
  );
}

function StageRow({ stage, moduleKey }: { stage: TreatmentStage; moduleKey: string }) {
  const details = [
    stage.due ? `${t("Muddat")}: ${displayDate(stage.due)}` : null,
    stage.start ? `${t("Boshlanish")}: ${displayDate(stage.start)}` : null,
    stage.doctor || null,
    stage.note || null,
  ].filter(Boolean);

  return (
    <div className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">
          {t(stage.service || "Muolaja")}
          {stage.tooth ? ` — ${t("Tish {v0}", { v0: stage.tooth })}` : ""}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {details.join(" • ") || t("Qo‘shimcha ma’lumot yo‘q")}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <div className="flex items-center gap-2">
          <span
            className={cn("rounded-full border px-2 py-0.5 text-[11px]", stageStyle(stage.stage))}
          >
            {t(stage.stage || "Rejalashtirildi")}
          </span>
          <Link
            to="/dashboard/crm/$moduleKey"
            params={{ moduleKey }}
            className="text-xs font-medium text-primary underline underline-offset-4"
          >
            {t("Ochish")}
          </Link>
        </div>
        <p className="text-xs tabular-nums text-muted-foreground">
          {formatMoney(stage.paid, "UZS")} / {formatMoney(stage.price, "UZS")}
        </p>
        {stage.debt > 0 ? (
          <p className="text-xs font-medium tabular-nums text-rose-600">
            {t("Qarzdorlik")}: {formatMoney(stage.debt, "UZS")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
