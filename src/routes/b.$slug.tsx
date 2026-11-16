import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, Clock, ExternalLink, Phone, Scissors, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { NyCorners, Snowfall, SnowflakeIcon } from "@/components/app/Snowfall";
import { avansFor } from "@/lib/deposit";
import type { DepositPaymentInfo } from "@/lib/deposit-collection.server";
import { APPOINTMENT_STATUS_LABELS, type AppointmentStatus } from "@/lib/booking";
import {
  createPublicBooking,
  getPublicBookingMeta,
  getPublicBookingPage,
  getPublicBookingStatus,
  getPublicSlots,
  uploadDepositReceipt,
  type PublicBookingStatus,
} from "@/lib/public-booking.functions";
import { intlLocale, t } from "@/lib/i18n";
import { LEGAL_LABELS, LEGAL_PATHS } from "@/lib/legal";
import { canonicalPhone } from "@/lib/phone";
import { serviceTermsForPreset } from "@/lib/presets";
import { seasonTheme } from "@/lib/seasonal-theme";
import { formatMoney } from "@/lib/types";
import { friendlyError } from "@/lib/friendly-error";
import { seoTags } from "@/lib/seo";

export const Route = createFileRoute("/b/$slug")({
  // Instagram bio/story'dan kelgan havola kartochkasida salon nomi ko'rinishi uchun
  // sarlavha server tomondan tayyorlanadi; sahifaning o'zi ma'lumotni alohida oladi.
  loader: async ({ params }) => {
    try {
      const meta = await getPublicBookingMeta({ data: { slug: params.slug ?? "" } });
      // `available: false` — slug mavjud emas yoki onlayn qabul yopilgan. Buni
      // server tomonda bilib olamiz, aks holda mijoz (va Googlebot) HTML'da
      // faqat «Yuklanmoqda…»ni ko'rib, javobni brauzer JS'ini kutib o'tiradi.
      return { businessName: meta.name, unavailable: meta.available === false };
    } catch {
      return { businessName: "", unavailable: false };
    }
  },
  head: ({ params, loaderData }) => {
    const name = loaderData?.businessName ?? "";
    const unavailable = loaderData?.unavailable ?? false;
    return seoTags({
      title: name ? t("{business} — onlayn qabul", { business: name }) : t("Onlayn qabul — KetaOne"),
      description: t("Xizmatni, sanani va vaqtni tanlab onlayn yoziling."),
      path: `/b/${params.slug ?? ""}`,
      // Biznes nomi server tomondan sarlavhaga chiqqani uchun har sahifa endi
      // o'ziga xos — avvalgi «noqischa nusxa» xavfi (noindex) bekor qilindi.
      // Bunday holatda javob aniq: havola o'lgan sahifa qidiruvga chiqmaydi.
      ...(unavailable ? { robots: "noindex" } : {}),
    });
  },
  // Mavsum terisi havoladagi `?theme=` bilan ham yoqiladi — dekabrgacha demo
  // ko'rsatish uchun bitta parametr yetarli, sozlama yoki baza yozuvi kerak emas.
  validateSearch: (search: Record<string, unknown>): { theme?: string } =>
    typeof search["theme"] === "string" ? { theme: search["theme"] as string } : {},
  component: PublicBookingPage,
});

function todayIso(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function maxDateIso(): string {
  const now = new Date();
  now.setDate(now.getDate() + 60);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function PublicBookingPage() {
  const { slug } = Route.useParams();
  const loaderData = Route.useLoaderData();
  const search = Route.useSearch();
  const fetchPage = useServerFn(getPublicBookingPage);
  const fetchSlots = useServerFn(getPublicSlots);
  const book = useServerFn(createPublicBooking);

  const [serviceId, setServiceId] = useState("");
  const [employeeId, setEmployeeId] = useState("any");
  const [date, setDate] = useState(todayIso());
  const [slot, setSlot] = useState<{ starts_at: string; employee_id: string } | null>(null);
  const [form, setForm] = useState({ full_name: "", phone: "", note: "" });
  const [done, setDone] = useState<{
    starts_at: string;
    ends_at: string;
    employee_name: string;
    deposit_amount: number;
    deposit: DepositPaymentInfo | null;
  } | null>(null);
  // «Holatim» — bron oqimidan alohida: mijoz akkauntsiz tasdiqlanganmi-yo'qmi ko'radi.
  const [view, setView] = useState<"book" | "status">("book");
  const [statusPhone, setStatusPhone] = useState("");
  // Teri faqat brauzerda yoqiladi. Server HTML'ida klass bo'lmasa, bo'yash
  // brauzerdagi nusxa bilan bir xil bo'ladi va sahifa ochilganda bir lahzaga
  // o'zgarib ketmaydi.
  const [ny, setNy] = useState(false);
  useEffect(() => {
    setNy(seasonTheme(new Date(), search.theme) === "newyear");
  }, [search.theme]);

  const page = useQuery({
    queryKey: ["public-booking", slug],
    queryFn: () => fetchPage({ data: { slug } }),
    // Havola o'lgani serverda ma'lum — keraksiz urinish va takrorlanuvchi
    // so'rovlar mijozga hech narsa bermaydi.
    enabled: !loaderData?.unavailable,
  });

  const activeServiceId = serviceId || (page.data?.services[0]?.id ?? "");
  const activeService = page.data?.services.find((service) => service.id === activeServiceId) ?? null;
  // Xizmatda depozit qoidasi bo'lmasa biznesning umumiy avans summasi olinadi:
  // shunda mijoz forma yonida ko'rgan raqam bron yaratilganda so'raladigan
  // summa bilan bir xil qoladi.
  const activeDeposit = activeService
    ? avansFor(activeService, Number(activeService.price), {
        enabled: page.data?.depositEnabled ?? false,
        amount: page.data?.depositAmount ?? 0,
      })
    : 0;

  const slots = useQuery({
    queryKey: ["public-slots", slug, activeServiceId, employeeId, date],
    queryFn: () =>
      fetchSlots({
        data: {
          slug,
          serviceId: activeServiceId,
          date,
          ...(employeeId !== "any" ? { employeeId } : {}),
        },
      }),
    enabled: !!activeServiceId && !done && view === "book",
  });

  const bookMutation = useMutation({
    mutationFn: () =>
      book({
        data: {
          slug,
          serviceId: activeServiceId,
          starts_at: slot?.starts_at ?? "",
          full_name: form.full_name,
          phone: form.phone,
          note: form.note || undefined,
          ...(employeeId !== "any" ? { employeeId } : {}),
        },
      }),
    onSuccess: (result) => {
      setDone(result);
      toast.success(t("Bron qabul qilindi"));
    },
    onError: (error: unknown) => {
      toast.error(friendlyError(error, t("Amalga oshmadi")));
      setSlot(null);
      void slots.refetch();
    },
  });

  if (loaderData?.unavailable) return <BookingUnavailableNotice />;

  if (page.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <p className="text-sm text-muted-foreground">{t("Yuklanmoqda…")}</p>
      </div>
    );
  }

  if (page.error || !page.data) return <BookingUnavailableNotice />;

  const { businessName, services, employees, phone, logoUrl, workWindow, presetId } = page.data;
  // Klubning katalogi — qurilma va stollar; ommaviy sahifa ham shu nom bilan yuritadi.
  const serviceTerm = serviceTermsForPreset(presetId);
  // Ish vaqti slotlar hisoblangan oynadan olinadi. Tanlangan kun bo'yicha aniq
  // oyna kelguncha server ham shu qoidadan yozgan `workWindow` turadi — shuning
  // uchun sahifa ochilishida raqam bir soniyaga boshqasiga o'zgarmaydi.
  const hoursLabel = slots.data?.workWindow || workWindow;
  // Telefon sozlamada "901234567" deb yozilgan bo'lsa ham raqam to'liq teriladi.
  const dialHref = phone ? `tel:${canonicalPhone(phone).replace(/[^\d+]/g, "")}` : "";

  if (done) {
    return (
      <div className={`flex min-h-screen items-center justify-center p-4${ny ? " ny-page" : ""}`}>
        {ny ? <NyCorners /> : null}
        {ny ? <Snowfall /> : null}
        <div className="clay-panel w-full max-w-md p-8 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-emerald-500/10">
            <CalendarClock className="size-6 text-emerald-600" />
          </div>
          <h1 className="mt-4 text-xl font-semibold">{t("Bron qabul qilindi")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {businessName} —{" "}
            {new Date(done.starts_at).toLocaleString(intlLocale(), {
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          {done.employee_name ? (
            <p className="mt-1 text-sm text-muted-foreground">{t("Usta")}: {done.employee_name}</p>
          ) : null}
          <p className="mt-4 text-sm text-muted-foreground">
            {t("Administrator siz bilan bog'lanib bronni tasdiqlaydi.")}
          </p>
          {/* Avans qadami — faqat egasi tugmani yoqqan biznesda va summa
              so'ralganda ko'rinadi. O'chiq biznesda mijoz eski panelni ko'radi. */}
          {done.deposit ? (
            <DepositStep slug={slug} info={done.deposit} />
          ) : done.deposit_amount > 0 ? (
            <p className="mt-2 rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700">
              {t("Depozit: {sum}", { sum: formatMoney(done.deposit_amount) })}
            </p>
          ) : null}
          {phone ? (
            <a
              href={dialHref}
              className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-primary"
            >
              <Phone className="size-4" />
              {phone}
            </a>
          ) : null}
          <Button
            className="mt-6 w-full"
            onClick={() => {
              setStatusPhone(form.phone);
              setView("status");
              setDone(null);
            }}
          >
            {t("Holatimni ko'rish")}
          </Button>
          <Button
            className="mt-2 w-full"
            variant="outline"
            onClick={() => {
              setDone(null);
              setSlot(null);
              setForm({ full_name: "", phone: "", note: "" });
            }}
          >
            {t("Yangi bron yaratish")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    // Teri kenglikda bo'yalishi uchun qatlam ustunda emas, uning ustidagi
    // to'liq kenglikdagi qopqoqda turadi: `max-w-lg` ustuning o'ziga berilsa,
    // keng ekranda yon tomonlar oq bo'lib qolardi.
    <div className={ny ? "ny-page" : "contents"}>
      {ny ? <NyCorners /> : null}
      {ny ? <Snowfall /> : null}
      {/* Ustun burchak rasmlarining ustida turadi (`z-[2]`): aks holda
          telefonda shoxlar sarlavha va til tugmasini bosib qolardi. */}
      <div
        className={`mx-auto flex min-h-screen max-w-lg flex-col gap-4 p-4 sm:py-8${ny ? " relative z-[2]" : ""}`}
      >
      {/* Mijoz akkaunt ochmaydi — tilni shu yerdan almashtiradi (landing sahifadagi bitta komponent). */}
      <div className="flex justify-end">
        <LanguageSwitcher variant="ghost" showLabel />
      </div>
      <header className="text-center">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={t("{v0} logotipi", { v0: businessName })}
            className="mx-auto size-16 rounded-2xl object-contain"
          />
        ) : (
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10">
            <Scissors className="size-6 text-primary" />
          </div>
        )}
        <h1 className="mt-3 font-display text-2xl font-semibold">{businessName}</h1>
        <p className="text-sm text-muted-foreground">{t("Onlayn qabul — vaqtingizni tanlang")}</p>
        {phone ? (
          <a
            href={dialHref}
            className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary"
          >
            <Phone className="size-4" />
            {phone}
          </a>
        ) : null}
        {hoursLabel ? (
          <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            {hoursLabel}
          </p>
        ) : null}
      </header>

      <div className="clay-panel grid grid-cols-2 gap-1 p-1">
        <button
          type="button"
          onClick={() => setView("book")}
          className={
            view === "book"
              ? "rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
              : "rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted"
          }
        >
          {ny ? <SnowflakeIcon className="me-1.5 inline size-3.5" /> : null}
          {t("Bron qilish")}
        </button>
        <button
          type="button"
          onClick={() => setView("status")}
          className={
            view === "status"
              ? "rounded-xl bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
              : "rounded-xl px-3 py-2 text-sm text-muted-foreground hover:bg-muted"
          }
        >
          {t("Holatim")}
        </button>
      </div>

      {view === "book" ? (
        <>
          <div className="clay-panel relative grid gap-3 p-4">
            {ny ? <SnowflakeIcon className="ny-mark" /> : null}
            <div className="min-w-0">
              <Label htmlFor="pb-service">{serviceTerm.one}</Label>
              <Select value={activeServiceId} onValueChange={(value) => { setServiceId(value); setSlot(null); }}>
                <SelectTrigger id="pb-service">
                  <SelectValue placeholder={t("{term}ni tanlang", { term: serviceTerm.one })} />
                </SelectTrigger>
                <SelectContent>
                  {services.map((service) => (
                    <SelectItem key={service.id} value={service.id}>
                      {service.name} · {service.duration_minutes} {t("min")} · {formatMoney(Number(service.price))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {employees.length > 0 ? (
              <div className="min-w-0">
                <Label htmlFor="pb-employee">{t("Xodim")}</Label>
                <Select
                  value={employeeId}
                  onValueChange={(value) => {
                    setEmployeeId(value);
                    setSlot(null);
                  }}
                >
                  <SelectTrigger id="pb-employee">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">{t("Birinchi bo'sh xodim")}</SelectItem>
                    {employees.map((employee) => (
                      <SelectItem key={employee.id} value={employee.id}>
                        {employee.full_name}
                        {employee.position ? ` · ${employee.position}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="min-w-0">
              <Label htmlFor="pb-date">{t("Sana")}</Label>
              <Input
                id="pb-date"
                type="date"
                min={todayIso()}
                max={maxDateIso()}
                value={date}
                onChange={(event) => {
                  setDate(event.target.value || todayIso());
                  setSlot(null);
                }}
              />
            </div>
          </div>

          <div className="clay-panel relative p-4">
            {ny ? <SnowflakeIcon className="ny-mark" /> : null}
            <p className="text-sm font-medium">{t("Bo'sh vaqtlar")}</p>
            {slots.isPending ? (
              <p className="mt-2 text-sm text-muted-foreground">{t("Vaqtlar yuklanmoqda…")}</p>
            ) : slots.error ? (
              <p className="mt-2 text-sm text-destructive">
                {friendlyError(slots.error, t("Vaqtlarni yuklab bo'lmadi"))}
              </p>
            ) : (slots.data?.slots.length ?? 0) === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">{t("Bu kunga bo'sh vaqt yo'q — boshqa kunni tanlang.")}</p>
            ) : (
              <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
                {slots.data?.slots.map((option) => {
                  const label = new Date(option.starts_at).toLocaleTimeString(intlLocale(), {
                    hour: "2-digit",
                    minute: "2-digit",
                  });
                  const showEmployee = employeeId === "any" && option.employee_name;
                  const selected = slot?.starts_at === option.starts_at && slot?.employee_id === option.employee_id;
                  return (
                    <button
                      key={`${option.starts_at}-${option.employee_id}`}
                      type="button"
                      onClick={() => setSlot({ starts_at: option.starts_at, employee_id: option.employee_id })}
                      className={
                        selected
                          ? "rounded-xl bg-primary px-2 py-2 text-center text-sm font-medium text-primary-foreground"
                          : "rounded-xl bg-muted px-2 py-2 text-center text-sm hover:bg-muted/70"
                      }
                    >
                      {label}
                      {showEmployee ? (
                        <span className="block truncate text-[10px] font-normal opacity-70">{option.employee_name}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <form
            className="clay-panel relative grid gap-3 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!slot) {
                toast.error(t("Avval vaqt tanlang"));
                return;
              }
              bookMutation.mutate();
            }}      >
            {ny ? <SnowflakeIcon className="ny-mark" /> : null}
            <div>
              <Label htmlFor="pb-name">{t("Ismingiz")}</Label>
              <Input
                id="pb-name"
                required
                minLength={2}
                value={form.full_name}
                onChange={(event) => setForm({ ...form, full_name: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pb-phone">{t("Telefon")}</Label>
              <Input
                id="pb-phone"
                type="tel"
                required
                placeholder="+998 90 123 45 67"
                value={form.phone}
                onChange={(event) => setForm({ ...form, phone: event.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pb-note">{t("Izoh")}</Label>
              <Textarea
                id="pb-note"
                rows={2}
                value={form.note}
                onChange={(event) => setForm({ ...form, note: event.target.value })}
              />
            </div>
            <Button
              type="submit"
              size="lg"
              className={ny ? "ny-cta" : ""}
              disabled={bookMutation.isPending || !slot || !activeService}
            >
              {bookMutation.isPending ? t("Yuborilmoqda…") : t("Yozilish")}
            </Button>
            <p className="text-center text-[11px] leading-5 text-muted-foreground">
              {t("Yozilish orqali ko‘rsatilgan ma’lumotlaringizni ushbu biznesga qabulga yozilish uchun berishga rozilik berasiz.")}{" "}
              <a href={LEGAL_PATHS.privacy} className="underline underline-offset-2 hover:text-foreground">
                {t(LEGAL_LABELS.privacy)}
              </a>
              ,{" "}
              <a href={LEGAL_PATHS.cookies} className="underline underline-offset-2 hover:text-foreground">
                {t(LEGAL_LABELS.cookies)}
              </a>
            </p>
            <p className="text-center text-xs text-muted-foreground">
              {activeService
                ? `${activeService.name} · ${activeService.duration_minutes} ${t("min")} · ${formatMoney(Number(activeService.price))}`
                : ""}
            </p>
            {activeDeposit > 0 ? (
              <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-center text-sm text-amber-700">
                {t("Bron uchun depozit: {sum}", { sum: formatMoney(activeDeposit) })}
              </p>
            ) : null}
          </form>
        </>
      ) : (
        <StatusPanel slug={slug} initialPhone={statusPhone} />
      )}

      <footer className="pb-6 text-center text-xs text-muted-foreground">
        {t("KetaOne orqali onlayn qabul")}
      </footer>
      </div>
    </div>
  );
}

/**
 * Mavjud bo'lmagan yoki yopilgan havola. Server tomonida ham, brauzerda ham
 * bitta javob: mijoz «Yuklanmoqda…»da qolmaydi — xabar uning tilida va chiqish
 * yo'li bor.
 */
function BookingUnavailableNotice() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col items-center gap-4 p-4 sm:justify-center sm:py-8">
      <div className="flex w-full justify-end">
        <LanguageSwitcher variant="ghost" showLabel />
      </div>
      <div className="clay-panel w-full p-8 text-center">
        <h1 className="text-lg font-semibold">{t("Sahifa topilmadi")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Bu havola yoki onlayn qabul yopiq bo'lishi mumkin.")}
        </p>
        <Button asChild className="mt-6 w-full" size="lg">
          <Link to="/">{t("Bosh sahifaga")}</Link>
        </Button>
      </div>
    </div>
  );
}

/**
 * Avans to'lov qadami. Mijoz pulni o'zi o'tkazadi — bu yerda unga biznes
 * sozlagan havola/karta ko'rsatiladi va shu bronga tegishli skrinshotni
 * yuborish maydoni ochiladi. Rasm egasining Telegram'iga foto bo'lib boradi.
 */
function DepositStep({ slug, info }: { slug: string; info: DepositPaymentInfo }) {
  const sendReceipt = useServerFn(uploadDepositReceipt);
  const [file, setFile] = useState<{ name: string; type: string; base64: string } | null>(null);
  const [hint, setHint] = useState("");
  const [sent, setSent] = useState(false);

  const upload = useMutation({
    mutationFn: () => {
      if (!file) throw new Error(t("Avval rasmni tanlang."));
      return sendReceipt({
        data: {
          slug,
          appointmentId: info.appointment_id,
          token: info.token,
          contentType: file.type,
          image: file.base64,
        },
      });
    },
    onSuccess: () => {
      setSent(true);
      toast.success(t("Skrinshot yuborildi"));
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Amalga oshmadi"))),
  });

  async function pick(input: HTMLInputElement) {
    const chosen = input.files?.[0];
    setSent(false);
    if (!chosen) {
      setFile(null);
      return;
    }
    // Chegara serverda ham tekshiriladi — bu yerda mijozga javob tezroq keladi.
    if (chosen.size > MAX_RECEIPT_BYTES) {
      setFile(null);
      setHint(t("Rasm hajmi 2 MB dan oshmasin."));
      return;
    }
    const dataUrl = await readAsDataUrl(chosen);
    const comma = dataUrl.indexOf(",");
    if (!dataUrl.startsWith("data:image") || comma < 0) {
      setFile(null);
      setHint(t("Rasm o'qilmadi — boshqa faylni tanlab ko'ring."));
      return;
    }
    setHint("");
    setFile({ name: chosen.name, type: chosen.type, base64: dataUrl.slice(comma + 1) });
  }

  async function copyCard() {
    try {
      await navigator.clipboard.writeText(info.card);
      toast.success(t("Karta raqami nusxalandi"));
    } catch {
      // Clipboard yo'q brauzerda raqam ekranda turibdi — uni qo'lda terish mumkin.
    }
  }

  return (
    <div className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-left">
      <p className="text-sm font-medium">{t("1-qadam: Avansni to'lang")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{t("Avans: {sum}", { sum: formatMoney(info.amount) })}</p>
      {info.link ? (
        <Button asChild className="mt-3 w-full" size="sm">
          <a href={info.link} target="_blank" rel="noreferrer noopener">
            <ExternalLink className="mr-2 size-4" />
            {t("To'lovni ochish")}
          </a>
        </Button>
      ) : null}
      {info.card ? (
        <div className="mt-3 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg bg-muted px-3 py-2 text-sm">{info.card}</code>
          <Button type="button" variant="outline" size="sm" onClick={copyCard}>
            {t("Nusxalash")}
          </Button>
        </div>
      ) : null}

      <p className="mt-4 text-sm font-medium">{t("2-qadam: To'langan skrinshotni yuboring")}</p>
      <label className="mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed px-3 py-3 text-sm">
        <Upload className="size-4" />
        <span className="min-w-0 truncate">{file ? file.name : t("Rasm tanlash (PNG, JPG, WEBP)")}</span>
        <input type="file" accept={RECEIPT_TYPES} className="sr-only" onChange={(event) => void pick(event.target)} />
      </label>
      {hint ? <p className="mt-2 text-xs text-destructive">{hint}</p> : null}
      <Button
        className="mt-3 w-full"
        size="sm"
        disabled={!file || upload.isPending}
        onClick={() => void upload.mutate()}
      >
        {upload.isPending ? t("Yuborilmoqda…") : t("Skrinshotni yuborish")}
      </Button>
      {sent ? (
        <p className="mt-2 text-xs text-emerald-600">
          {t("Rahmat! Skrinshot yuborildi — administrator tasdiqlagach bron tasdiqlanadi.")}
        </p>
      ) : null}
    </div>
  );
}

const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;
const RECEIPT_TYPES = "image/png,image/jpeg,image/webp";

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

/** Status badge tone — tasdiqlangan yashil, kutilayotgan sariq, bekor qilingan qizil. */
const STATUS_TONE: Record<AppointmentStatus, string> = {
  new: "bg-amber-500/10 text-amber-700",
  confirmed: "bg-emerald-500/10 text-emerald-600",
  arrived: "bg-emerald-500/10 text-emerald-600",
  completed: "bg-primary/10 text-primary",
  cancelled: "bg-destructive/10 text-destructive",
  no_show: "bg-destructive/10 text-destructive",
};

function statusTone(status: string): string {
  return STATUS_TONE[status as AppointmentStatus] ?? "bg-muted text-muted-foreground";
}

/** Mijozga holatning o'zi yetmaydi — keyingi qadam shu yerda aytiladi. */
function statusHint(booking: Extract<PublicBookingStatus, { found: true }>): string {
  switch (booking.status) {
    case "new":
      return t("Administrator bronni hali tasdiqlamagan — tez orada siz bilan bog'lanadi.");
    case "confirmed":
      return t("Broningiz tasdiqlangan. Sizni kutamiz!");
    case "arrived":
      return t("Qabulga kelganingiz qayd etilgan.");
    case "completed":
      return t("Xizmat ko'rsatildi. Bizni tanlaganingiz uchun rahmat!");
    case "cancelled":
      return t("Bron bekor qilingan — boshqa vaqtni tanlab qayta yozilishingiz mumkin.");
    case "no_show":
      return t("Bronga kelmadingiz deb qayd etilgan.");
    default:
      return t("Holat bo'yicha administratorga bog'laning.");
  }
}

function StatusPanel({ slug, initialPhone }: { slug: string; initialPhone: string }) {
  const lookup = useServerFn(getPublicBookingStatus);
  const [phoneValue, setPhoneValue] = useState(initialPhone);
  const [result, setResult] = useState<PublicBookingStatus | null>(null);

  const check = useMutation({
    mutationFn: () => lookup({ data: { slug, phone: phoneValue.trim() } }),
    onSuccess: (data) => setResult(data),
    onError: (error: unknown) => {
      setResult(null);
      toast.error(friendlyError(error, t("Holatni tekshirib bo'lmadi")));
    },
  });

  const booking = result?.found ? result : null;

  return (
    <div className="grid gap-4">
      <form
        className="clay-panel grid gap-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (phoneValue.replace(/\D/g, "").length < 9) {
            toast.error(t("Telefon raqamini to'liq kiriting"));
            return;
          }
          check.mutate();
        }}
      >
        <div>
          <Label htmlFor="pb-status-phone">{t("Telefon")}</Label>
          <Input
            id="pb-status-phone"
            type="tel"
            required
            placeholder="+998 90 123 45 67"
            value={phoneValue}
            onChange={(event) => setPhoneValue(event.target.value)}
          />
        </div>
        <Button type="submit" size="lg" disabled={check.isPending}>
          {check.isPending ? t("Tekshirilmoqda…") : t("Holatimni ko'rish")}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {t("Bron qilgan telefon raqamingizni kiriting — akkaunt kerak emas.")}
        </p>
      </form>

      {booking ? (
        <div className="clay-panel p-4">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-medium">{booking.service_name}</p>
            <span
              className={`shrink-0 rounded-xl px-3 py-1 text-xs font-medium ${statusTone(booking.status)}`}
            >
              {t(APPOINTMENT_STATUS_LABELS[booking.status as AppointmentStatus] ?? booking.status)}
            </span>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarClock className="size-4" />
            {new Date(booking.starts_at).toLocaleString(intlLocale(), {
              weekday: "short",
              day: "numeric",
              month: "long",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
          {booking.employee_name ? (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
              <Scissors className="size-4" />
              {booking.employee_name}
            </p>
          ) : null}
          <p className="mt-3 text-sm">{statusHint(booking)}</p>
          {booking.is_upcoming && booking.deposit_amount > 0 ? (
            <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700">
              {t("Bron uchun depozit: {sum}", { sum: formatMoney(booking.deposit_amount) })}
            </p>
          ) : null}
        </div>
      ) : null}

      {result && !result.found ? (
        <div className="clay-panel p-4 text-center">
          <p className="text-sm font-medium">{t("Bu raqam bilan bron topilmadi.")}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {t("Raqamni bron qilganingizda kiritgan ko'rinishda yozib ko'ring.")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
