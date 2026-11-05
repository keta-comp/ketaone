import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ErrorState, LoadingState, PageHeader } from "@/components/app/primitives";
import { DataTable, NoData, Panel, Pill, fmtDate } from "@/components/app/super-admin-ui";
import { listPlatformFeedback, setPlatformFeedbackStatus } from "@/lib/super-admin.functions";
import { t } from "@/lib/i18n";
import { friendlyError } from "@/lib/friendly-error";

export const Route = createFileRoute("/_authenticated/super-admin/feedback")({
  head: () => ({
    meta: [
      { title: t("Murojaatlar — KetaOne Control Center") },
      {
        name: "description",
        content: t("Landing sahifadan kelgan taklif va e'tirozlar — faqat platforma administratori ko'radi."),
      },
      { property: "og:title", content: t("Murojaatlar — KetaOne Control Center") },
      { property: "og:description", content: t("Foydalanuvchilardan kelgan taklif va e'tirozlar jurnali.") },
    ],
  }),
  component: FeedbackPage,
});

const STATUS_CHOICES = ["new", "reviewed", "resolved"];
const STATUS_LABELS: Record<string, string> = {
  new: "Yangi",
  reviewed: "Ko'rildi",
  resolved: "Yopildi",
};
const KIND_LABELS: Record<string, string> = {
  suggestion: "Taklif",
  complaint: "E'tiroz",
};

function FeedbackPage() {
  const [statusFilter, setStatusFilter] = useState("all");
  const load = useServerFn(listPlatformFeedback);
  const setStatus = useServerFn(setPlatformFeedbackStatus);

  const query = useQuery({
    queryKey: ["super-admin-feedback", statusFilter],
    queryFn: () => load({ data: { status: statusFilter } as never }),
  });

  const changeStatus = async (id: string, status: string) => {
    try {
      await setStatus({ data: { id, status } as never });
      void query.refetch();
    } catch (error) {
      toast.error(friendlyError(error, t("Xatolik")));
    }
  };

  const rows = query.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("Murojaatlar")}
        description={t("KetaOne landing'ida qoldirilgan taklif va e'tirozlar. Anonim xabarlarda ism ko'rsatilmaydi.")}
      />

      <Panel>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="lg:max-w-xs">
            <SelectValue placeholder={t("Holat")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("Barcha holatlar")}</SelectItem>
            {STATUS_CHOICES.map((choice) => (
              <SelectItem key={choice} value={choice}>
                {t(STATUS_LABELS[choice]!)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Panel>

      <Panel>
        {query.isPending ? (
          <LoadingState />
        ) : query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : rows.length === 0 ? (
          <NoData label={t("Hozircha murojaat yo'q.")} />
        ) : (
          <DataTable columns={["Vaqt", "Tur", "Kim", "Xabar", "Holat"]}>
            {rows.map((row: any) => (
              <tr key={row.id}>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{fmtDate(row.created_at)}</td>
                <td className="px-3 py-2">
                  <Pill value={t(KIND_LABELS[row.kind] ?? row.kind)} />
                </td>
                <td className="px-3 py-2 text-xs">
                  {row.author_name || t("Anonim")}
                </td>
                <td className="px-3 py-2 text-sm whitespace-pre-wrap">{row.message}</td>
                <td className="px-3 py-2">
                  <Select value={row.status} onValueChange={(value) => void changeStatus(row.id, value)}>
                    <SelectTrigger className="w-[130px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_CHOICES.map((choice) => (
                        <SelectItem key={choice} value={choice}>
                          {t(STATUS_LABELS[choice]!)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </Panel>
    </div>
  );
}
