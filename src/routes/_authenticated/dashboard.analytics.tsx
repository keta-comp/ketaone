import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ErrorState, LoadingState, PageHeader, StatCard } from "@/components/app/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateRangeFromPreset, REPORT_PRESETS } from "@/lib/crm-core";
import { exportReportExcel, getReport } from "@/lib/workspace.functions";
import { exportBookingCsv, getBookingReport } from "@/lib/booking-reports.functions";
import { capRows } from "@/lib/education-report";
import { getEducationReport } from "@/lib/education.functions";
import { isEducationPreset } from "@/lib/presets";
import { useSectionVisibility } from "@/lib/section-visibility";
import { useTerminology } from "@/lib/terminology";
import { formatMoney } from "@/lib/types";
import { t } from "@/lib/i18n";
import { friendlyError } from "@/lib/friendly-error";

export const Route = createFileRoute("/_authenticated/dashboard/analytics")({
  head: () => ({
    meta: [
      { title: t("Hisobotlar — KetaOne") },
      {
        name: "description",
        content: t("Tushum, buyurtmalar, konversiya, manbalar va jamoa a’zolari bo‘yicha real hisobotlar."),
      },
      { property: "og:title", content: t("Hisobotlar — KetaOne") },
      { property: "og:description", content: t("Davrni tanlang va hisobotni Excelga yuklab oling.") },
    ],
  }),
  component: ReportsPage,
});

function ReportsPage() {
  const fetchReport = useServerFn(getReport);
  const exportExcel = useServerFn(exportReportExcel);
  const fetchBooking = useServerFn(getBookingReport);
  const exportCsv = useServerFn(exportBookingCsv);
  const fetchEducation = useServerFn(getEducationReport);
  const { isHidden } = useSectionVisibility();
  const { presetId } = useTerminology();
  const [preset, setPreset] = useState("30d");
  const [custom, setCustom] = useState<{ from: string; to: string }>(() => {
    const range = dateRangeFromPreset("30d");
    return { from: range.from.slice(0, 10), to: range.to.slice(0, 10) };
  });
  const [exporting, setExporting] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  // Klinika va stomatologiyada buyurtma yo'q: ularning paneli nol ko'rinib turmasligi uchun
  // preset yashirgan bo'lim hisobotda ham yashiriladi.
  const showOrders = !isHidden("/dashboard/orders");
  // O'quv markazi panellari `study_groups` va guruh oyliklariga tayanadi —
  // boshqa yo'nalishlarda bunday yozuvlar yo'q, shuning uchun bo'sh panel
  // ko'rsatilmaydi.
  const isEducation = isEducationPreset(presetId);

  const range = useMemo(() => {
    if (preset === "custom") {
      return {
        from: new Date(`${custom.from}T00:00:00`).toISOString(),
        to: new Date(`${custom.to}T23:59:59`).toISOString(),
      };
    }
    return dateRangeFromPreset(preset);
  }, [preset, custom]);

  const query = useQuery({
    queryKey: ["report", range.from, range.to],
    queryFn: () => fetchReport({ data: { from: range.from, to: range.to } }),
  });

  const bookingQuery = useQuery({
    queryKey: ["booking-report", range.from, range.to],
    queryFn: () => fetchBooking({ data: { from: range.from, to: range.to } }),
  });

  const educationQuery = useQuery({
    queryKey: ["education-report", range.from, range.to],
    queryFn: () => fetchEducation({ data: { from: range.from, to: range.to } }),
    enabled: isEducation,
  });

  const download = async () => {
    setExporting(true);
    try {
      const file = await exportExcel({ data: { from: range.from, to: range.to } });
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(friendlyError(error, t("Yuklab olish xatosi")));
    } finally {
      setExporting(false);
    }
  };

  const downloadCsv = async () => {
    setExportingCsv(true);
    try {
      const file = await exportCsv({ data: { from: range.from, to: range.to } });
      const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(friendlyError(error, t("Yuklab olish xatosi")));
    } finally {
      setExportingCsv(false);
    }
  };

  return (
    <>
      <PageHeader
        title={t("Hisobotlar")}
        description={t("Barcha raqamlar tanlangan davr uchun bazadan hisoblanadi.")}
        actions={
          <>
            <Button size="sm" variant="outline" className="gap-2" onClick={() => void download()} disabled={exporting}>
              {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Excel
            </Button>
            <Button size="sm" variant="outline" className="gap-2" onClick={() => void downloadCsv()} disabled={exportingCsv}>
              {exportingCsv ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              {t("Qabullar CSV")}
            </Button>
          </>
        }
      />

      <div className="clay-panel flex flex-wrap items-center gap-2 p-4">
        {REPORT_PRESETS.map((item) => (
          <Button
            key={item.key}
            size="sm"
            variant={preset === item.key ? "default" : "outline"}
            onClick={() => setPreset(item.key)}
          >
            {t(item.label)}
          </Button>
        ))}
        {preset === "custom" ? (
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={custom.from}
              onChange={(e) => setCustom((p) => ({ ...p, from: e.target.value }))}
              className="h-9 w-40"
            />
            <span className="text-muted-foreground">—</span>
            <Input
              type="date"
              value={custom.to}
              onChange={(e) => setCustom((p) => ({ ...p, to: e.target.value }))}
              className="h-9 w-40"
            />
          </div>
        ) : null}
      </div>

      {query.isPending ? (
        <LoadingState label={t("Hisobot hisoblanmoqda…")} />
      ) : query.error ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <ReportBody data={query.data} showOrders={showOrders} />
      )}

      <BookingReportSection
        data={bookingQuery.data}
        pending={bookingQuery.isPending}
        error={bookingQuery.error}
        onRetry={() => void bookingQuery.refetch()}
      />

      {isEducation ? (
        <EducationReportSection
          data={educationQuery.data}
          pending={educationQuery.isPending}
          error={educationQuery.error}
          onRetry={() => void educationQuery.refetch()}
        />
      ) : null}
    </>
  );
}

function ReportBody({
  data,
  showOrders,
}: {
  data: Awaited<ReturnType<typeof getReport>>;
  showOrders: boolean;
}) {
  const { term } = useTerminology();
  const currency = data.currency;
  const days = data.days.map((day) => ({
    ...day,
    label: new Date(day.date).toLocaleDateString("uz-UZ", { day: "2-digit", month: "2-digit" }),
  }));

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("Tushum")} value={formatMoney(data.kpis.revenue, currency)} />
        <StatCard label={t("Xarajat")} value={formatMoney(data.kpis.expenses, currency)} />
        <StatCard
          label={t("Sof foyda")}
          value={formatMoney(data.kpis.profit, currency)}
          {...(data.kpis.revenue
            ? {
                hint: `${t("Xarajat ulushi")}: ${Math.round(
                  (data.kpis.expenses / data.kpis.revenue) * 100,
                )}%`,
              }
            : {})}
        />
        <StatCard label={t("Kutilayotgan to‘lovlar")} value={formatMoney(data.kpis.pendingPayments, currency)} />
        {showOrders ? (
          <>
            <StatCard label={t("Buyurtmalar")} value={data.kpis.orders} hint={t("Yakunlangan: {v0}", { v0: data.kpis.completedOrders })} />
            <StatCard label={t("Konversiya")} value={`${data.kpis.conversionRate}%`} />
            <StatCard label={t("O‘rtacha buyurtma")} value={formatMoney(data.kpis.averageOrderValue, currency)} />
          </>
        ) : null}
        <StatCard
          label={t("Yangi {v0}", { v0: term("customers").many.toLowerCase() })}
          value={data.kpis.newCustomers}
        />
      </div>

      <section className="clay-panel p-5">
        <h2 className="font-display text-base font-semibold">{t("Tushum va xarajat dinamikasi")}</h2>
        <div className="mt-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={days}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
              <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" width={70} />
              <Tooltip formatter={(value: number) => formatMoney(value, currency)} />
              <Line type="monotone" dataKey="revenue" name={t("Tushum")} stroke="var(--foreground)" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="expenses" name={t("Xarajat")} stroke="var(--destructive)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {showOrders ? (
        <section className="clay-panel p-5">
          <h2 className="font-display text-base font-semibold">{t("Kunlik buyurtmalar")}</h2>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" width={30} />
                <Tooltip />
                <Bar dataKey="orders" fill="var(--foreground)" radius={4} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="clay-panel p-5">
          <h2 className="font-display text-base font-semibold">{t("Manbalar")}</h2>
          <div className="mt-3 space-y-2">
            {data.bySource.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("Ma’lumot yo‘q.")}</p>
            ) : (
              data.bySource.map((row) => (
                <div key={row.name} className="clay-inset flex items-center justify-between rounded-2xl px-3 py-2 text-sm">
                  <span>{row.name}</span>
                  <span className="text-muted-foreground">
                    {row.customers} {t(term("customers").one.toLowerCase())}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        {showOrders ? (
          <>
            <section className="clay-panel p-5">
              <h2 className="font-display text-base font-semibold">{t("Jamoa bo‘yicha")}</h2>
              <div className="mt-3 space-y-2">
                {data.byMember.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("Ma’lumot yo‘q.")}</p>
                ) : (
                  data.byMember.map((row) => (
                    <div key={row.name} className="clay-inset flex items-center justify-between rounded-2xl px-3 py-2 text-sm">
                      <span>{row.name}</span>
                      <span className="text-muted-foreground">
                        {formatMoney(row.revenue, currency)} • {row.orders} buyurtma
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="clay-panel p-5">
              <h2 className="font-display text-base font-semibold">{t("Eng ko‘p sotilganlar")}</h2>
              <div className="mt-3 space-y-2">
                {data.topProducts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t("Ma’lumot yo‘q.")}</p>
                ) : (
                  data.topProducts.map((row) => (
                    <div key={row.name} className="clay-inset flex items-center justify-between rounded-2xl px-3 py-2 text-sm">
                      <span className="truncate">{row.name}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {row.quantity} {t("dona •")}{" "}{formatMoney(row.revenue, currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </>
  );
}

type BookingReportData = Awaited<ReturnType<typeof getBookingReport>>;

function BookingReportSection({
  data,
  pending,
  error,
  onRetry,
}: {
  data: BookingReportData | undefined;
  pending: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  if (pending) return <LoadingState label={t("Qabul hisoboti hisoblanmoqda…")} />;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (!data) return null;

  const k = data.kpis;
  const days = data.byDay.map((day) => ({
    ...day,
    label: new Date(`${day.date}T12:00:00`).toLocaleDateString("uz-UZ", { day: "2-digit", month: "2-digit" }),
  }));

  return (
    <section className="grid gap-4">
      <div className="flex items-center gap-2">
        <h2 className="font-display text-lg font-semibold">{t("Qabullar hisoboti")}</h2>
        <span className="text-xs text-muted-foreground">{t("Narxlar bron paytidagi snapshot asosida.")}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("Jami qabullar")} value={k.total} hint={t("Kutilayotgan: {v0}", { v0: k.pending })} />
        <StatCard label={t("Bajarilgan")} value={k.completed} hint={k.showRate == null ? t("Ma’lumot yo‘q") : `${t("Kelish darajasi")}: ${k.showRate}%`} />
        <StatCard label={t("Xizmat tushumi")} value={formatMoney(k.revenue)} />
        <StatCard
          label={t("Bekor / kelmadi")}
          value={`${k.cancelled} / ${k.noShow}`}
          hint={
            `${k.cancelRate == null ? "—" : `${k.cancelRate}%`} ${t("bekor")} • ` +
            `${k.noShowRate == null ? "—" : `${k.noShowRate}%`} ${t("kelmadi")}`
          }
        />
      </div>

      {days.length > 0 ? (
        <div className="clay-panel p-5">
          <h3 className="font-display text-base font-semibold">{t("Kunlik qabullar va tushum")}</h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" width={30} />
                <Tooltip />
                <Bar dataKey="booked" fill="var(--muted-foreground)" radius={4} />
                <Bar dataKey="completed" fill="var(--foreground)" radius={4} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="clay-panel p-5">
          <h3 className="font-display text-base font-semibold">{t("Xizmatlar bo‘yicha")}</h3>
          <div className="mt-3 space-y-2">
            {data.byService.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("Ma’lumot yo‘q.")}</p>
            ) : (
              data.byService.map((row) => (
                <div key={row.name} className="clay-inset flex items-center justify-between rounded-2xl px-3 py-2 text-sm">
                  <span className="truncate">{row.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {row.count} {t("ta •")} {formatMoney(row.revenue)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
        <div className="clay-panel p-5">
          <h3 className="font-display text-base font-semibold">{t("Xodimlar bo‘yicha")}</h3>
          <div className="mt-3 space-y-2">
            {data.byEmployee.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("Ma’lumot yo‘q.")}</p>
            ) : (
              data.byEmployee.map((row) => (
                <div key={row.name} className="clay-inset flex items-center justify-between rounded-2xl px-3 py-2 text-sm">
                  <span className="truncate">{row.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {row.count} {t("ta")}{row.noShow > 0 ? ` · ${row.noShow} ${t("kelmadi")}` : ""} • {formatMoney(row.revenue)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

type EducationReportData = Awaited<ReturnType<typeof getEducationReport>>;

/**
 * Telefon ekranida minglab qatorni bo'yashdan himoya: yig'indilar to'liq
 * ro'yxatdan hisoblanadi, ro'yxatning o'zi esa eng katta qatorlardan ko'rsatiladi.
 */
const GROUP_ROW_LIMIT = 12;
const DEBTOR_ROW_LIMIT = 8;

function EducationReportSection({
  data,
  pending,
  error,
  onRetry,
}: {
  data: EducationReportData | undefined;
  pending: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  if (pending) return <LoadingState label={t("O‘quv hisoboti hisoblanmoqda…")} />;
  if (error) return <ErrorState error={error} onRetry={onRetry} />;
  if (!data) return null;

  const k = data.kpis;
  const groups = capRows(data.byGroup, GROUP_ROW_LIMIT);
  const debtors = capRows(data.debtors, DEBTOR_ROW_LIMIT);
  const days = data.byDay.map((day) => ({
    ...day,
    label: new Date(`${day.date}T12:00:00`).toLocaleDateString("uz-UZ", { day: "2-digit", month: "2-digit" }),
  }));

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-display text-lg font-semibold">{t("O‘quv markazi hisoboti")}</h2>
        <span className="text-xs text-muted-foreground">
          {t("Yig'ilgan pul to'langan sanasi bo'yicha, qolgan qarz esa oy nomeri bo'yicha hisoblanadi.")}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("Oylikdan yig'ilgan")}
          value={formatMoney(k.collected)}
          hint={`${t("O'quvchilar")}: ${k.enrolled}`}
        />
        <StatCard
          label={t("Qolgan qarz")}
          value={formatMoney(k.debt)}
          tone={k.debt > 0 ? "warning" : "success"}
          hint={
            k.debtors > 0
              ? t("{v0} o'quvchida to'lanmagan oylik bor", { v0: String(k.debtors) })
              : t("Qarzdor o'quvchi yo'q.")
          }
        />
        <StatCard
          label={t("Davomat")}
          value={k.marked > 0 ? `${k.attendanceRate}%` : t("Belgi yo‘q")}
          hint={`${k.lessons} ${t("dars")} · ${k.marked} ${t("belgi")}`}
        />
        <StatCard
          label={t("Guruhlar")}
          value={k.activeGroups}
          hint={`${t("To'ldirilayotgan")}: ${k.collectingGroups}${
            k.seats > 0 ? ` · ${t("O'rinlar")}: ${k.seats}` : ""
          }`}
        />
        <StatCard label={t("Yangi o‘quvchilar")} value={k.newStudents} hint={t("Tanlangan davrda ro'yxatdan o'tgan.")} />
      </div>

      {days.length > 0 ? (
        <div className="clay-panel p-5">
          <h3 className="font-display text-base font-semibold">{t("Kunlik yig'ilgan oylik")}</h3>
          <div className="mt-4 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" width={70} />
                <Tooltip formatter={(value: number) => formatMoney(value)} />
                <Bar dataKey="collected" name={t("Oylikdan yig'ilgan")} fill="var(--foreground)" radius={4} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="clay-panel p-5 text-sm text-muted-foreground">
          {t("Bu davrda oylik to'langani qayd etilmagan.")}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="clay-panel p-5">
          <h3 className="font-display text-base font-semibold">{t("Guruhlar bo'yicha")}</h3>
          <div className="mt-3 space-y-2">
            {groups.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("Ma’lumot yo‘q.")}</p>
            ) : (
              groups.rows.map((row) => (
                <div key={row.id} className="clay-inset rounded-2xl px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{row.name}</span>
                    <span className="shrink-0 tabular-nums">{formatMoney(row.collected)}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {row.courseName || row.teacherName ? (
                      <span className="truncate">{[row.courseName, row.teacherName].filter(Boolean).join(" · ")}</span>
                    ) : null}
                    <span>
                      {t("O'quvchilar")}: {row.members}
                      {row.capacity > 0 ? `/${row.capacity}` : ""}
                    </span>
                    <span>
                      {t("Davomat")}: {row.rate == null ? t("Belgi yo‘q") : `${row.rate}%`}
                    </span>
                    {row.debt > 0 ? (
                      <span className="text-warning">
                        {t("Qarz")}: {formatMoney(row.debt)}
                      </span>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
          {groups.hidden > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {t("Va yana {v0} guruh — eng ko'p yig'ilgani birinchi.", { v0: String(groups.hidden) })}
            </p>
          ) : null}
        </div>

        <div className="clay-panel p-5">
          <h3 className="font-display text-base font-semibold">{t("Qarzdor o'quvchilar")}</h3>
          <div className="mt-3 space-y-2">
            {debtors.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("Bu davrda qarz yozuvi yo'q.")}</p>
            ) : (
              debtors.rows.map((row) => (
                <Link
                  key={row.id}
                  to="/dashboard/customers/$id"
                  params={{ id: row.id }}
                  className="clay-inset flex items-center justify-between gap-2 rounded-2xl px-3 py-2 text-sm hover:bg-muted/60"
                >
                  <span className="min-w-0 flex-1 truncate">{row.name || t("Ismsiz")}</span>
                  <span className="shrink-0 tabular-nums text-warning">
                    {formatMoney(row.amount)}
                    {row.rows > 1 ? ` · ${row.rows} ${t("oy")}` : ""}
                  </span>
                </Link>
              ))
            )}
          </div>
          {debtors.hidden > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              {t("Va yana {v0} qarzdor o'quvchi — eng katta qarz birinchi.", { v0: String(debtors.hidden) })}
            </p>
          ) : null}
        </div>
      </div>

      {data.byTeacher.length > 0 ? (
        <div className="clay-panel p-5">
          <h3 className="font-display text-base font-semibold">{t("O'qituvchilar bo'yicha")}</h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {data.byTeacher.map((row) => (
              <div key={row.id} className="clay-inset rounded-2xl px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 flex-1 truncate font-medium">{row.name || t("Biriktirilmagan")}</span>
                  <span className="shrink-0 tabular-nums">{formatMoney(row.collected)}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                  <span>
                    {row.groups} {t("guruh")} · {row.students} {t("o'quvchi")}
                  </span>
                  <span>
                    {t("Davomat")}: {row.rate == null ? t("Belgi yo‘q") : `${row.rate}%`}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
