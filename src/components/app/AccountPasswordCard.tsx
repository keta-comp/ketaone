/**
 * Ijtimoiy hisob uchun parol qadami.
 *
 * Telegram yoki Google orqali ochilgan hisobda parol bor, lekin u tasodifiy
 * mashina paroli — odam uni bilmaydi. Shu sababli parol so'raydigan yo'l
 * (Telegram bot ichidagi kirish) bunday hisob uchun yopiq. Kartochka faqat
 * shunday hisoblarda ko'rinadi: email+parol bilan ochilgan hisobda u yo'q,
 * parol allaqachon o'rnatilgan bo'lsa ham yo'q.
 */

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAccountPasswordStatus, setAccountPassword } from "@/lib/account-password.functions";
import { friendlyError } from "@/lib/friendly-error";
import { t } from "@/lib/i18n";

export function AccountPasswordCard() {
  const queryClient = useQueryClient();
  const fetchStatus = useServerFn(getAccountPasswordStatus);
  const savePassword = useServerFn(setAccountPassword);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const status = useQuery({ queryKey: ["account-password-status"], queryFn: () => fetchStatus() });

  const mutation = useMutation({
    mutationFn: () => savePassword({ data: { password, confirmPassword } }),
    onSuccess: (result) => {
      setPassword("");
      setConfirmPassword("");
      void queryClient.invalidateQueries({ queryKey: ["account-password-status"] });
      if (result.stale > 0) {
        toast.warning(
          t(
            "Parol o'rnatildi, lekin biror kirish ma’lumoti yangilanmadi — Telegram orqali qayta kirib bo'lmasa keta.comp.dev@gmail.com manziliga yozing.",
          ),
        );
        return;
      }
      toast.success(t("Parol o'rnatildi. Endi email va parol bilan Telegram botiga kira olasiz."));
    },
    onError: (error: unknown) =>
      toast.error(friendlyError(error, t("Parol o'rnatilmadi"))),
  });

  const state = status.data;
  if (!state?.linked || state.humanPassword) return null;

  return (
    <section className="clay-panel space-y-3 p-5">
      <h2 className="font-display text-lg font-semibold">{t("Hisob paroli")}</h2>
      <p className="text-sm text-muted-foreground">
        {t(
          "Hisobingiz Telegram yoki Google orqali ochilgan — unda siz biladigan parol yo‘q. Parolni bir marotaba o‘rnatsangiz, email va parol bilan ham kira olasiz.",
        )}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="account-password">{t("Yangi parol")}</Label>
          <Input
            id="account-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={8}
            maxLength={200}
          />
          <p className="text-xs text-muted-foreground">{t("Kamida 8 belgi")}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="account-password-confirm">{t("Parolni qayta kiriting")}</Label>
          <Input
            id="account-password-confirm"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            minLength={8}
            maxLength={200}
          />
        </div>
      </div>
      <Button
        size="sm"
        disabled={mutation.isPending || password.length < 8 || confirmPassword.length < 8}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? t("Saqlanmoqda…") : t("Parol o‘rnatish")}
      </Button>
      <p className="text-xs text-muted-foreground">
        {t(
          "Telegram botida «🔑 Email va parol bilan kirish» tugmasi aynan shu parolni so‘raydi.",
        )}
      </p>
    </section>
  );
}
