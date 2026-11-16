/**
 * Davomat — o‘quv markazlari (va guruh bilan ishlaydigan istalgan soha) uchun
 * bir ekranlik belgilash. Har o‘quvchi uchun bitta qator, holatlar tugmalar bilan
 * bosiladi va yozuv darhol `attendance` jadvaliga tushadi.
 */

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/app/primitives";
import { Metric } from "@/components/app/DentalChart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_TAP_ORDER,
  type AttendanceStatus,
  shiftDayIso,
  summarize,
  todayIso,
} from "@/lib/attendance";
import {
  getAttendanceDay,
  getAttendanceReport,
  getAttendanceWeek,
  setAttendanceMany,
  setAttendanceMark,
} from "@/lib/attendance.functions";
import { intlLocale, t } from "@/lib/i18n";
import { useSectionVisibility } from "@/lib/section-visibility";
import { useSectionTitle, useTerminology } from "@/lib/terminology";
import { cn } from "@/lib/utils";
import { friendlyError } from "@/lib/friendly-error";

/**
 * Ish ekranidagi «Bugungi darslar» kartasi shu yerdan ochiladi:
 * `?group=<id>` — tanlangan guruh, `?date=<YYYY-MM-DD>` — ko‘rilayotgan kun.
 */
const attendanceSearchSchema = z.object({
  group: z.string().uuid().optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const Route = createFileRoute("/_authenticated/dashboard/attendance")({
  validateSearch: attendanceSearchSchema,
  head: () => ({
    meta: [
      { title: t("Davomat — KetaOne") },
      { name: "description", content: t("Guruh bo‘yicha kunlik davomat: bir bosishda belgilang.") },
      { property: "og:title", content: t("Davomat — KetaOne") },
      {
        property: "og:description",
        content: t("Guruh bo‘yicha kunlik davomat: bir bosishda belgilang."),
      },
    ],
  }),
  component: AttendancePage,
});

type DayRow = Awaited<ReturnType<typeof getAttendanceDay>>["roster"][number];
type StudyGroup = Awaited<ReturnType<typeof getAttendanceDay>>["groups"][number];
/** Tanlangan guruh: haqiqiy guruh (id) yoki eski qo'lda yozilgan nom. */
type Selection = { id: string } | { name: string } | null;

const WEEKDAY_SHORT = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];

const TONE: Record<AttendanceStatus, string> = {
  present: "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  late: "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400",
  excused: "border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-400",
  absent: "border-destructive/40 bg-destructive/10 text-destructive",
};

const DOT: Record<AttendanceStatus, string> = {
  present: "bg-emerald-500",
  late: "bg-amber-500",
  excused: "bg-sky-500",
  absent: "bg-destructive",
};

function prettyDay(dayIso: string): string {
  const date = new Date(`${dayIso}T12:00:00`);
  if (dayIso === todayIso()) return t("Bugun");
  return date.toLocaleDateString(intlLocale(), { day: "numeric", month: "long" });
}

function AttendancePage() {
  const fetchDay = useServerFn(getAttendanceDay);
  const fetchWeek = useServerFn(getAttendanceWeek);
  const saveMark = useServerFn(setAttendanceMark);
  const saveMany = useServerFn(setAttendanceMany);
  const queryClient = useQueryClient();
  const { term } = useTerminology();
  const person = term("customers");

  const params = Route.useSearch();
  const [date, setDate] = useState(params.date ?? todayIso());
  const [selection, setSelection] = useState<Selection>(
    params.group ? { id: params.group } : null,
  );
  const [search, setSearch] = useState("");

  useSectionTitle(t("Davomat"));

  const groupId = selection && "id" in selection ? selection.id : undefined;
  const groupName = selection && "name" in selection ? selection.name : undefined;
  const scope = { ...(groupId ? { groupId } : {}), ...(groupName ? { group: groupName } : {}) };
  // Tanlov kaliti qator tugmasining kaliti bilan bir xil bo'lishi kerak: shunda
  // tanlangan guruh ajralib turadi va uning hisoboti alohida saqlanadi.
  const groupKey = groupId ? `g:${groupId}` : groupName ? `n:${groupName}` : "";

  const dayKey = ["attendance", date, groupKey] as const;
  const day = useQuery({
    queryKey: dayKey,
    queryFn: () => fetchDay({ data: { date, ...scope } }),
  });
  const week = useQuery({
    queryKey: ["attendance-week", date, groupKey],
    queryFn: () => fetchWeek({ data: { date, ...scope } }),
  });

  const rows = useMemo(() => {
    const all = day.data?.roster ?? [];
    const query = search.trim().toLowerCase();
    return query
      ? all.filter((row) => `${row.full_name} ${row.phone}`.toLowerCase().includes(query))
      : all;
  }, [day.data, search]);
  const summary = summarize(rows);
  const visibleIds = rows.map((row) => row.id);

  // O‘qituvchi ro‘yxati faqat bitta guruhni oladi, shuning uchun sahifa ochilgach
  // uning birinchi guruhi tanlanadi — aks holda davomat bo‘sh bo‘lib ko‘rinadi.
  const ownGroup = day.data?.restricted ? (day.data.groups[0]?.id ?? null) : null;
  useEffect(() => {
    if (ownGroup) setSelection((current) => (current ? current : { id: ownGroup }));
  }, [ownGroup]);
  const scopedRoster = day.data?.restricted === true;
  const hasOwnGroups = (day.data?.groups.length ?? 0) > 0;

  const applyLocal = (ids: string[], status: AttendanceStatus | null) => {
    queryClient.setQueryData(dayKey, (old: typeof day.data) =>
      old
        ? {
            ...old,
            roster: old.roster.map((row) => (ids.includes(row.id) ? { ...row, status } : row)),
          }
        : old,
    );
  };

  const markMutation = useMutation({
    mutationFn: (input: { studentId: string; status: AttendanceStatus | null }) =>
      saveMark({ data: { studentId: input.studentId, date, ...scope, status: input.status } }),
    onMutate: (input) => applyLocal([input.studentId], input.status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["attendance-week"], refetchType: "none" });
      void queryClient.invalidateQueries({ queryKey: ["attendance-report"], refetchType: "none" });
    },
    onError: (error: unknown) => {
      toast.error(friendlyError(error, t("Belgilab bo‘lmadi")));
      void day.refetch();
    },
  });

  const bulkMutation = useMutation({
    mutationFn: (input: { status: AttendanceStatus | null; ids: string[] }) =>
      saveMany({ data: { date, ...scope, status: input.status, studentIds: input.ids } }),
    onMutate: (input) => applyLocal(input.ids, input.status),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["attendance-week"], refetchType: "none" });
      void queryClient.invalidateQueries({ queryKey: ["attendance-report"], refetchType: "none" });
    },
    onError: (error: unknown) => {
      toast.error(friendlyError(error, t("Belgilab bo‘lmadi")));
      void day.refetch();
    },
  });

  const toggle = (row: DayRow, status: AttendanceStatus) =>
    markMutation.mutate({ studentId: row.id, status: row.status === status ? null : status });

  return (
    <>
      <PageHeader
        title={t("Davomat")}
        description={t("{many} — bir bosishda belgilanadi, hamma yozuv saqlanadi.", {
          many: person.many,
        })}
        actions={
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon"
              aria-label={t("Oldingi kun")}
              onClick={() => setDate(shiftDayIso(date, -1))}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Input
              type="date"
              className="w-40"
              value={date}
              onChange={(event) => setDate(event.target.value || todayIso())}
            />
            <Button
              variant="outline"
              size="icon"
              aria-label={t("Keyingi kun")}
              onClick={() => setDate(shiftDayIso(date, 1))}
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button variant="ghost" onClick={() => setDate(todayIso())}>
              {t("Bugun")}
            </Button>
          </div>
        }
      />

      <div className="clay-panel flex flex-wrap items-center gap-2 p-3">
        <GroupChips
          groups={day.data?.groups ?? []}
          legacyGroups={day.data?.legacyGroups ?? []}
          value={groupKey}
          hideAll={scopedRoster}
          onPick={setSelection}
        />
        <Input
          className="h-9 w-full sm:ml-auto sm:w-56"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t("Ism yoki telefon…")}
        />
      </div>

      <div className="clay-panel flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-40 flex-1">
          <div className="flex items-baseline gap-2">
            <p className="text-lg font-semibold text-foreground">{prettyDay(date)}</p>
            <p className="text-sm text-muted-foreground">
              {summary.marked}/{summary.total} {t("belgilandi")}
            </p>
          </div>
          <Progress
            className="mt-2 h-2"
            value={summary.total ? Math.round((summary.marked / summary.total) * 100) : 0}
          />
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            {ATTENDANCE_TAP_ORDER.map((status) => (
              <span key={status} className="flex items-center gap-1.5 text-muted-foreground">
                <span className={cn("size-2 rounded-full", DOT[status])} />
                {t(ATTENDANCE_STATUS_LABELS[status])}
                <b className="tabular-nums text-foreground">{summary[status]}</b>
              </span>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => bulkMutation.mutate({ status: "present", ids: visibleIds })}
            disabled={!visibleIds.length || bulkMutation.isPending}
          >
            {t("Hammasi keldi")}
          </Button>
          <Button
            variant="outline"
            onClick={() => bulkMutation.mutate({ status: null, ids: visibleIds })}
            disabled={!visibleIds.length || bulkMutation.isPending}
          >
            {t("Belgilarni tozalash")}
          </Button>
        </div>
      </div>

      <div className="clay-panel clay-inset flex justify-between gap-1 overflow-x-auto p-2">
        {Array.from({ length: 7 }, (unused, index) => {
          const columnDay = shiftDayIso(date, index - 6);
          const bucket = (week.data ?? {})[columnDay];
          const weekday = WEEKDAY_SHORT[(new Date(`${columnDay}T12:00:00`).getDay() + 6) % 7];
          return (
            <button
              key={columnDay}
              type="button"
              onClick={() => setDate(columnDay)}
              className={cn(
                "clay-hover min-w-20 rounded-2xl px-2 py-2 text-center text-xs",
                columnDay === date ? "bg-primary/10 text-primary" : "text-muted-foreground",
              )}
            >
              <p className="font-medium">
                {weekday} {Number(columnDay.slice(-2))}
              </p>
              <p className="mt-1 tabular-nums">
                {bucket ? `${bucket.present}/${bucket.total}` : "—"}
              </p>
            </button>
          );
        })}
      </div>

      {day.isPending ? (
        <LoadingState label={t("Davomat yuklanmoqda…")} />
      ) : day.error ? (
        <ErrorState error={day.error} onRetry={() => void day.refetch()} />
      ) : !day.data?.roster.length ? (
        <EmptyState
          title={t("{many} yo‘q", { many: person.many })}
          description={
            scopedRoster && !hasOwnGroups
              ? t("Sizga biriktirilgan guruh yo‘q — guruhni ega yoki admin belgilaydi.")
              : groupId
                ? t("Bu guruhda a‘zo yo‘q — Guruhlar bo‘limidan {many} qo‘shing.", {
                    many: person.many,
                  })
                : t("Davomat ro‘yxati {many} bo‘limidan olinadi.", { many: person.many })
          }
          action={
            <Button asChild>
              {groupId || scopedRoster ? (
                <Link to="/dashboard/groups">{t("Guruhlar")}</Link>
              ) : (
                <Link to="/dashboard/customers">{t("Yangi {term}", { term: person.one })}</Link>
              )}
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title={t("{many} topilmadi", { many: person.many })}
          description={t("Qidiruvni o‘zgartiring.")}
        />
      ) : (
        <div className="grid gap-2">
          {rows.map((row) => (
            <div
              key={row.id}
              className="clay-panel clay-hover flex flex-wrap items-center gap-3 p-3"
            >
              <div className="min-w-40 flex-1">
                <p className="font-medium text-foreground">{row.full_name || t("Ismsiz")}</p>
                <p className="text-xs text-muted-foreground">{row.phone || "—"}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ATTENDANCE_TAP_ORDER.map((status) => {
                  const active = row.status === status;
                  return (
                    <button
                      key={status}
                      type="button"
                      onClick={() => toggle(row, status)}
                      className={cn(
                        "rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors",
                        active
                          ? TONE[status]
                          : "border-transparent bg-muted/60 text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {t(ATTENDANCE_STATUS_LABELS[status])}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <AttendanceReport scope={scope} groupKey={groupKey} to={date} onJump={setDate} />
    </>
  );
}

const REPORT_ROW_LIMIT = 50;

/**
 * Davomat hisoboti — tanlangan davr bo'yicha har o'quvchining belgilari va
 * davomat fo'izi. Eng past qamrov birinchi keladi: ega nimaga e'tibor berishi
 * kerakligini shu ro'yxatdan biladi.
 */
const REPORT_PERIODS = [
  { key: "week", label: "Hafta" },
  { key: "month", label: "Bu oy" },
  { key: "quarter", label: "3 oy" },
] as const;

type ReportPeriod = (typeof REPORT_PERIODS)[number]["key"];

function periodFrom(period: ReportPeriod, to: string): string {
  if (period === "week") return shiftDayIso(to, -6);
  if (period === "quarter") return shiftDayIso(to, -89);
  return `${to.slice(0, 7)}-01`;
}

function AttendanceReport({
  scope,
  groupKey,
  to,
  onJump,
}: {
  scope: { group?: string; groupId?: string };
  groupKey: string;
  to: string;
  onJump: (dayIso: string) => void;
}) {
  const [period, setPeriod] = useState<ReportPeriod>("month");
  const fetchReport = useServerFn(getAttendanceReport);
  const from = periodFrom(period, to);

  const report = useQuery({
    queryKey: ["attendance-report", from, to, groupKey],
    queryFn: () => fetchReport({ data: { from, to, ...scope } }),
  });

  const data = report.data;
  const covered = data ? data.rows.filter((row) => row.marked > 0).length : 0;

  return (
    <section className="clay-panel space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{t("Davomat hisoboti")}</p>
        <div className="flex flex-wrap gap-1.5">
          {REPORT_PERIODS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setPeriod(entry.key)}
              className={cn(
                "rounded-full border px-3 py-1 text-sm transition-colors",
                period === entry.key
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {t(entry.label)}
            </button>
          ))}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        {new Date(`${from}T12:00:00`).toLocaleDateString(intlLocale(), {
          day: "numeric",
          month: "long",
        })}{" "}
        —{" "}
        {new Date(`${to}T12:00:00`).toLocaleDateString(intlLocale(), {
          day: "numeric",
          month: "long",
          year: "numeric",
        })}
      </p>

      {report.isPending ? (
        <LoadingState label={t("Hisobot yuklanmoqda…")} />
      ) : report.error ? (
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      ) : !data || data.totals.marked === 0 ? (
        <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
          {t("Bu davrda birorta davomat belgisi yo‘q — kunni tanab davomatni belgilang.")}
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <Metric label={t("Darslar")} value={data.lessons === null ? "—" : String(data.lessons)} />
            <Metric label={t("Belgilangan kunlar")} value={String(data.markedDays)} />
            <Metric label={t("O‘rtacha davomat")} value={`${data.rate}%`} tone={data.rate < 75 ? "alert" : undefined} />
            <Metric label={t("Qamrov")} value={`${covered}/${data.totals.students}`} />
          </div>

          {data.lessons !== null && data.unmarked.length > 0 ? (
            <div className="clay-inset space-y-2 rounded-2xl px-3 py-2">
              <p className="text-sm font-medium">{t("Belgilanmagan darslar")}</p>
              <p className="text-xs text-muted-foreground">
                {t("O‘qituvchi bu kunlarda davomatni belgilamagan — sanani bosib shu kunga o‘ting.")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {data.unmarked.map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => onJump(day)}
                    className="rounded-xl border border-border px-2.5 py-1 text-xs tabular-nums text-muted-foreground hover:bg-muted"
                  >
                    {day}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-2">
            {data.rows.slice(0, REPORT_ROW_LIMIT).map((row) => (
              <div
                key={row.student_id}
                className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2"
              >
                <div className="min-w-40">
                  <p className="text-sm font-medium">
                    <Link
                      to="/dashboard/customers/$id"
                      params={{ id: row.student_id }}
                      className="underline underline-offset-4"
                    >
                      {row.full_name || t("Ismsiz")}
                    </Link>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {ATTENDANCE_TAP_ORDER.map((status) => (
                      <span key={status} className="mr-2">
                        {t(ATTENDANCE_STATUS_LABELS[status])}:{" "}
                        <b className="tabular-nums text-foreground">{row[status]}</b>
                      </span>
                    ))}
                  </p>
                </div>
                <p
                  className={cn(
                    "text-sm font-semibold tabular-nums",
                    row.marked === 0 ? "text-muted-foreground" : row.rate < 75 ? "text-destructive" : "text-success",
                  )}
                >
                  {row.marked === 0 ? t("Belgi yo‘q") : `${row.rate}%`}
                </p>
              </div>
            ))}
          </div>

          {data.rows.length > REPORT_ROW_LIMIT ? (
            <p className="text-xs text-muted-foreground">
              {t("Va yana {v0} o‘quvchi — eng past davomat birinchi ko‘rsatilgan.", {
                v0: String(data.rows.length - REPORT_ROW_LIMIT),
              })}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}

/**
 * Guruh tanlagichi. Ro'yxat `study_groups`'dan olinadi; guruh nomi bo'yicha
 * qolgan eski belgilar ham tanlash mumkin — aks holda tarix yo'qolib qolardi.
 */
function GroupChips({
  groups,
  legacyGroups,
  value,
  hideAll,
  onPick,
}: {
  groups: StudyGroup[];
  legacyGroups: string[];
  value: string;
  hideAll: boolean;
  onPick: (selection: Selection) => void;
}) {
  const { offers } = useSectionVisibility();
  const chips = [
    // Cheklangan roldagi odam uchun «Barchasi» bo‘sh ro‘yxatga olib boradi —
    // u o‘z guruhlaridan tashqarini ko‘rmaydi, shuning uchun tanlov yashiriladi.
    ...(hideAll ? [] : [{ key: "", label: t("Barchasi"), pick: null as Selection }]),
    ...groups.map((group) => ({ key: `g:${group.id}`, label: group.name, pick: { id: group.id } })),
    ...legacyGroups.map((name) => ({ key: `n:${name}`, label: name, pick: { name } })),
  ];
  const hasGroupsPage = offers("/dashboard/groups");
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <button
          key={chip.key || "__all"}
          type="button"
          onClick={() => onPick(chip.pick)}
          className={cn(
            "rounded-full border px-3 py-1 text-sm transition-colors",
            value === chip.key
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border text-muted-foreground hover:bg-muted",
          )}
        >
          {chip.label}
        </button>
      ))}
      {groups.length === 0 && hasGroupsPage ? (
        <Button asChild variant="outline" size="sm">
          <Link to="/dashboard/groups">{t("Guruh ochish")}</Link>
        </Button>
      ) : null}
    </div>
  );
}
