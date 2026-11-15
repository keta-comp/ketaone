import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { BrandMark } from "@/components/app/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { changeOwnPassword, getAuthSession, signOut } from "@/lib/auth.functions";
import { recordFailedLogin, recordLogin } from "@/lib/session.functions";
import { teacherSignIn } from "@/lib/teacher-account.functions";
import { friendlyError } from "@/lib/friendly-error";
import { t } from "@/lib/i18n";
import { seoTags } from "@/lib/seo";

const TITLE = "Ustozlar uchun kirish — KetaOne";
const DESCRIPTION =
  "Ustozlar uchun alohida kirish: egasi bergan havola bo'ylab kiring va o'z guruhlaringiz bilan davomatni belgilang.";

export const Route = createFileRoute("/ustoz")({
  ssr: false,
  head: () =>
    seoTags({
      title: TITLE,
      description: DESCRIPTION,
      path: "/ustoz",
      robots: "noindex,follow",
    }),
  component: TeacherSignInPage,
});

/** Ustoz kirganidan keyin boradigan joy — o'z guruhlar ro'yxati. */
const TEACHER_HOME = "/dashboard/groups";

function TeacherSignInPage() {
  const navigate = useNavigate();
  const [signedIn, setSignedIn] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    void getAuthSession()
      .then((session) => setSignedIn(Boolean(session)))
      .catch(() => setSignedIn(false))
      .finally(() => setChecking(false));
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-12">
      <div className="mb-6 flex justify-end">
        <LanguageSwitcher showLabel />
      </div>
      <Link to="/" className="mb-8">
        <BrandMark />
      </Link>

      <div className="clay-panel w-full max-w-md p-6 sm:p-8">
        <h1 className="font-display text-2xl font-semibold text-foreground">
          {t("Ustozlarning kirish sahifasi")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Egangiz bergan havola bo‘ylab kiring — o‘z guruhingiz va davomat shu yerda ochiladi.")}
        </p>

        {signedIn ? <TeacherSignedIn navigate={navigate} /> : <TeacherLoginForm ready={!checking} navigate={navigate} />}
      </div>

      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> {t("Bosh sahifaga")}
      </Link>
    </div>
  );
}

function TeacherLoginForm({ ready, navigate }: { ready: boolean; navigate: ReturnType<typeof useNavigate> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await teacherSignIn({ data: { email, password } });
      void recordLogin().catch(() => undefined);
      navigate({ to: TEACHER_HOME });
    } catch (error) {
      void recordFailedLogin({ data: { email } }).catch(() => undefined);
      toast.error(friendlyError(error, t("Kirishda xatolik yuz berdi")));
      setBusy(false);
    }
  };

  return (
    <form className="mt-6 space-y-4" onSubmit={submit}>
      <div className="space-y-2">
        <Label htmlFor="teacher-email">{t("Email")}</Label>
        <Input
          id="teacher-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("siz@kompaniya.uz")}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="teacher-password">{t("Parol")}</Label>
        <div className="relative">
          <Input
            id="teacher-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            className="pr-10"
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? t("Parolni yashirish") : t("Parolni ko‘rsatish")}
            className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
          >
            {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </div>
      <Button type="submit" className="w-full" disabled={busy || !ready}>
        {busy ? t("Yuklanmoqda…") : t("Kirish")}
      </Button>
      <p className="text-xs text-muted-foreground">
        {t("Parolingizni bilmadingizmi? Egangiz sizga yangi parol bera oladi.")}
      </p>
    </form>
  );
}

function TeacherSignedIn({ navigate }: { navigate: ReturnType<typeof useNavigate> }) {
  return (
    <div className="mt-6 space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => navigate({ to: TEACHER_HOME })}>{t("Guruhlarim")}</Button>
        <Button
          variant="outline"
          onClick={() => {
            void signOut().finally(() => navigate({ to: "/ustoz" }));
          }}
        >
          {t("Chiqish")}
        </Button>
      </div>
      <PasswordChangeForm />
    </div>
  );
}

/**
 * Boshlang'ich parolni egasi beradi — uni ustoz o'zi almashtirishi kerak,
 * aks holda hisob bir xil parol bilan hammaning qo'lida qoladi.
 */
function PasswordChangeForm() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await changeOwnPassword({
        data: { currentPassword: current, password, confirmPassword: confirm },
      });
      toast.success(t("Parol yangilandi. Endi yangi parol bilan kiring."));
      setCurrent("");
      setPassword("");
      setConfirm("");
    } catch (error) {
      toast.error(friendlyError(error, t("Parol yangilanmadi.")));
      setBusy(false);
    }
  };

  return (
    <form className="space-y-3 border-t border-border pt-5" onSubmit={submit}>
      <p className="text-sm font-medium text-foreground">{t("Parolni almashtirish")}</p>
      <div className="space-y-2">
        <Label htmlFor="current-password">{t("Hozirgi parol")}</Label>
        <Input
          id="current-password"
          type="password"
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="new-password">{t("Yangi parol")}</Label>
        <Input
          id="new-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <p className="text-xs text-muted-foreground">{t("Kamida 8 belgi")}</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="repeat-password">{t("Parolni qayta kiriting")}</Label>
        <Input
          id="repeat-password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          required
        />
      </div>
      <Button type="submit" variant="outline" className="w-full" disabled={busy}>
        {busy ? t("Yuklanmoqda…") : t("Saqlash")}
      </Button>
    </form>
  );
}
