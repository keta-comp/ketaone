/**
 * Ega (owner) uchun bitta ekran.
 *
 * Sahifalar bo'ylab yurmasdan ham kunlik holat ko'rinishi kerak: ega telefonda
 * raqam izlaydi, modul ochmaydi. Shuning uchun bu yerda faqat qaror qabul
 * qiladigan sonlar — pul, qarz, bugungi ish va diqqat talab qiladigan holatlar.
 *
 * Yangi ma'lumot so'rovi qo'shilmaydi: ish ekrani olgan raqamlar shu yerga
 * keladi. Preset yashirgan bo'limga havola berilmaydi (hidden), aks holda
 * menyu bilan ekran bir-biriga zid tushadi.
 */

import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, CalendarCheck, TrendingDown, TrendingUp, Users, Wallet } from "lucide-react";

import { PageHeader, StatCard } from "@/components/app/primitives";
import { Button } from "@/components/ui/button";
import type { getBookingSummary } from "@/lib/appointments.functions";
import type { getEducationOverview } from "@/lib/education.functions";
import { t } from "@/lib/i18n";
import type { getDashboardKpis } from "@/lib/workspace.functions";
import { formatMoney } from "@/lib/types";

type Dashboard = Awaited<ReturnType<typeof getDashboardKpis>>;
type BookingSummary = Awaited<ReturnType<typeof getBookingSummary>>;
type EducationOverview = Awaited<ReturnType<typeof getEducationOverview>>;

export interface OwnerCockpitProps {
  businessName: string;
  currency: string;
  kpis: Dashboard["kpis"];
  todos: Dashboard["todos"];
  bookings: BookingSummary | null;
  education: EducationOverview | null;
  /** Preset yashirgan yo'llar — havola berilmaydi. */
  hidden: Set<string>;
  /** Sohani o'z atamasi bo'lsa («o'quvchi», «mijoz», «buyurtma»). */
  customerTerm?: string | undefined;
}

export function OwnerCockpit({
  businessName,
  currency,
  kpis,
  todos,
  bookings,
  education,
  hidden,
  customerTerm,
}: OwnerCockpitProps) {
  const navigate = useNavigate();
  const open = (to: string, search?: Record<string, string>) =>
    void navigate({ to, ...(search ? { search } : {}) } as never);
  // Yo'li yashirilgan kartochka link bo'lmaydi — son baribir haqiqiy.
  const card = (to: string) => (hidden.has(to) ? undefined : to);

  const studentWord = customerTerm?.trim() ? customerTerm.trim().toLowerCase() : t("Mijozlar");
  const debt = education
    ? {
        label: t("O‘quvchilar qarzdorligi"),
        value: formatMoney(education.tuition.debt, currency),
        hint: t("{v0} ta to‘lanmagan oylik", { v0: education.tuition.debtCount }),
        to: "/dashboard/payments",
      }
    : {
        label: t("Kutilayotgan to‘lovlar"),
        value: formatMoney(kpis.pendingPaymentsAmount, currency),
        hint: t("{v0} ta to‘lov", { v0: kpis.pendingPaymentsCount }),
        to: "/dashboard/payments",
      };
  const dayWord = education
    ? {
        label: t("Bugungi darslar"),
        value: education.lessonsToday.length,
        hint: t("Davomat: {v0} keldi, {v1} kelmadi", {
          v0: education.attendance.present,
          v1: education.attendance.absent,
        }),
        to: "/dashboard/attendance",
        icon: <CalendarCheck className="size-4" />,
      }
    : {
        label: t("Bugungi qabullar"),
        value: bookings?.todayCount ?? 0,
        hint: t("{v0} ta tasdiqlanmagan bron", { v0: bookings?.pendingConfirm ?? 0 }),
        to: "/dashboard/appointments",
        icon: <CalendarCheck className="size-4" />,
      };

  const money = [
    {
      label: t("Bugungi tushum"),
      value: formatMoney(kpis.revenueToday, currency),
      hint: `${t("Bu oy")}: ${formatMoney(kpis.revenueMonth, currency)}`,
      to: "/dashboard/payments",
      tone: "success" as const,
      icon: <TrendingUp className="size-4" />,
    },
    {
      label: t("Bugungi xarajat"),
      value: formatMoney(kpis.expenseToday, currency),
      hint: `${t("Bu oy")}: ${formatMoney(kpis.expenseMonth, currency)}`,
      to: "/dashboard/finance",
      tone: "default" as const,
      icon: <TrendingDown className="size-4" />,
    },
    {
      label: t("Sof foyda"),
      value: formatMoney(kpis.profitToday, currency),
      hint: `${t("Bu oy")}: ${formatMoney(kpis.profitMonth, currency)}`,
      to: "/dashboard/finance",
      tone: kpis.profitMonth < 0 ? ("danger" as const) : ("default" as const),
      icon:
        kpis.profitMonth < 0 ? (
          <TrendingDown className="size-4" />
        ) : (
          <TrendingUp className="size-4" />
        ),
    },
  ];

  const quickLinks = [
    { to: "/dashboard/payments", label: t("To‘lovlar") },
    education
      ? { to: "/dashboard/groups", label: t("Guruhlar") }
      : { to: "/dashboard/appointments", label: t("Qabullar") },
    { to: "/dashboard/customers", label: education ? t("O‘quvchilar") : t("Mijozlar") },
    { to: "/dashboard/employees", label: t("Xodimlar") },
    { to: "/dashboard/analytics", label: t("Hisobotlar") },
  ].filter((link) => !hidden.has(link.to));

  return (
    <>
      <PageHeader
        title={businessName || t("Biznesim")}
        description={t("Barcha muhim raqamlar shu yerda — bo‘limlarni izlash shart emas.")}
        actions={
          card("/dashboard/assistant") ? (
            <Button asChild variant="outline" size="sm">
              <Link to="/dashboard/assistant">{t("AI yordamchi")}</Link>
            </Button>
          ) : null
        }
      />

      <section className="clay-panel p-5">
        <h2 className="font-display text-lg font-semibold">{t("Pul")}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {money.map((item) => {
            const to = card(item.to);
            const tile = (
              <StatCard
                label={item.label}
                value={item.value}
                hint={item.hint}
                icon={item.icon}
                tone={item.tone}
              />
            );
            return to ? (
              <Link key={item.label} to={to as never} className="block">
                {tile}
              </Link>
            ) : (
              <div key={item.label}>{tile}</div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {t("Raqamni so‘rash kerak bo‘lsa — mikrofon tugmasini bosib so‘rang.")}
        </p>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={debt.label}
          value={debt.value}
          hint={debt.hint}
          icon={<Wallet className="size-4" />}
          tone="warning"
        />
        <StatCard
          label={dayWord.label}
          value={dayWord.value}
          hint={dayWord.hint}
          icon={dayWord.icon}
        />
        <StatCard
          label={t("Yangi {v0}", { v0: studentWord })}
          value={kpis.newCustomers}
          hint={t("Bugun qo‘shilgan")}
          icon={<Users className="size-4" />}
        />
        <StatCard
          label={t("Yaqin vazifalar")}
          value={kpis.dueTasks}
          hint={t("3 kun ichida bajarilishi kerak")}
          icon={<CalendarCheck className="size-4" />}
        />
      </div>

      <section className="clay-panel p-5">
        <h2 className="font-display text-lg font-semibold">{t("Diqqat kerak")}</h2>
        {todos.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {t("Hammasi joyida — kechiktirilgan ish yo‘q.")}
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            {todos.slice(0, 4).map((todo) => (
              <button
                key={todo.key}
                type="button"
                onClick={() => open(todo.to, todo.search)}
                className="clay-inset clay-hover flex items-center gap-2 rounded-full px-3 py-2 text-sm"
              >
                <span className="font-semibold tabular-nums">{todo.count}</span>
                <span className="min-w-0 truncate">{t(todo.label)}</span>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}
      </section>

      {quickLinks.length > 0 ? (
        <section className="clay-panel p-5">
          <h2 className="font-display text-lg font-semibold">{t("Tez kirish")}</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {quickLinks.map((link) => (
              <button
                key={link.to}
                type="button"
                onClick={() => open(link.to)}
                className="clay-inset clay-hover rounded-full px-3 py-2 text-sm font-medium"
              >
                {link.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
