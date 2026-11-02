import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";

import { Metric } from "@/components/app/DentalChart";
import { StatusBadge } from "@/components/app/primitives";
import { ATTENDANCE_STATUS_LABELS, type AttendanceStatus } from "@/lib/attendance";
import { getStudentStudyProfile } from "@/lib/education.functions";
import { monthLabel } from "@/lib/groups";
import { t } from "@/lib/i18n";
import { formatMoney } from "@/lib/types";

/**
 * O‘quvchi profilidagi o‘qish bo‘limi: guruhi va kursi, shu oyning to‘lov holati,
 * davomat va oylik to‘lovlar tarixi. Raqamlar `study_groups`, `group_members`,
 * `attendance` va `payments` yadro jadvallaridan o‘qiladi — erkin matn CRM moduliga
 * tayanmaydi, shuning uchun boshqa yo‘nalishlarda bu panel ochilmaydi.
 */
export function StudentStudy({ customerId }: { customerId: string }) {
  const fetchProfile = useServerFn(getStudentStudyProfile);
  const query = useQuery({
    queryKey: ["student-study", customerId],
    queryFn: () => fetchProfile({ data: { studentId: customerId } }),
  });

  if (query.isPending) {
    return <p className="clay-panel p-5 text-sm text-muted-foreground">{t("Yuklanmoqda…")}</p>;
  }
  if (query.error) {
    return (
      <p className="clay-panel p-5 text-sm text-destructive">
        {query.error instanceof Error ? query.error.message : t("Xatolik")}
      </p>
    );
  }

  const profile = query.data;
  const dayRate = `${profile.attendance.rate}%`;

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label={t("Guruhlari")} value={String(profile.groups.length)} />
        <Metric label={t("Shu oy to‘langan")} value={formatMoney(profile.month.paid, "UZS")} />
        <Metric
          label={t("Shu oy qoldig‘i")}
          value={formatMoney(profile.month.balance, "UZS")}
          tone={profile.month.balance > 0 ? "alert" : undefined}
        />
        <Metric label={t("Davomat")} value={dayRate} />
      </div>

      <section className="clay-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">{t("Guruhlar va kurslar")}</p>
          <Link
            to="/dashboard/groups"
            className="text-xs font-medium text-primary underline underline-offset-4"
          >
            {t("Barcha guruhlar")}
          </Link>
        </div>
        {profile.groups.length === 0 ? (
          <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
            {t("O‘quvchi hali birortada guruhga qo‘shilmagan — Guruhlar bo‘limidan a’zo qiling.")}
          </p>
        ) : (
          profile.groups.map((group) => (
            <div
              key={group.id}
              className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {group.name}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {monthLabel(profile.period)}: {formatMoney(group.price, "UZS")}
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[
                    group.courseName || t("Kurs tanlanmagan"),
                    group.teacherName || t("O‘qituvisiz"),
                    group.lessonDays || t("Dars kunlari belgilanmagan"),
                    `${t("Guruhga qo‘shilgan")}: ${new Date(group.joinedAt).toLocaleDateString("uz-UZ")}`,
                  ].join(" • ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Link
                  to="/dashboard/attendance"
                  search={{ group: group.id }}
                  className="text-xs font-medium text-primary underline underline-offset-4"
                >
                  {t("Davomat")}
                </Link>
                <StatusBadge value={group.status} />
              </div>
            </div>
          ))
        )}
      </section>

      <section className="clay-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {t("Oylik to‘lovlar")}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {t("Yig‘ilgan: {v0} • Qoldiq: {v1}", {
                v0: formatMoney(profile.totals.collected, "UZS"),
                v1: formatMoney(profile.totals.debt, "UZS"),
              })}
            </span>
          </p>
          <Link
            to="/dashboard/payments"
            search={{ customerId }}
            className="text-xs font-medium text-primary underline underline-offset-4"
          >
            {t("Barcha to‘lovlar")}
          </Link>
        </div>
        {profile.tuition.length === 0 ? (
          <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
            {t("To‘lov yozuvlari yo‘q. Guruh oyliklarini To‘lovlar bo‘limidan yozing.")}
          </p>
        ) : (
          profile.tuition.slice(0, 20).map((row) => (
            <div
              key={row.id}
              className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {row.period ? monthLabel(row.period) : t("Oy ko‘rsatilmagan")}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {formatMoney(row.amount, "UZS")}
                  </span>
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[
                    row.groupName || t("Guruh ko‘rsatilmagan"),
                    row.paidAt
                      ? `${t("To‘langan")}: ${new Date(row.paidAt).toLocaleDateString("uz-UZ")}`
                      : row.dueDate
                        ? `${t("Muddat")}: ${new Date(row.dueDate).toLocaleDateString("uz-UZ")}`
                        : t("To‘lanmagan"),
                    row.note,
                  ]
                    .filter(Boolean)
                    .join(" • ")}
                </p>
              </div>
              <StatusBadge value={row.status} />
            </div>
          ))
        )}
      </section>

      <section className="clay-panel space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {t("Davomat tarixi")}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {t("Belgilangan: {v0}", { v0: profile.attendance.marked })}
            </span>
          </p>
          <Link
            to="/dashboard/attendance"
            search={profile.marks[0] ? { date: profile.marks[0].date } : {}}
            className="text-xs font-medium text-primary underline underline-offset-4"
          >
            {t("Davomatni ochish")}
          </Link>
        </div>
        {profile.marks.length === 0 ? (
          <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
            {t("Hozircha davomat belgilari yo‘q.")}
          </p>
        ) : (
          profile.marks.map((mark) => (
            <div
              key={`${mark.date}-${mark.groupName}`}
              className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {new Date(`${mark.date}T12:00:00`).toLocaleDateString("uz-UZ")}
                  {mark.groupName ? (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">{mark.groupName}</span>
                  ) : null}
                </p>
                <p className="truncate text-xs text-muted-foreground">{mark.note || t("Izoh yo‘q")}</p>
              </div>
              <span className="shrink-0 text-xs font-medium">
                {t(ATTENDANCE_STATUS_LABELS[mark.status as AttendanceStatus] ?? mark.status)}
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
