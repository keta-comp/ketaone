import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  CalendarCheck,
  ClipboardList,
  Layers,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  UserRoundPlus,
  Users,
  Wallet,
} from "lucide-react";

import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard, StatusBadge } from "@/components/app/primitives";
import { QuickNewButton } from "@/components/app/crm-dialogs";
import { OwnerCockpit } from "@/components/app/OwnerCockpit";
import { Button } from "@/components/ui/button";
import { LIVE_REFETCH_MS } from "@/lib/polling";
import { getBookingSummary } from "@/lib/appointments.functions";
import { getMyCrmConfig, getMedicalDoctorActivity, getWidgetStats } from "@/lib/crm-config.functions";
import { getEducationOverview } from "@/lib/education.functions";
import { listUpcomingRecalls } from "@/lib/recall.functions";
import { mergeDoctorActivity } from "@/lib/dental";
import { monthLabel } from "@/lib/groups";
import { getDashboardKpis } from "@/lib/workspace.functions";
import {
  hiddenRoutesForPreset,
  homeRouteForPreset,
  isEducationPreset,
  isMedicalPreset,
  resolvePresetId,
} from "@/lib/presets";
import { listOrders } from "@/lib/orders.functions";
import { formatMoney } from "@/lib/types";
import { intlLocale, t } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/dashboard/")({
  head: () => ({
    meta: [
      { title: t("Ish ekrani — KetaOne") },
      {
        name: "description",
        content: t("Bugungi tushum, yangi mijozlar va bajarilishi kerak bo‘lgan ishlar bir ekranda."),
      },
      { property: "og:title", content: t("Ish ekrani — KetaOne") },
      { property: "og:description", content: t("Biznesingizning bugungi holati real ma’lumotlar asosida.") },
    ],
  }),
  // Rol sahifa chiqarilmasdan oldin ma'lum bo'lishi kerak: ustozga biznes bo'ylab
  // pul va qabul so'rovlari umuman bormasin.
  loader: async () => ({ role: (await getMyCrmConfig()).role }),
  component: DashboardEntry,
});

function DashboardEntry() {
  const { role } = Route.useLoaderData();
  if (role === "teacher") return <TeacherOverview />;
  // Ega — bitta ekran: modullarni izlamaydi, raqamlar shu yerda.
  return <Overview owner={role === "owner"} />;
}

/**
 * Ustozning ish ekrani — faqat o'z guruhi, o'z o'quvchilari va o'z guruhlariga
 * yozilgan oylik to'lovlar. Barcha raqamlar `getEducationOverview` ichida
 * allaqachon uning chegarasiga qisqartirilgan, shuning uchun bu yerda biznes
 * tushumi, xarajati yoki qabullari ko'rsatilmaydi va so'ralmaydi ham.
 */
function TeacherOverview() {
  const fetchEducation = useServerFn(getEducationOverview);
  const education = useQuery({
    queryKey: ["education-overview"],
    queryFn: () => fetchEducation(),
    refetchInterval: LIVE_REFETCH_MS,
  });

  if (education.isPending) return <LoadingState label={t("Ko‘rsatkichlar yuklanmoqda…")} />;
  if (education.error) return <ErrorState error={education.error} onRetry={() => void education.refetch()} />;

  const data = education.data;

  return (
    <>
      <PageHeader
        title={t("Ish ekrani")}
        description={t("Bu yerda faqat sizning guruhlaringiz, o‘quvchilaringiz va ularning to‘lovlari.")}
      />

      {data.enrolled === 0 && data.activeGroups + data.collectingGroups === 0 ? (
        <EmptyState
          title={t("Guruhlar")}
          description={t("Sizga biriktirilgan guruh yo‘q — guruhni ega yoki admin belgilaydi.")}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Link to="/dashboard/groups" className="block">
              <StatCard
                label={t("O‘quvchilar")}
                value={data.students}
                hint={t("Guruhda yurgan: {v0}", { v0: data.enrolled })}
                icon={<Users className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/groups" className="block">
              <StatCard
                label={t("Faol guruhlar")}
                value={data.activeGroups}
                hint={t("{v0} ta guruh to‘planyapti", { v0: data.collectingGroups })}
                icon={<Layers className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/attendance" className="block">
              <StatCard
                label={t("Bugungi darslar")}
                value={data.lessonsToday.length}
                hint={t("Guruh jadvalidagi dars kunlari bo‘yicha")}
                icon={<CalendarCheck className="size-4" />}
              />
            </Link>
            <StatCard
              label={t("Oylik tushum")}
              value={formatMoney(data.tuition.collected)}
              hint={t("Hisoblangan: {v0}", { v0: formatMoney(data.tuition.planned) })}
              icon={<TrendingUp className="size-4" />}
            />
            <StatCard
              label={t("O‘quvchilar qarzdorligi")}
              value={formatMoney(data.tuition.debt)}
              hint={t("{v0} ta to‘lanmagan oylik", { v0: data.tuition.debtCount })}
              icon={<Wallet className="size-4" />}
            />
          </div>

          <section className="clay-panel p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold">{t("Bugungi darslar")}</h2>
              <p className="text-xs text-muted-foreground tabular-nums">
                {t("Davomat belgilari: ") +
                  `${data.attendance.present} ${t("keldi")} · ${data.attendance.late} ${t("kechikdi")} · ${data.attendance.absent} ${t("kelmadi")} · ${data.attendance.excused} ${t("sababli")}`}
              </p>
            </div>
            {data.lessonsToday.length === 0 ? (
              <p className="mt-3 clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
                {t("Bugun dars kunlari rejalashtirilmagan — guruhda dars kunlarini belgilang.")}
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {data.lessonsToday.map((lesson) => (
                  <div
                    key={lesson.id}
                    className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {lesson.name}
                        {lesson.courseName ? (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            {lesson.courseName}
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-muted-foreground tabular-nums">
                        {t("{v0} ta o‘quvchi", {
                          v0: lesson.capacity > 0 ? `${lesson.members}/${lesson.capacity}` : lesson.members,
                        })}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <Link
                        to="/dashboard/attendance"
                        search={{ group: lesson.id }}
                        className="text-xs font-medium text-primary underline underline-offset-4"
                      >
                        {t("Davomat")}
                      </Link>
                      <Link
                        to="/dashboard/groups"
                        search={{ group: lesson.id }}
                        className="text-xs font-medium text-primary underline underline-offset-4"
                      >
                        {t("A’zolar")}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}

function Overview({ owner = false }: { owner?: boolean }) {
  const navigate = useNavigate();
  const fetchKpis = useServerFn(getDashboardKpis);
  const fetchOrders = useServerFn(listOrders);
  const fetchConfig = useServerFn(getMyCrmConfig);
  const fetchWidgets = useServerFn(getWidgetStats);
  const fetchBookings = useServerFn(getBookingSummary);
  const fetchDoctorPlans = useServerFn(getMedicalDoctorActivity);
  const fetchRecalls = useServerFn(listUpcomingRecalls);
  const fetchEducation = useServerFn(getEducationOverview);

  const crmConfig = useQuery({ queryKey: ["crm-config"], queryFn: () => fetchConfig() });
  const presetId = resolvePresetId(crmConfig.data?.industry, crmConfig.data?.config?.presetId);
  // Tibbiy sohada shifokor faoliyati ko'rsatkichi kerak: qabulxona emas, davolash.
  const isMedical = isMedicalPreset(presetId);
  // O‘quv markazida ish ekrani guruh, dars kuni va oylik qoldig‘ini ko‘rsatadi.
  const isEducation = isEducationPreset(presetId);
  // Klub presetlarida «Umumiy ko‘rinish» bo‘limi yo‘q — dashboard raqam so‘ramaydi,
  // birinchi bo‘limga yuboradi.
  const landing = homeRouteForPreset(presetId);
  // Preset bo'limi yashirgan sahifaga havola ham, uning ma'lumot so'rovi ham bo'lmaydi.
  const hidden = hiddenRoutesForPreset(presetId);
  const showOrders = !owner && !landing && !hidden.has("/dashboard/orders");
  const kpis = useQuery({
    queryKey: ["kpis"],
    queryFn: () => fetchKpis(),
    refetchInterval: LIVE_REFETCH_MS,
    enabled: !landing,
  });
  const bookings = useQuery({
    queryKey: ["booking-summary"],
    queryFn: () => fetchBookings(),
    refetchInterval: LIVE_REFETCH_MS,
    enabled: !landing,
  });
  const orders = useQuery({
    queryKey: ["orders", "recent"],
    queryFn: () => fetchOrders({ data: {} }),
    refetchInterval: LIVE_REFETCH_MS,
    enabled: showOrders,
  });
  const widgetStats = useQuery({
    queryKey: ["crm-widgets"],
    queryFn: () => fetchWidgets(),
    enabled: !owner && !landing && !!crmConfig.data?.hasConfig,
  });
  // Shifokorning bajarilgan muolajalari davolash rejasida turadi, qabul jadvalida emas.
  const doctorPlans = useQuery({
    queryKey: ["medical-doctor-activity"],
    queryFn: () => fetchDoctorPlans(),
    refetchInterval: LIVE_REFETCH_MS,
    enabled: !owner && !landing && isMedical,
  });
  // Qayta kelish sanasi qo'yilgan bemorlar: eslatma cron'i shu ro'yxatni yuboradi.
  const recalls = useQuery({
    queryKey: ["upcoming-recalls"],
    queryFn: () => fetchRecalls(),
    refetchInterval: LIVE_REFETCH_MS,
    enabled: !owner && !landing && isMedical,
  });
  // O‘quv markazi ko‘rsatkichlari yadro jadvallarida: CRM modullari yashirilgan.
  const education = useQuery({
    queryKey: ["education-overview"],
    queryFn: () => fetchEducation(),
    refetchInterval: LIVE_REFETCH_MS,
    enabled: !landing && isEducation,
  });

  if (!crmConfig.isPending && landing) return <Navigate to={landing} replace />;
  if (kpis.isPending) return <LoadingState label={t("Ko‘rsatkichlar yuklanmoqda…")} />;
  if (kpis.error) return <ErrorState error={kpis.error} onRetry={() => void kpis.refetch()} />;

  const data = kpis.data.kpis;
  const todos = kpis.data.todos;
  const currency = data.currency;
  const terms = crmConfig.data?.config?.terminology ?? {};
  // Ega uchun ekran shu yerda tugaydi — modullarga kirib yurish shart emas.
  if (owner)
    return (
      <OwnerCockpit
        businessName={crmConfig.data?.businessName ?? ""}
        currency={currency}
        kpis={data}
        todos={todos}
        bookings={bookings.data ?? null}
        education={education.data ?? null}
        hidden={hidden}
        customerTerm={terms["customer"]}
      />
    );
  const doctors = mergeDoctorActivity(bookings.data?.byEmployee ?? [], doctorPlans.data ?? []);

  return (
    <>
      <PageHeader
        title={t("Ish ekrani")}
        description={t("Bugungi holat — barcha raqamlar bazadagi real ma’lumotlardan.")}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link to="/dashboard/analytics">{t("Hisobotlar")}</Link>
            </Button>
            {/* Telefonda «+ Yangi» suzuvchi tugma orqali ochiladi. */}
            <span className="hidden lg:inline-flex">
              <QuickNewButton industry={crmConfig.data?.industry} size="sm" />
            </span>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Link to="/dashboard/payments" className="block">
          <StatCard
            label={t("Bugungi tushum")}
            value={formatMoney(data.revenueToday, currency)}
            hint={`Bu oy: ${formatMoney(data.revenueMonth, currency)}`}
            icon={<TrendingUp className="size-4" />}
          />
        </Link>
        <Link to="/dashboard/finance" className="block">
          <StatCard
            label={t("Bugungi xarajat")}
            value={formatMoney(data.expenseToday, currency)}
            hint={`Bu oy: ${formatMoney(data.expenseMonth, currency)}`}
            icon={<TrendingDown className="size-4" />}
          />
        </Link>
        <Link to="/dashboard/finance" className="block">
          <StatCard
            label={t("Sof foyda")}
            value={formatMoney(data.profitToday, currency)}
            hint={`${t("Bu oy")}: ${formatMoney(data.profitMonth, currency)}`}
            icon={data.profitMonth < 0 ? <TrendingDown className="size-4" /> : <TrendingUp className="size-4" />}
          />
        </Link>
        <Link to="/dashboard/customers" className="block">
          <StatCard
            label={terms["customer"] ? t("Yangi {v0}", { v0: terms["customer"].toLowerCase() }) : t("Yangi mijozlar")}
            value={data.newCustomers}
            hint={t("Bugun qo‘shilgan")}
            icon={<UserRoundPlus className="size-4" />}
          />
        </Link>
        {showOrders ? (
          <Link to="/dashboard/orders" className="block">
            <StatCard
              label={t("Yangi buyurtmalar")}
              value={data.newOrders}
              hint={t("Bugun yaratilgan")}
              icon={<ShoppingCart className="size-4" />}
            />
          </Link>
        ) : null}
        <Link to="/dashboard/payments" search={{ status: "pending" }} className="block">
          <StatCard
            label={t("Kutilayotgan to‘lovlar")}
            value={formatMoney(data.pendingPaymentsAmount, currency)}
            hint={t("{v0} ta to‘lov", { v0: data.pendingPaymentsCount })}
            icon={<Wallet className="size-4" />}
          />
        </Link>
        <Link to="/dashboard/tasks" className="block">
          <StatCard
            label={t("Yaqin vazifalar")}
            value={data.dueTasks}
            hint={t("3 kun ichida bajarilishi kerak")}
            icon={<ClipboardList className="size-4" />}
          />
        </Link>
      </div>

      {education.data ? (
        <section className="clay-panel p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-semibold">{t("O‘quv markazi")}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("{v0} oylik hisobi — guruhlar, davomat va to‘lovlar bazadan.", {
                  v0: monthLabel(education.data.period),
                })}
              </p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/groups">{t("Guruhlar")}</Link>
            </Button>
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Link to="/dashboard/customers" className="block">
              <StatCard
                label={t("O‘quvchilar")}
                value={education.data.students}
                hint={t("Guruhda yurgan: {v0}", { v0: education.data.enrolled })}
                icon={<Users className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/customers" className="block">
              <StatCard
                label={t("Yangi o‘quvchilar")}
                value={education.data.newStudents}
                hint={t("Shu oyda ro‘yxatdan o‘tgan")}
                icon={<UserRoundPlus className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/groups" className="block">
              <StatCard
                label={t("Faol guruhlar")}
                value={education.data.activeGroups}
                hint={t("{v0} ta guruh to‘planyapti", { v0: education.data.collectingGroups })}
                icon={<Layers className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/attendance" className="block">
              <StatCard
                label={t("Bugungi darslar")}
                value={education.data.lessonsToday.length}
                hint={t("Guruh jadvalidagi dars kunlari bo‘yicha")}
                icon={<CalendarCheck className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/payments" search={{ status: "all" }} className="block">
              <StatCard
                label={t("Oylik tushum")}
                value={formatMoney(education.data.tuition.collected, currency)}
                hint={t("Hisoblangan: {v0}", { v0: formatMoney(education.data.tuition.planned, currency) })}
                icon={<TrendingUp className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/finance" className="block">
              <StatCard
                label={t("Oylik xarajat")}
                value={formatMoney(data.expenseMonth, currency)}
                hint={t("Ish haqi, joy, kommunal va reklama")}
                icon={<TrendingDown className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/finance" className="block">
              <StatCard
                label={t("Sof foyda (oy)")}
                value={formatMoney(data.profitMonth, currency)}
                hint={t("Tushumdan xarajat ayirilgan")}
                icon={data.profitMonth < 0 ? <TrendingDown className="size-4" /> : <TrendingUp className="size-4" />}
              />
            </Link>
            <Link to="/dashboard/payments" search={{ status: "pending" }} className="block">
              <StatCard
                label={t("O‘quvchilar qarzdorligi")}
                value={formatMoney(education.data.tuition.debt, currency)}
                hint={t("{v0} ta to‘lanmagan oylik", { v0: education.data.tuition.debtCount })}
                icon={<Wallet className="size-4" />}
              />
            </Link>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold">{t("Bugungi darslar")}</p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {t("Davomat belgilari: ") +
                  `${education.data.attendance.present} ${t("keldi")} · ${education.data.attendance.late} ${t("kechikdi")} · ${education.data.attendance.absent} ${t("kelmadi")} · ${education.data.attendance.excused} ${t("sababli")}`}
              </p>
            </div>
            {education.data.lessonsToday.length === 0 ? (
              <p className="clay-inset rounded-2xl px-3 py-2 text-sm text-muted-foreground">
                {t("Bugun dars kunlari rejalashtirilmagan — guruhda dars kunlarini belgilang.")}
              </p>
            ) : (
              education.data.lessonsToday.map((lesson) => (
                <div
                  key={lesson.id}
                  className="clay-inset flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {lesson.name}
                      {lesson.courseName ? (
                        <span className="ml-2 text-xs font-normal text-muted-foreground">
                          {lesson.courseName}
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-muted-foreground tabular-nums">
                      {lesson.teacherName || t("O‘qituvisiz")} ·{" "}
                      {t("{v0} ta o‘quvchi", {
                        v0: lesson.capacity > 0 ? `${lesson.members}/${lesson.capacity}` : lesson.members,
                      })}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <Link
                      to="/dashboard/attendance"
                      search={{ group: lesson.id }}
                      className="text-xs font-medium text-primary underline underline-offset-4"
                    >
                      {t("Davomat")}
                    </Link>
                    <Link
                      to="/dashboard/groups"
                      search={{ group: lesson.id }}
                      className="text-xs font-medium text-primary underline underline-offset-4"
                    >
                      {t("A’zolar")}
                    </Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      <section className="clay-panel p-5">
        <h2 className="font-display text-lg font-semibold">{t("Bugun nima qilish kerak?")}</h2>
        {todos.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Hammasi joyida — kechiktirilgan ish yo‘q.")}
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {todos.map((todo) => (
              <button
                key={todo.key}
                type="button"
                onClick={() =>
                  void navigate({
                    to: todo.to,
                    ...(todo.search ? { search: todo.search } : {}),
                  } as never)
                }
                className="clay-inset clay-hover flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left"
              >
                <span className="text-sm">
                  <span className="font-semibold tabular-nums">{todo.count}</span>{" "}{t("ta")} {t(todo.label)}
                </span>
                <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}
      </section>

      {bookings.data ? (
        <section className="clay-panel p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-semibold">{t("Qabullar")}</h2>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/appointments">{t("Barchasi")}</Link>
            </Button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={t("Bugungi qabullar")}
              value={bookings.data.todayCount}
              hint={`${t("Bemorlar")}: ${bookings.data.todayPatients} · ${t("Hafta")}: ${bookings.data.weekCount} · ${t("Oy")}: ${bookings.data.monthCount}`}
              icon={<CalendarCheck className="size-4" />}
            />
            <StatCard
              label={t("Tasdiqlanmagan bronlar")}
              value={bookings.data.pendingConfirm}
              hint={t("Holati 'yangi' bo'lgan bronlar")}
            />
            <StatCard
              label={t("Bekor qilingan / kelmagan (oy)")}
              value={`${bookings.data.cancelledMonth} / ${bookings.data.noShowMonth}`}
              hint={t("Shu oy ichida")}
            />
            <StatCard
              label={t("Xizmat tushumi (oy)")}
              value={formatMoney(bookings.data.revenueMonth, currency)}
              hint={t("Yakunlangan bronlar narxi bo'yicha")}
            />
          </div>
          {bookings.data.upcoming.length > 0 ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {bookings.data.upcoming.map((appointment) => {
                const customer = (appointment.customers ?? null) as { full_name?: string | null } | null;
                const employee = (appointment.employees ?? null) as { full_name?: string | null } | null;
                return (
                  <div key={appointment.id} className="clay-inset flex items-center justify-between gap-3 rounded-2xl px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {new Date(appointment.starts_at).toLocaleString(intlLocale(), {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                        {" — "}
                        {customer?.full_name ?? appointment.service_name ?? "—"}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{employee?.full_name ?? t("Xodimsiz")}</p>
                    </div>
                    <StatusBadge value={appointment.status} />
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {isMedical && doctors.length > 0 ? (
        <section className="clay-panel p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold">{t("Shifokorlar faoliyati")}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("Shu oy: qabul, muolaja va yopilgan tushum.")}
              </p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/dashboard/employees">{t("Barchasi")}</Link>
            </Button>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {doctors.map((doctor) => (
              <div key={`${doctor.id || "ism"}-${doctor.name}`} className="clay-inset rounded-2xl px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-sm font-medium">{doctor.name}</p>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {formatMoney(doctor.revenue, currency)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {t("{v0} ta qabul", { v0: doctor.visits })} · {t("{v0} ta bemor", { v0: doctor.patients })}
                  {doctor.procedures + doctor.planned > 0
                    ? ` · ${t("{v0} ta muolaja", { v0: doctor.procedures })}${
                        doctor.planned > 0 ? ` · ${t("{v0} ta rejadagi", { v0: doctor.planned })}` : ""
                      }`
                    : ""}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {isMedical && (recalls.data?.length ?? 0) > 0 ? (
        <section className="clay-panel p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold">{t("Qayta kelishi kutilayotgan bemorlar")}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("Ko‘rik yozuvida sana belgilangan bo‘lsa, eslatma o‘zi ketadi.")}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums">
              {recalls.data?.length ?? 0}
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {(recalls.data ?? []).slice(0, 9).map((entry) => (
              <div key={entry.record_id} className="clay-inset rounded-2xl px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  {entry.patient_id ? (
                    <Link
                      to="/dashboard/customers/$id"
                      params={{ id: entry.patient_id }}
                      className="min-w-0 truncate text-sm font-medium hover:underline"
                    >
                      {entry.patient_name}
                    </Link>
                  ) : (
                    <p className="min-w-0 truncate text-sm font-medium">{entry.patient_name}</p>
                  )}
                  <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">
                    {entry.late_days === 0 ? t("Bugun") : t("{v0} kun kechikkan", { v0: entry.late_days })}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(`${entry.recall_date}T00:00:00Z`).toLocaleDateString(intlLocale(), {
                    day: "numeric",
                    month: "long",
                    timeZone: "UTC",
                  })}
                  {" · "}
                  {t(entry.module_label)}
                  {entry.reminded_at ? ` · ${t("Eslatma yuborildi")}` : ""}
                </p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {crmConfig.data?.hasConfig && (crmConfig.data.config?.dashboardWidgets?.length ?? 0) > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(crmConfig.data.config?.dashboardWidgets ?? [])
            .filter((widget) => showOrders || widget.kind !== "legacy_today_orders")
            .map((widget) => (
            <StatCard
              key={widget.key}
              label={t(widget.label)}
              value={
                widget.kind === "legacy_today_revenue" ||
                widget.kind === "field_sum" ||
                widget.kind === "field_difference"
                  ? formatMoney(widgetStats.data?.widgets?.[widget.key] ?? 0, currency)
                  : (widgetStats.data?.widgets?.[widget.key] ?? 0)
              }
            />
          ))}
        </div>
      ) : null}

      <div className="grid gap-4">
        {showOrders ? (
          <section className="clay-panel p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold">{t("Oxirgi buyurtmalar")}</h2>
              <Button asChild variant="ghost" size="sm">
                <Link to="/dashboard/orders">{t("Barchasi")}</Link>
              </Button>
            </div>
            <div className="mt-3 space-y-2">
              {(orders.data ?? []).slice(0, 5).map((order) => (
                <div key={order.id} className="clay-inset flex items-center justify-between gap-3 rounded-2xl px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">#{order.order_number}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatMoney(order.total, currency)}
                    </p>
                  </div>
                  <StatusBadge value={order.status} />
                </div>
              ))}
              {(orders.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("Hozircha buyurtma yo‘q.")}</p>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </>
  );
}
