/**
 * Elektron navbat — qabulxona yoki devor ekranidagi jonli ro'yxat.
 *
 * Manba — bugungi qabullar (`appointments`): raqam, vaqt, xizmat va usta/shifokor.
 * Tashxis, telefon va boshqa shaxsiy maydonlar bu sahifaga chiqmaydi, shuning uchun
 * ekran odam ko'z oldida turaveradi. Sahifa faqat menyuda navbat bo'limi bo'lgan
 * sohalarda ochiladi (klinika, stomatologiya): boshqa yo'nalishda sahifa o'z uyiga qaytadi.
 */
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Maximize, Minimize, RefreshCw } from "lucide-react";

import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/app/primitives";
import { Button } from "@/components/ui/button";
import { listAppointments } from "@/lib/appointments.functions";
import { dayBoundsIso } from "@/lib/booking";
import { intlLocale, t } from "@/lib/i18n";
import { LIVE_REFETCH_MS } from "@/lib/polling";
import { buildQueueBoard, type QueueSourceRow, type QueueTicket } from "@/lib/queue";
import { useSectionVisibility } from "@/lib/section-visibility";
import { useTerminology } from "@/lib/terminology";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/dashboard/queue")({
  head: () => ({
    meta: [
      { title: t("Elektron navbat — KetaOne") },
      { name: "description", content: t("Bugungi navbat: raqam, vaqt va xizmat.") },
    ],
  }),
  component: QueuePage,
});

/** Kichik zallarda ro'yxat cheksiz o'smasin — qolgani son bilan ko'rsatiladi. */
const VISIBLE_WAITING = 12;

const QUEUE_ROUTE = "/dashboard/queue";

function todayKey(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Brauzerning to'liq ekrani: TV'ga uzatilganda panel va sarlavha chetda qoladi. */
function useFullScreen() {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const sync = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    void document.documentElement.requestFullscreen().catch(() => undefined);
  };
  return { active, toggle };
}

function Ticket({ ticket, lead }: { ticket: QueueTicket; lead: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center gap-4 rounded-2xl px-5 py-4",
        lead ? "bg-primary text-primary-foreground" : "clay-inset",
      )}
    >
      <span className={cn("font-display font-bold tabular-nums", lead ? "text-5xl" : "text-3xl")}>
        {ticket.label}
      </span>
      <div className="min-w-0">
        <p className={cn("truncate font-semibold", lead ? "text-lg" : "text-sm")}>
          {ticket.person || ticket.service || t("Mijoz")}
        </p>
        <p className={cn("truncate text-xs", lead ? "text-primary-foreground/80" : "text-muted-foreground")}>
          {[ticket.time, ticket.service, ticket.staff].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}

function QueuePage() {
  const fetchAppointments = useServerFn(listAppointments);
  const { loading, offers, homeRoute } = useSectionVisibility();
  const { term } = useTerminology();
  const people = term("customers").many;
  const screen = useFullScreen();
  const day = todayKey();
  const bounds = dayBoundsIso(day);

  const query = useQuery({
    queryKey: ["queue-board", bounds.from],
    queryFn: () => fetchAppointments({ data: { from: bounds.from, to: bounds.to } }),
    refetchInterval: LIVE_REFETCH_MS,
  });

  // Navbat bo'limi preset menyuda bo'lmasa sahifa o'z uyiga qaytadi: do'kon, o'quv
  // markazi va klublarda bu ekran umuman yo'q.
  if (!loading && !offers(QUEUE_ROUTE)) return <Navigate to={homeRoute} replace />;
  if (query.isPending) return <LoadingState label={t("Navbat yuklanmoqda…")} />;
  if (query.isError) return <ErrorState error={query.error} />;

  const board = buildQueueBoard((query.data ?? []) as unknown as QueueSourceRow[]);
  const waiting = board.waiting.slice(0, VISIBLE_WAITING);
  // Ichkarida hech kim bo'lmasa birinchi kutuvchi chaqirilgan deb ko'rsatiladi.
  const leadId = board.serving[0]?.id ?? board.next?.id;

  return (
    <>
      <PageHeader
        title={t("Elektron navbat")}
        description={t("Ekran jonli yangilanadi — navbat raqami o‘zgarishi bilan ko‘rinadi.")}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()} disabled={query.isFetching}>
              <RefreshCw className={cn("size-4", query.isFetching && "animate-spin")} aria-hidden />
              {t("Yangilash")}
            </Button>
            <Button variant="outline" size="sm" onClick={screen.toggle}>
              {screen.active ? (
                <Minimize className="size-4" aria-hidden />
              ) : (
                <Maximize className="size-4" aria-hidden />
              )}
              {screen.active ? t("Kichraytirish") : t("To‘liq ekran")}
            </Button>
          </>
        }
      />

      {board.pending === 0 ? (
        <EmptyState title={t("Bugun navbat bo‘sh")} description={t("Qabulga yozilgan mijozlar shu yerda ko‘rinadi.")} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="clay-panel p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t("Ichkarida")}</h2>
              <span className="text-xs text-muted-foreground">
                {new Date(`${day}T12:00:00`).toLocaleDateString(intlLocale(), {
                  day: "numeric",
                  month: "long",
                  weekday: "long",
                })}
              </span>
            </div>
            <div className="mt-3 grid gap-2">
              {board.serving.length ? (
                board.serving.map((ticket) => <Ticket key={ticket.id} ticket={ticket} lead />)
              ) : (
                <p className="clay-inset rounded-2xl px-4 py-6 text-center text-sm text-muted-foreground">
                  {t("Hozircha hech kim ichkarida emas")}
                </p>
              )}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <div className="clay-inset rounded-2xl px-4 py-3">
                <p className="text-xs text-muted-foreground">{t("Navbatda")}</p>
                <p className="font-display text-2xl font-semibold tabular-nums">{board.waiting.length}</p>
              </div>
              <div className="clay-inset rounded-2xl px-4 py-3">
                <p className="text-xs text-muted-foreground">{t("Yakunlandi")}</p>
                <p className="font-display text-2xl font-semibold tabular-nums">{board.done}</p>
              </div>
            </div>
          </section>

          <section className="clay-panel p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{people}</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {waiting.map((ticket) => (
                <Ticket key={ticket.id} ticket={ticket} lead={ticket.id === leadId} />
              ))}
            </div>
            {board.waiting.length > waiting.length ? (
              <p className="mt-3 text-xs text-muted-foreground">
                {t("Yana {v0} kishi navbatda", { v0: board.waiting.length - waiting.length })}
              </p>
            ) : null}
          </section>
        </div>
      )}
    </>
  );
}
