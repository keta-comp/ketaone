import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { displayDate } from "@/lib/dental";
import { t } from "@/lib/i18n";
import type { ReceiptDocument } from "@/lib/receipt";
import { formatMoney } from "@/lib/types";

/**
 * Chop etiladigan kvitansiya varag'i.
 *
 * Matn ekrandagi panel bilan bir manbadan keladi (`buildReceipt`), shuning uchun
 * qog'ozdagi summa sahifadagi summadan farq qila olmaydi. `styles.css`dagi
 * `@media print` qoidasi faqat `.keta-print-root` ichini qog'ozga chiqaradi:
 * menyular, soya va tugmalar (`keta-no-print`) qoladi.
 */
export function ReceiptSheet({
  receipt,
  open,
  onOpenChange,
}: {
  receipt: ReceiptDocument;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="keta-print-shell max-w-3xl">
        <DialogHeader className="keta-no-print">
          <DialogTitle>{t("Kvitansiya")}</DialogTitle>
          <DialogDescription>
            {t("Summalar KetaOne'dagi davolash rejasi yozuvlaridan olingan.")}
          </DialogDescription>
        </DialogHeader>

        <article className="keta-print-root space-y-4 rounded-xl border border-neutral-300 bg-white p-5 text-neutral-900 sm:p-6">
          <header className="space-y-1">
            <h3 className="text-base font-semibold">{receipt.business || "KetaOne"}</h3>
            <p className="text-sm font-medium">{t("Kvitansiya № {v0}", { v0: receipt.number })}</p>
            <p className="text-xs">
              {t("Sana")}: {displayDate(receipt.issueDate)} • {t("Bemor")}:{" "}
              {receipt.patient || "—"}
            </p>
          </header>

          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-400 font-semibold">
                <th className="py-1.5 pr-2">№</th>
                <th className="py-1.5 pr-2">{t("Xizmat")}</th>
                <th className="py-1.5 pr-2">{t("Shifokor")}</th>
                <th className="py-1.5 pr-2 text-right">{t("Narx")}</th>
                <th className="py-1.5 pr-2 text-right">{t("To‘langan")}</th>
                <th className="py-1.5 text-right">{t("Qoldiq")}</th>
              </tr>
            </thead>
            <tbody>
              {receipt.lines.map((line) => (
                <tr key={line.no} className="border-b border-neutral-200 align-top">
                  <td className="py-1.5 pr-2 tabular-nums">{line.no}</td>
                  <td className="py-1.5 pr-2">
                    {t(line.service)}
                    {line.tooth ? ` — ${t("Tish {v0}", { v0: line.tooth })}` : ""}
                    {line.date ? (
                      <span className="block text-[11px] text-neutral-500">
                        {displayDate(line.date)}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-1.5 pr-2">{line.doctor || "—"}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {formatMoney(line.price, "UZS")}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {formatMoney(line.paid, "UZS")}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {formatMoney(line.debt, "UZS")}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-neutral-400 font-semibold">
                <td className="py-2" colSpan={3}>
                  {t("Jami")}
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">
                  {formatMoney(receipt.total, "UZS")}
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">
                  {formatMoney(receipt.paid, "UZS")}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {formatMoney(receipt.debt, "UZS")}
                </td>
              </tr>
            </tfoot>
          </table>

          {receipt.credit > 0 ? (
            <p className="text-xs">
              {t("Oldindan to‘lov")}: {formatMoney(receipt.credit, "UZS")}
            </p>
          ) : null}

          <footer className="flex flex-wrap items-end justify-between gap-4 pt-2 text-xs">
            <p className="max-w-sm text-neutral-500">
              {t("Kvitansiya {v0} yozuvdan tuzilgan.", { v0: receipt.lines.length })}
            </p>
            <div className="min-w-40 text-right">
              <div className="mb-1 w-40 border-b border-neutral-400" />
              <p>{t("Imzo")}</p>
            </div>
          </footer>
        </article>

        <DialogFooter className="keta-no-print">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Yopish")}
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="size-4" /> {t("Chop etish")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
