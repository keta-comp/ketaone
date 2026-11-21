/**
 * AI Operator — SMS eslatmalar (1-bosqich).
 *
 * Sahifa faqat boshqaruv: kampaniyani yaratish, tekshirish va tasdiqlash.
 * Xabarni yuboradigan narsa — cron (`/api/public/ai-operator/scan`), shuning
 * uchun bu yerda «hoziroq yuborish» tugmasi yo'q: ish vaqti, rozilik va kunlik
 * limit tekshiruvlari yuborish paytida ham o'tilishi kerak.
 *
 * Ovozli qo'ng'iroq 2-bosqich: qoraqalpoqcha TTS topilmadi va kirish raqami
 * sotilmagan, shuning uchun kanalda faqat SMS qoldirilgan.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  Banknote,
  CircleCheck,
  CircleSlash,
  MessageSquare,
  Pause,
  Play,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { EmptyState, ErrorState, LoadingState, PageHeader, StatCard } from "@/components/app/primitives";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  CAMPAIGN_KINDS,
  CALL_RESULTS,
  LEGAL_WINDOW,
  OPERATOR_LANGUAGES,
  type CampaignKind,
  type CallResult,
  type OperatorLanguage,
} from "@/lib/ai-operator";
import {
  checkOperatorBalance,
  getOperatorOverview,
  listOperatorMessages,
  markOperatorMessageResult,
  previewOperatorCampaign,
  saveOperatorCampaign,
  setOperatorCampaignStatus,
  setOperatorConsent,
  type CampaignView,
  type OperatorPreview,
} from "@/lib/ai-operator.functions";
import { friendlyError } from "@/lib/friendly-error";
import { intlLocale, t } from "@/lib/i18n";
import { useSectionVisibility } from "@/lib/section-visibility";

export const Route = createFileRoute("/_authenticated/dashboard/ai-operator")({
  head: () => ({
    meta: [
      { title: t("AI Operator — KetaOne") },
      {
        name: "description",
        content: t("Qarzdorlik, qabul vaqti va qayta aloqa haqida avtomatik SMS eslatmalar."),
      },
    ],
  }),
  component: AiOperatorPage,
});

const OPERATOR_ROUTE = "/dashboard/ai-operator";

/** Tarixda bir sahifada ko'rinadigan qatorlar — qolgani tugma bilan ochiladi. */
const HISTORY_VISIBLE = 30;

const KIND_LABELS: Record<CampaignKind, string> = {
  debt: "Qarzdorlik eslatmasi",
  appointment: "Qabul vaqti eslatmasi",
  recontact: "Qayta aloqa",
};

const LANGUAGE_LABELS: Record<OperatorLanguage, string> = {
  uz: "O'zbekcha",
  kaa: "Qoraqalpoqcha",
  ru: "Ruscha",
};

const RESULT_LABELS: Record<CallResult, string> = {
  unknown: "Natija noma'lum",
  confirmed: "Tasdiqladi",
  paid_promise: "To'lashga va'da qildi",
  reschedule: "Boshqa vaqtga surdi",
  human_requested: "Odam bilan gaplashishni so'radi",
  not_reachable: "Bog'lanib bo'lmadi",
  opt_out: "Eslatmalardan rad etdi",
  wrong_number: "Raqam noto'g'ri",
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Tasdiqlanmagan",
  approved: "Ishlaydi",
  paused: "To'xtatilgan",
  finished: "Tugallangan",
};

function money(value: number): string {
  return `${Math.round(value).toLocaleString(intlLocale())} so'm`;
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleString(intlLocale(), {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* --------------------------------- forma ---------------------------------- */

interface FormState {
  id?: string;
  name: string;
  kind: CampaignKind;
  language: OperatorLanguage;
  window_start: string;
  window_end: string;
  lead_minutes: string;
  days_inactive: string;
  max_calls_per_day: string;
}

const BLANK_FORM: FormState = {
  name: "",
  kind: "debt",
  // Qoraqalpoqcha standarti: auditoriya shu tilda, provider TTS'ida esa o'zbek yo'q.
  language: "kaa",
  window_start: LEGAL_WINDOW.start,
  window_end: LEGAL_WINDOW.end,
  lead_minutes: "120",
  days_inactive: "60",
  max_calls_per_day: "3",
};

function formOf(campaign: CampaignView): FormState {
  return {
    id: campaign.id,
    name: campaign.name,
    kind: campaign.kind,
    language: campaign.language,
    window_start: campaign.window_start,
    window_end: campaign.window_end,
    lead_minutes: String(campaign.lead_minutes),
    days_inactive: String(campaign.days_inactive),
    max_calls_per_day: String(campaign.max_calls_per_day),
  };
}

function CampaignForm({ initial, onDone }: { initial: CampaignView | null; onDone: () => void }) {
  const queryClient = useQueryClient();
  const save = useServerFn(saveOperatorCampaign);
  const [form, setForm] = useState<FormState>(() => (initial ? formOf(initial) : BLANK_FORM));

  const mutation = useMutation({
    mutationFn: (input: Record<string, unknown>) => save({ data: input as never }),
    onSuccess: () => {
      toast.success(t("Kampaniya saqlandi"));
      setForm(BLANK_FORM);
      void queryClient.invalidateQueries({ queryKey: ["ai-operator-overview"] });
      onDone();
    },
    onError: (error: unknown) => toast.error(friendlyError(error, t("Saqlash amalga oshmadi"))),
  });

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function submit() {
    if (form.name.trim().length < 2) {
      toast.error(t("Kampaniyaga nom kiriting"));
      return;
    }
    void mutation.mutate({
      id: form.id,
      name: form.name.trim(),
      kind: form.kind,
      language: form.language,
      channel: "sms",
      window_start: form.window_start,
      window_end: form.window_end,
      lead_minutes: Number(form.lead_minutes) || 120,
      days_inactive: Number(form.days_inactive) || 60,
      max_calls_per_day: Number(form.max_calls_per_day) || 3,
    });
  }

  return (
    <section className="clay-panel space-y-4 p-5">
      <h2 className="font-display text-lg font-semibold">
        {form.id ? t("Kampaniyani tahrirlash") : t("Yangi kampaniya")}
      </h2>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="op-name">{t("Nom")}</Label>
          <Input
            id="op-name"
            value={form.name}
            placeholder={t("Masalan: Noyabr qarzdorligi")}
            onChange={(event) => set("name", event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="op-kind">{t("Mavzusi")}</Label>
          <Select value={form.kind} onValueChange={(value) => set("kind", value as CampaignKind)}>
            <SelectTrigger id="op-kind" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CAMPAIGN_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {t(KIND_LABELS[kind])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="op-language">{t("Til")}</Label>
          <Select value={form.language} onValueChange={(value) => set("language", value as OperatorLanguage)}>
            <SelectTrigger id="op-language" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPERATOR_LANGUAGES.map((language) => (
                <SelectItem key={language} value={language}>
                  {t(LANGUAGE_LABELS[language])}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>{t("Kanal")}</Label>
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="gap-1">
              <MessageSquare className="size-3" aria-hidden />
              SMS
            </Badge>
            <span className="text-xs text-muted-foreground">{t("Ovozli qo'ng'iroq 2-bosqichda")}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="op-window-start">{t("Boshlanish")}</Label>
          <Input
            id="op-window-start"
            type="time"
            value={form.window_start}
            onChange={(event) => set("window_start", event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="op-window-end">{t("Tugash")}</Label>
          <Input
            id="op-window-end"
            type="time"
            value={form.window_end}
            onChange={(event) => set("window_end", event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="op-lead">{t("Qabuldan necha daqiqa oldin")}</Label>
          <Input
            id="op-lead"
            type="number"
            min={15}
            max={2880}
            value={form.lead_minutes}
            onChange={(event) => set("lead_minutes", event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="op-inactive">{t("Necha kundan keyin qayta aloqa")}</Label>
          <Input
            id="op-inactive"
            type="number"
            min={7}
            max={365}
            value={form.days_inactive}
            onChange={(event) => set("days_inactive", event.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="op-per-day">{t("Bir mijozga kuniga eng ko'p")}</Label>
          <Input
            id="op-per-day"
            type="number"
            min={1}
            max={10}
            value={form.max_calls_per_day}
            onChange={(event) => set("max_calls_per_day", event.target.value)}
          />
        </div>
        <p className="self-end text-xs text-muted-foreground">
          {t("Eslatmalar faqat {window} oralig'ida ketadi.", {
            window: `${LEGAL_WINDOW.start}–${LEGAL_WINDOW.end}`,
          })}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button onClick={submit} disabled={mutation.isPending}>
          {mutation.isPending ? t("Saqlanmoqda…") : t("Saqlash")}
        </Button>
        {form.id ? (
          <Button
            variant="outline"
            onClick={() => {
              setForm(BLANK_FORM);
              onDone();
            }}
          >
            {t("Bekor qilish")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------- preview ---------------------------------- */

interface ConsentTarget {
  customerId: string;
  confirmed: boolean;
}

function PreviewPanel({
  preview,
  consentTarget,
  setConsentTarget,
  onConsent,
}: {
  preview: OperatorPreview;
  consentTarget: ConsentTarget | null;
  setConsentTarget: (value: ConsentTarget | null) => void;
  onConsent: (customerId: string) => void;
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-border/60 bg-background/60 p-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium">{t("{count} kishi", { count: preview.audience })}</span>
        <span className="text-muted-foreground">{t("{count} qism SMS", { count: preview.parts })}</span>
        <span className="text-muted-foreground">{money(preview.costUzs)}</span>
      </div>

      {preview.audience === 0 || !preview.window.ok ? (
        <p className="text-sm text-warning">{preview.window.reason}</p>
      ) : null}

      {preview.samples.length ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("Namuna xabarlar")}
          </p>
          {preview.samples.map((row) => (
            <div key={`${row.customerId}-${row.phone}`} className="clay-inset rounded-xl p-3">
              <p className="text-xs text-muted-foreground">
                {row.name || "—"} · {row.phone}
              </p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{row.text}</p>
            </div>
          ))}
        </div>
      ) : null}

      {preview.blocked.length ? (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("Kirmaganlar")}
          </p>
          {preview.blocked.map((row) => {
            const active = consentTarget?.customerId === row.customerId;
            return (
              <div key={row.customerId} className="clay-inset flex flex-wrap items-center gap-2 rounded-xl p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{row.name || row.phone || "—"}</p>
                  <p className="text-xs text-muted-foreground">{row.reason}</p>
                </div>
                {active ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Label htmlFor={`consent-${row.customerId}`} className="text-xs">
                      {t("Mijoz roziligini olganman")}
                    </Label>
                    <Switch
                      id={`consent-${row.customerId}`}
                      checked={consentTarget?.confirmed ?? false}
                      onCheckedChange={(checked) => setConsentTarget({ customerId: row.customerId, confirmed: checked })}
                    />
                    <Button size="sm" disabled={!consentTarget?.confirmed} onClick={() => onConsent(row.customerId)}>
                      {t("Rozilik berish")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setConsentTarget({ customerId: row.customerId, confirmed: false })}
                  >
                    <CircleCheck className="size-4" aria-hidden />
                    {t("Rozilik berish")}
                  </Button>
                )}
              </div>
            );
          })}
          <p className="text-xs text-muted-foreground">{t("Rozilik olmasdan hech qanday eslatma ketmaydi.")}</p>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------- kampaniyalar ------------------------------ */

function CampaignList({
  campaigns,
  onEdit,
}: {
  campaigns: CampaignView[];
  onEdit: (campaign: CampaignView) => void;
}) {
  const queryClient = useQueryClient();
  const setStatus = useServerFn(setOperatorCampaignStatus);
  const requestPreview = useServerFn(previewOperatorCampaign);
  const giveConsent = useServerFn(setOperatorConsent);
  const [busy, setBusy] = useState<string | null>(null);
  const [previewOf, setPreviewOf] = useState<{ campaignId: string; view: OperatorPreview } | null>(null);
  const [consentTarget, setConsentTarget] = useState<ConsentTarget | null>(null);

  async function run(id: string, action: () => Promise<void>) {
    setBusy(id);
    try {
      await action();
    } catch (error) {
      toast.error(friendlyError(error, t("Amal bajarilmadi")));
    } finally {
      setBusy(null);
      void queryClient.invalidateQueries({ queryKey: ["ai-operator-overview"] });
    }
  }

  if (!campaigns.length) {
    return (
      <EmptyState
        title={t("Hali kampaniya yo'q")}
        description={t("Formani to'ldiring — eslatmalar faqat tasdiqlangandan keyin ketadi.")}
      />
    );
  }

  return (
    <section className="clay-panel p-5">
      <h2 className="mb-3 font-display text-lg font-semibold">{t("Kampaniyalar")}</h2>
      <div className="grid gap-3">
        {campaigns.map((campaign) => (
          <article key={campaign.id} className="clay-inset space-y-3 rounded-2xl p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{campaign.name}</p>
                <p className="text-xs text-muted-foreground">
                  {t(KIND_LABELS[campaign.kind])} · {t(LANGUAGE_LABELS[campaign.language])} ·{" "}
                  {campaign.window_start}–{campaign.window_end}
                </p>
              </div>
              <Badge variant={campaign.status === "approved" ? "default" : "secondary"}>
                {t(STATUS_LABELS[campaign.status] ?? campaign.status)}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={campaign.status === "approved" ? "outline" : "default"}
                disabled={busy === campaign.id || campaign.status === "finished"}
                onClick={() =>
                  void run(campaign.id, async () => {
                    await setStatus({
                      data: {
                        id: campaign.id,
                        status: campaign.status === "approved" ? "paused" : "approved",
                      },
                    });
                    toast.success(campaign.status === "approved" ? t("To'xtatildi") : t("Tasdiqlandi"));
                  })
                }
              >
                {campaign.status === "approved" ? (
                  <Pause className="size-4" aria-hidden />
                ) : (
                  <Play className="size-4" aria-hidden />
                )}
                {campaign.status === "approved" ? t("To'xtatish") : t("Tasdiqlash")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy === campaign.id}
                onClick={() =>
                  void run(campaign.id, async () => {
                    const view = await requestPreview({ data: { id: campaign.id } });
                    setPreviewOf({ campaignId: campaign.id, view });
                    setConsentTarget(null);
                  })
                }
              >
                <MessageSquare className="size-4" aria-hidden />
                {t("Kimlarga ketadi")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => onEdit(campaign)}>
                {t("Tahrirlash")}
              </Button>
              {campaign.status !== "finished" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === campaign.id}
                  onClick={() =>
                    void run(campaign.id, async () => {
                      await setStatus({ data: { id: campaign.id, status: "finished" } });
                      toast.success(t("Kampaniya yakunlandi"));
                    })
                  }
                >
                  <CircleSlash className="size-4" aria-hidden />
                  {t("Tugallash")}
                </Button>
              ) : null}
            </div>

            {previewOf?.campaignId === campaign.id ? (
              <PreviewPanel
                preview={previewOf.view}
                consentTarget={consentTarget}
                setConsentTarget={setConsentTarget}
                onConsent={(customerId) =>
                  void run(campaign.id, async () => {
                    await giveConsent({ data: { customerId, granted: true, confirmedByOwner: true } });
                    setConsentTarget(null);
                    toast.success(t("Rozilik yozildi"));
                  })
                }
              />
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

/* ---------------------------------- tarix ---------------------------------- */

function HistoryPanel() {
  const queryClient = useQueryClient();
  const fetchMessages = useServerFn(listOperatorMessages);
  const markResult = useServerFn(markOperatorMessageResult);
  const [showAll, setShowAll] = useState(false);

  const messages = useQuery({
    queryKey: ["ai-operator-messages"],
    queryFn: () => fetchMessages(),
  });

  async function mark(id: string, result: CallResult) {
    try {
      const out = await markResult({ data: { id, result } });
      toast.success(out.consentRevoked ? t("Rad etish yozildi — endi eslatma ketmaydi") : t("Natija yozildi"));
    } catch (error) {
      toast.error(friendlyError(error, t("Yozib bo'lmadi")));
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["ai-operator-messages"] });
    }
  }

  const rows = messages.data ?? [];
  const visible = showAll ? rows : rows.slice(0, HISTORY_VISIBLE);

  return (
    <section className="clay-panel space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{t("Yuborilgan xabarlar")}</h2>
        <Button size="sm" variant="outline" onClick={() => void messages.refetch()} disabled={messages.isFetching}>
          <RefreshCw className={messages.isFetching ? "size-4 animate-spin" : "size-4"} aria-hidden />
          {t("Yangilash")}
        </Button>
      </div>

      {messages.isPending ? (
        <LoadingState />
      ) : messages.isError ? (
        <ErrorState error={messages.error} onRetry={() => void messages.refetch()} />
      ) : !rows.length ? (
        <p className="text-sm text-muted-foreground">
          {t("Hali xabar ketmagan. Tasdiqlangan kampaniyani tizim har 15 daqiqada tekshiradi.")}
        </p>
      ) : (
        <>
          <div className="grid gap-2">
            {visible.map((row) => (
              <article key={row.id} className="clay-inset space-y-2 rounded-xl p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium">
                    {row.customer_name || row.phone || "—"}
                    <span className="ml-2 text-xs text-muted-foreground">{row.campaign_name}</span>
                  </p>
                  <span className="text-xs text-muted-foreground">
                    {timeLabel(row.created_at)} · {row.parts} {t("qism")} · {money(row.costUzs)}
                  </span>
                </div>
                {row.message ? <p className="text-xs whitespace-pre-wrap text-muted-foreground">{row.message}</p> : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={row.status === "completed" ? "default" : "secondary"}>
                    {row.provider_status || row.status}
                  </Badge>
                  {row.reason ? <span className="text-xs text-destructive">{row.reason}</span> : null}
                  <Select value={row.result} onValueChange={(value) => void mark(row.id, value as CallResult)}>
                    <SelectTrigger className="h-8 w-64" aria-label={t("Natija")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CALL_RESULTS.map((result) => (
                        <SelectItem key={result} value={result}>
                          {t(RESULT_LABELS[result])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </article>
            ))}
          </div>
          {rows.length > HISTORY_VISIBLE ? (
            <Button size="sm" variant="outline" onClick={() => setShowAll((prev) => !prev)}>
              {showAll
                ? t("Faqat {count} tasini ko'rsatish", { count: HISTORY_VISIBLE })
                : t("Barcha {count} tasini ko'rsatish", { count: rows.length })}
            </Button>
          ) : null}
        </>
      )}
    </section>
  );
}

/* --------------------------------- balansi --------------------------------- */

function BalanceCard() {
  const fetchBalance = useServerFn(checkOperatorBalance);
  const [state, setState] = useState<Awaited<ReturnType<typeof fetchBalance>> | null>(null);

  return (
    <section className="clay-panel space-y-3 p-5">
      <h2 className="font-display text-lg font-semibold">{t("Shlyuz balansi")}</h2>
      <p className="text-sm text-muted-foreground">{t("Balans faqat shu tugma bosilganda so'raladi.")}</p>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          void fetchBalance()
            .then(setState)
            .catch((error: unknown) => toast.error(friendlyError(error, t("Balansni o'qib bo'lmadi"))))
        }
      >
        <Banknote className="size-4" aria-hidden />
        {t("Balansni tekshirish")}
      </Button>
      {state ? (
        state.ok ? (
          <p className="text-sm">
            {t("Balans: {sum}", { sum: money(state.balanceUzs) })} ·{" "}
            {t("Har qism: {sum}", { sum: `${state.pricePerPartUzs} so'm` })}
          </p>
        ) : (
          <p className="text-sm text-destructive">{state.error}</p>
        )
      ) : null}
    </section>
  );
}

/* --------------------------------- sahifa ---------------------------------- */

function AiOperatorPage() {
  const { loading, allows, homeRoute } = useSectionVisibility();
  const fetchOverview = useServerFn(getOperatorOverview);
  const [editing, setEditing] = useState<CampaignView | null>(null);

  const overview = useQuery({ queryKey: ["ai-operator-overview"], queryFn: () => fetchOverview() });

  // Klub presetlarida bu bo'lim yo'q — sahifa o'z uyiga qaytadi.
  if (!loading && !allows(OPERATOR_ROUTE)) return <Navigate to={homeRoute} replace />;
  if (overview.isPending) return <LoadingState />;
  if (overview.isError) return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;

  const data = overview.data;

  return (
    <>
      <PageHeader
        title={t("AI Operator")}
        description={t(
          "Eslatma SMS o'zi ketadi: ish vaqtida, faqat rozilik berilgan mijozlarga va bir mijozga kuniga cheklangan sonida.",
        )}
        actions={
          <Button variant="outline" size="sm" onClick={() => void overview.refetch()} disabled={overview.isFetching}>
            <RefreshCw className={overview.isFetching ? "size-4 animate-spin" : "size-4"} aria-hidden />
            {t("Yangilash")}
          </Button>
        }
      />

      {data && !data.provider.ready ? (
        <Alert variant="destructive" className="mb-4">
          <CircleSlash className="size-4" aria-hidden />
          <AlertDescription>{data.provider.reason}</AlertDescription>
        </Alert>
      ) : null}

      {data ? (
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label={t("Bugun yuborildi")}
            value={data.today.sent}
            hint={t("{sum} sarflandi", { sum: money(data.today.costUzs) })}
          />
          <StatCard label={t("Yetkazildi")} value={data.today.delivered} tone="success" />
          <StatCard
            label={t("Xatolik")}
            value={data.today.failed}
            tone={data.today.failed ? "danger" : "default"}
          />
          <StatCard
            label={t("Navbatda")}
            value={data.today.queued}
            hint={t("Har qism {sum} so'm", { sum: data.pricePerPartUzs })}
          />
        </div>
      ) : null}

      <div className="mb-4">
        <CampaignForm key={editing?.id ?? "new"} initial={editing} onDone={() => setEditing(null)} />
      </div>

      <div className="mb-4">{data ? <CampaignList campaigns={data.campaigns} onEdit={setEditing} /> : null}</div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <HistoryPanel />
        <BalanceCard />
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        {t("Mijoz ma'lumotini o'chirsangiz, unga eslatma ketmaydi.")}
      </p>
    </>
  );
}
