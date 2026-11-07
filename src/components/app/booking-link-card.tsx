/**
 * Onlayn bron havolasi — slugh olish, nusxalash va yoqib/o'chirish.
 * Sozlamalar sahifasi va klublarning «Bron va qabul sozlamalari» sahifasi shu
 * bitta kartochkani ko'rsatadi, shuning uchun havola qoidasi ikki joyda ayrilmaydi.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getMyBookingLink, saveDepositCollection, setBookingLeadMinutes, setMyBookingEnabled } from "@/lib/public-booking.functions";
import { t } from "@/lib/i18n";
import { friendlyError } from "@/lib/friendly-error";

export function BookingLinkCard() {
  const queryClient = useQueryClient();
  const fetchLink = useServerFn(getMyBookingLink);
  const setEnabled = useServerFn(setMyBookingEnabled);
  const setLead = useServerFn(setBookingLeadMinutes);
  const saveDeposit = useServerFn(saveDepositCollection);
  const [leadValue, setLeadValue] = useState<string | null>(null);

  const link = useQuery({ queryKey: ["booking-link"], queryFn: () => fetchLink() });

  const toggleMutation = useMutation({
    mutationFn: (enabled: boolean) => setEnabled({ data: { enabled } }),
    onSuccess: () => {
      toast.success(t("Saqlandi"));
      void queryClient.invalidateQueries({ queryKey: ["booking-link"] });
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Saqlash amalga oshmadi"))),
  });

  const leadMutation = useMutation({
    mutationFn: (minutes: number) => setLead({ data: { minutes } }),
    onSuccess: () => {
      toast.success(t("Saqlandi"));
      setLeadValue(null);
      void queryClient.invalidateQueries({ queryKey: ["booking-link"] });
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Saqlash amalga oshmadi"))),
  });

  const depositMutation = useMutation({
    mutationFn: (input: { enabled: boolean; card: string; link: string; amount: number }) =>
      saveDeposit({ data: input }),
    onSuccess: () => {
      toast.success(t("Saqlandi"));
      void queryClient.invalidateQueries({ queryKey: ["booking-link"] });
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Saqlash amalga oshmadi"))),
  });

  if (link.isPending || !link.data) return null;

  const url = `${window.location.origin}/b/${link.data.slug}`;  return (
    <section className="clay-panel space-y-3 p-5">
      <h2 className="font-display text-lg font-semibold">{t("Onlayn qabul havolasi")}</h2>
      <p className="text-sm text-muted-foreground">
        {t("Mijozlaringiz ro'yxatdan o'tmasdan ushbu havola orqali yozilishi mumkin.")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          readOnly
          value={url}
          className="min-w-64 flex-1 font-mono text-xs"
          onFocus={(event) => event.target.select()}
        />
        <Button
          variant="outline"
          onClick={() => {
            void navigator.clipboard.writeText(url);
            toast.success(t("Havola nusxalandi"));
          }}
        >
          {t("Nusxalash")}
        </Button>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <Switch
          checked={link.data.enabled}
          onCheckedChange={(checked) => toggleMutation.mutate(checked)}
          disabled={toggleMutation.isPending}
        />
        <span>{t("Onlayn qabul yoqilgan")}</span>
      </label>
      {link.data.enabled && link.data.activeStaff === 0 ? (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-sm text-amber-700">
          {t("Hozircha birorta faol usta yo'q: mijoz usta tanlay olmaydi va bron hech qaysi ustaga bog'lanmaydi. Xodimlar bo'limidan ustani qo'shing.")}
        </p>
      ) : null}
      {link.data.leadMinutes !== null ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("Eng yaqin bron (daqiqa)")}</span>
          <Input
            type="number"
            min={0}
            max={1440}
            value={leadValue ?? String(link.data.leadMinutes)}
            onChange={(event) => setLeadValue(event.target.value)}
            className="w-28"
          />
          <Button
            variant="outline"
            disabled={leadMutation.isPending || leadValue === null}
            onClick={() => leadMutation.mutate(Math.max(0, Math.min(1440, Number(leadValue) || 0)))}
          >
            {t("Saqlash")}
          </Button>
          <p className="w-full text-xs text-muted-foreground">
            {t("Mijoz bu vaqtdan yaqin bron qila olmaydi. 0 bo'lsa cheklangan vaqt yo'q.")}
          </p>
        </div>
      ) : null}
      {link.data.depositReady ? (
        <DepositBlock
          key={`${link.data.deposit.enabled}-${link.data.deposit.card}-${link.data.deposit.link}-${link.data.deposit.amount}`}
          initial={link.data.deposit}
          saving={depositMutation.isPending}
          onSave={(values) => depositMutation.mutate(values)}
        />
      ) : null}
    </section>
  );
}

/**
 * Avans yig'ish — mijoz bronni o'zi to'laydi va skrinshotni yuboradi.
 * Tugma O'CHIQQ holata hech qaysi mijozda avans qadami ko'rinmaydi, shuning
 * uchun uni yoqish hozirgi foydalanuvchilarga tegmaydi.
 */
function DepositBlock({
  initial,
  saving,
  onSave,
}: {
  initial: { enabled: boolean; card: string; link: string; amount: number };
  saving: boolean;
  onSave: (values: { enabled: boolean; card: string; link: string; amount: number }) => void;
}) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [card, setCard] = useState(initial.card);
  const [payLink, setPayLink] = useState(initial.link);
  const [amount, setAmount] = useState(String(initial.amount));

  return (
    <div className="space-y-3 rounded-2xl border border-dashed p-3">
      <label className="flex items-center gap-3 text-sm">
        <Switch checked={enabled} onCheckedChange={setEnabled} disabled={saving} />
        <span>{t("Mijoz avansni o'zi to'lab, skrinshotini yuborsin")}</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="deposit-card">{t("Karta raqami")}</Label>
          <Input
            id="deposit-card"
            value={card}
            onChange={(event) => setCard(event.target.value)}
            placeholder="8600 1234 5678 9012"
            maxLength={40}
          />
        </div>
        <div>
          <Label htmlFor="deposit-link">{t("To'lov havolasi")}</Label>
          <Input
            id="deposit-link"
            value={payLink}
            onChange={(event) => setPayLink(event.target.value)}
            placeholder="https://…"
            maxLength={300}
          />
        </div>
        <div>
          <Label htmlFor="deposit-amount">{t("Avans summasi (har bron uchun)")}</Label>
          <Input
            id="deposit-amount"
            type="number"
            min={0}
            step={1000}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            placeholder="50000"
            className="w-40"
          />
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        disabled={saving}
        onClick={() =>
          onSave({ enabled, card, link: payLink, amount: Math.max(0, Math.round(Number(amount) || 0)) })
        }
      >
        {t("Saqlash")}
      </Button>
      <p className="text-xs text-muted-foreground">
        {t(
          "Xizmatda «Depozit» qoidasi bo'lmasa mijoz shu summani so'raydi. 0 bo'lsa faqat xizmat qoidasi ishlaydi.",
        )}
      </p>
      <p className="text-xs text-muted-foreground">
        {t(
          "Skrinshot Telegram'ingizga rasm bo'lib keladi — pastidagi «Tasdiq» tugmasi broni rasmiylashtiradi.",
        )}
      </p>
    </div>
  );
}
