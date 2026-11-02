import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";

import { useCustomerLinkedRecords } from "@/components/app/CustomerLinkedRecords";
import { AttachmentCell } from "@/components/app/CrmAttachment";
import { Metric } from "@/components/app/DentalChart";
import { Button } from "@/components/ui/button";
import {
  displayDate,
  documentCountsByType,
  documentsForPatient,
  documentsWithFiles,
  type MedicalDocument,
} from "@/lib/dental";
import { t } from "@/lib/i18n";

/**
 * Rentgen, KT va boshqa tibbiy hujjatlar — bemor profilida, shu bemorga bog'langan
 * CRM qatorlaridan o'qiladi (`rentgen` stomatologiyada, `hujjatlar` klinikada). Fayl
 * kodga nusxalanmaydi: hamma havola xususiylashtirilgan storage orqali, qisqa muddatli
 * imzolangan link bilan ochiladi, kirish huquqi serverda qayta tekshiriladi.
 */
export function PatientDocuments({
  customerId,
  patientName,
  moduleKey,
}: {
  customerId: string;
  patientName: string;
  moduleKey: string;
}) {
  const linked = useCustomerLinkedRecords(customerId);
  const rows = (linked.data ?? []).filter((row) => row.moduleKey === moduleKey);
  const documents = documentsForPatient(rows, customerId);
  const types = documentCountsByType(documents);

  if (linked.isPending) {
    return <p className="clay-panel p-5 text-sm text-muted-foreground">{t("Yuklanmoqda…")}</p>;
  }

  const latest = documents[0]?.date || documents[0]?.createdAt || "";

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        <Metric label={t("Hujjatlar")} value={String(documents.length)} />
        <Metric label={t("Fayl biriktirilgan")} value={String(documentsWithFiles(documents))} />
        <Metric
          label={t("Oxirgi hujjat")}
          value={latest ? displayDate(latest) || latest : t("Hozircha yo‘q")}
        />
      </div>

      {types.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {types.map((group) => (
            <span
              key={group.type || "—"}
              className="clay-inset rounded-full px-2.5 py-1 text-[11px] text-muted-foreground"
            >
              {t(group.type || "Hujjat")} · {group.count}
            </span>
          ))}
        </div>
      ) : null}

      <section className="clay-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">{t("Rentgen va hujjatlar")}</p>
          <div className="flex items-center gap-2">
            <Link
              to="/dashboard/crm/$moduleKey"
              params={{ moduleKey }}
              className="text-xs font-medium text-primary underline underline-offset-4"
            >
              {t("Barcha yozuvlar")}
            </Link>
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
                <Plus className="size-4" /> {t("Hujjat qo‘shish")}
              </Link>
            </Button>
          </div>
        </div>

        {documents.length === 0 ? (
          <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
            {t("Hujjatlar bo‘sh. Yangi rentgen yoki hujjatni shu bemorga bog‘lab saqlang.")}
          </p>
        ) : (
          documents.map((doc) => (
            <DocumentRow key={doc.id} doc={doc} moduleKey={moduleKey} />
          ))
        )}
      </section>
    </div>
  );
}

function DocumentRow({ doc, moduleKey }: { doc: MedicalDocument; moduleKey: string }) {
  const details = [
    doc.description.trim() || null,
    doc.doctor || null,
    doc.note.trim() || null,
  ].filter(Boolean);

  return (
    <div className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium">
          {t(doc.type || "Hujjat")}
          {doc.tooth ? ` — ${t("Tish {v0}", { v0: doc.tooth })}` : ""}
          {doc.date ? (
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {displayDate(doc.date) || doc.date}
            </span>
          ) : null}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {details.join(" • ") || t("Qo‘shimcha ma’lumot yo‘q")}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {doc.file ? (
          <AttachmentCell moduleKey={moduleKey} path={doc.file} />
        ) : (
          <span className="text-xs text-muted-foreground">{t("Fayl biriktirilmagan")}</span>
        )}
        <Link
          to="/dashboard/crm/$moduleKey"
          params={{ moduleKey }}
          className="text-xs font-medium text-primary underline underline-offset-4"
        >
          {t("Ochish")}
        </Link>
      </div>
    </div>
  );
}
