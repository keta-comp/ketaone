import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy, Dices } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { friendlyError } from "@/lib/friendly-error";
import { t } from "@/lib/i18n";
import { listEmployees } from "@/lib/employees.functions";
import { createTeacherAccount } from "@/lib/teacher-account.functions";

const NO_EMPLOYEE = "none";

/**
 * Tasodifiy parol — egasiga yozib qo'yadigan oddiy so'z emas.
 *
 * Har bir belgi `crypto.getRandomValues`'dan olinadi; o'xshashmagan belgilar
 * (0/O, 1/l/I) olib tashlangan — parolni telefon orqali aytish oson bo'lsin.
 */
function randomTeacherPassword(): string {
  const alphabet = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => alphabet[byte % alphabet.length]).join("");
}

/**
 * Ustoz uchun kirish hisobi.
 *
 * Ikki joydan ochiladi: Jamoa sahifasidan (ustozni xodimlar ro'yxatiga keyin
 * bog'lash mumkin) va Xodimlar sahifasidagi «Kirish hisobi» bo'limidan — u yerda
 * xodim allaqachon tanlangan, shuning uchun ism va email oldindan to'ldiriladi,
 * «xodimni bog'lash» tanlovi esa ko'rsatilmaydi.
 */
export function TeacherAccountDialog({
  open,
  onOpenChange,
  employee,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee?: { id: string; fullName: string; email?: string | null };
  onCreated?: () => void;
}) {
  const fetchEmployees = useServerFn(listEmployees);
  const createAccount = useServerFn(createTeacherAccount);
  const [fullName, setFullName] = useState(employee?.fullName ?? "");
  const [email, setEmail] = useState(employee?.email ?? "");
  const [password, setPassword] = useState("");
  const [employeeId, setEmployeeId] = useState(employee?.id ?? NO_EMPLOYEE);
  const [busy, setBusy] = useState(false);
  const [createdEmail, setCreatedEmail] = useState<string | null>(null);

  const employees = useQuery({
    queryKey: ["employees"],
    queryFn: () => fetchEmployees({ data: {} }),
    enabled: open && !employee,
  });
  const unlinked = (employees.data ?? []).filter((staff) => !staff.user_id);
  const signInUrl = `${window.location.origin}/ustoz`;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await createAccount({
        data: {
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          employeeId: employeeId === NO_EMPLOYEE ? null : employeeId,
        },
      });
      setCreatedEmail(result.email);
      setFullName("");
      setEmail("");
      setPassword("");
      setEmployeeId(NO_EMPLOYEE);
      onCreated?.();
      toast.success(t("Ustoz hisobi ochildi"));
    } catch (error) {
      toast.error(friendlyError(error, t("Hisob ochilmadi")));
      setBusy(false);
      return;
    }
    setBusy(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(signInUrl);
      toast.success(t("Havola nusxalandi"));
    } catch {
      toast.error(t("Nusxalash bu brauzerda ishlamadi — manzilni qo‘lda oling."));
    }
  };

  /** Natija ekranidan formaga qaytish — qulflangan rejimda xodim ma'lumoti yoyilmaydi. */
  const backToForm = () => {
    setCreatedEmail(null);
    setPassword("");
    if (employee) {
      onOpenChange(false);
      setFullName(employee.fullName);
      setEmail(employee.email ?? "");
      setEmployeeId(employee.id);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setBusy(false);
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("Ustoz hisobi ochish")}</DialogTitle>
          <DialogDescription>
            {t("Ustoz o'z emaili va paroli bilan faqat ustozlar uchun bo'lgan havola orqali kiradi va faqat o'z guruhlarini ko'radi.")}
          </DialogDescription>
        </DialogHeader>

        {createdEmail ? (
          <div className="space-y-3">
            <p className="text-sm text-foreground">
              {t("{v0} — hisob tayyor.", { v0: createdEmail })}
            </p>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1 text-xs">
                {signInUrl}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
                <Copy className="size-4" /> {t("Nusxalash")}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("Havolani, emailni va parolni ustozga yuboring — u kirgach parolni o'zi almashtira oladi.")}
            </p>
            <Button type="button" variant="outline" className="w-full" onClick={backToForm}>
              {employee ? t("Yopish") : t("Yana bir ustoz")}
            </Button>
          </div>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="teacher-full-name">{t("Ustoz ism-sharifi")}</Label>
              <Input
                id="teacher-full-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder={t("Malika Yo‘ldosheva")}
                minLength={2}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="teacher-email">{t("Email (kirish uchun)")}</Label>
              <Input
                id="teacher-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t("siz@kompaniya.uz")}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="teacher-password">{t("Boshlang‘ich parol")}</Label>
              <div className="flex gap-2">
                <Input
                  id="teacher-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={8}
                  required
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPassword(randomTeacherPassword())}
                  aria-label={t("Tasodifiy parol")}
                >
                  <Dices className="size-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("Kamida 8 belgi")}</p>
            </div>
            {!employee ? (
              <div className="space-y-2">
                <Label htmlFor="teacher-employee">{t("Xodimni bog‘lash")}</Label>
                <Select value={employeeId} onValueChange={setEmployeeId}>
                  <SelectTrigger id="teacher-employee" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_EMPLOYEE}>{t("Hozircha bog‘lamasun")}</SelectItem>
                    {unlinked.map((staff) => (
                      <SelectItem key={staff.id} value={staff.id}>
                        {staff.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t("Guruhlar shu xodimga biriktirilgan bo‘lsa, ustoz faqat o‘z guruhlarini ko‘radi.")}
                </p>
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t("Bekor qilish")}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? t("Yuklanmoqda…") : t("Hisob ochish")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
