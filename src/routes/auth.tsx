import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

import { BrandMark, CONTACT_EMAIL, CONTACT_EMAIL_HREF } from "@/components/app/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { applyPasswordReset, getAuthProviders, getAuthSession, signIn, signUp } from "@/lib/auth.functions";
import { recordFailedLogin, recordLogin, recordRegistration } from "@/lib/session.functions";
import { t, useLang, type Lang } from "@/lib/i18n";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { friendlyError } from "@/lib/friendly-error";
import { seoTags } from "@/lib/seo";

const TITLE = "Kabinaga kirish — KetaOne";
const DESCRIPTION =
  "KetaOne kabinasiga kiring yoki bepul ro‘yxatdan o‘tib biznesingiz uchun CRM tizimini sozlang.";

export type AuthSearch = {
  mode: "login" | "register" | "recover" | "telegram";
  redirect?: string | undefined;
  // Parolni tiklash havolasi tokenni shu parametrda qaytaradi.
  token?: string | undefined;
  // Ijtimoiy kirish oqimlari qaytayotganda xabar kodi (?notice=), matn quyidagi
  // ro'yxatdan olinadi — ro'yxatdan tashqaridagi qator ko'rsatilmaydi.
  notice?: string | undefined;
};

const LOGIN_NOTICES = ["state", "email_taken", "failed", "telegram_failed"] as const;

export const Route = createFileRoute("/auth")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>): AuthSearch => {
    const raw = search["mode"];
    const result: AuthSearch = {
      mode:
        raw === "register" || raw === "recover" || raw === "telegram"
          ? raw
          : "login",
    };
    const redirect = search["redirect"];
    if (typeof redirect === "string" && redirect.startsWith("/")) result.redirect = redirect;
    const token = search["token"];
    if (typeof token === "string" && token) result.token = token;
    const notice = search["notice"];
    if (typeof notice === "string" && (LOGIN_NOTICES as readonly string[]).includes(notice)) {
      result.notice = notice;
    }
    return result;
  },
  head: () =>
    seoTags({
      title: TITLE,
      description: DESCRIPTION,
      // Sahifaga `?mode=` siz kelinsa 307 bilan shu manzilga yo'naltiriladi —
      // kanonik ham xuddi shu manzil bo'lishi kerak.
      path: "/auth?mode=login",
      robots: "noindex,follow",
    }),
  component: AuthPage,
});

/**
 * Google'ning to'rt rangli «G» belgisi.
 *
 * Rangi CSS'dan olinmaydi — Google brend qoidalari aynan shu to'rt rangni
 * talab qiladi, tugma qorong'i rejimda ham bir xil ko'rinishi kerak.
 */
function GoogleMark() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 48 48"
      className="h-[18px] w-[18px] shrink-0"
    >
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V24h-18v8h11.301c-1.649 4.657-6.08 8-11.301 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.519 4.698C14.658 15.979 19.009 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238A11.91 11.91 0 0 1 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V24H24v8h11.301a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  );
}

/**
 * Telegram'ning o'z «Login Widget» tugmasi.
 *
 * Tugmani biz chizmaymiz: `telegram-widget.js` iframe'ni shu bo'sh `div` ichiga
 * qo'yadi va foydalanuvchi tasdiqlagach `authData`ni `onTelegramAuth`ga beradi.
 * Bizning vazifamiz — o'sha javobni hech qanday o'zgartirishsiz serverga POST
 * qilish (hash maydonlarning to'liq to'plami ustidan hisoblanadi).
 */
const TELEGRAM_DATA_FIELDS = [
  "auth_date",
  "first_name",
  "id",
  "last_name",
  "photo_url",
  "username",
] as const;

/**
 * Telegram tugmasi matnini Telegram'ning o'z tarjima jadvalidan oladi
 * (`data-lang`) — biz ichidagi matnni bera olmaymiz: iframe butunlay
 * Telegramniki. Qaraqalpaqsha unda yo'q, shuning uchun xuddi `intl` tanlanmasi
 * kabi o'zbekchaga qaytadi (Telegram `lang=uz` → «Telegram bilan kirish»).
 */
const TELEGRAM_LANG: Record<Lang, string> = { uz: "uz", kaa: "uz", ru: "ru", en: "en" };

function TelegramLoginWidget({ username, next, lang }: { username: string; next: string; lang: Lang }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const telegramWindow = window as unknown as {
      onTelegramAuth?: (user: Record<string, unknown>) => void;
    };

    telegramWindow.onTelegramAuth = (user) => {
      const form = document.createElement("form");
      form.method = "post";
      form.action = "/api/auth/telegram/verify";
      const addField = (name: string, value: string) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        form.append(input);
      };
      for (const field of TELEGRAM_DATA_FIELDS) {
        const value = user[field];
        if (typeof value === "string" || typeof value === "number") addField(field, String(value));
      }
      addField("next", next);
      host.append(form);
      form.submit();
    };

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", username);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-radius", "14");
    script.setAttribute("data-lang", TELEGRAM_LANG[lang]);
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-onauth", "onTelegramAuth(user)");
    host.append(script);

    return () => {
      delete telegramWindow.onTelegramAuth;
      host.replaceChildren();
    };
  }, [username, next, lang]);

  // iframe'ning ichki sahifasi operatsion tizim rang rejimiga ergashadi: qorong'i
  // Windows'da tugmaning atrofi qora to'rtburchak bo'lib qoladi. Shu sababli biz
  // yorug' rejimni majburlaymiz va burchaklarni o'zimiz qirqib tashlaymiz.
  return (
    <div
      ref={hostRef}
      className="mx-auto min-h-10 w-fit overflow-hidden rounded-[14px]"
      style={{ colorScheme: "light" }}
    />
  );
}

/**
 * Telegram uchun bir martalik email qadami.
 *
 * Widget javobi tekshirilib shifrlangan HttpOnly cookie'da qoldi — bu ekran faqat
 * manzilni so'raydi va uni o'sha cookie bilan birga `/api/auth/telegram/signup`ga
 * POST qiladi. Email parol bilan ochilgan bo'lsa ikkinchi hisob ochilmaydi.
 */
function TelegramEmailStep({ notice }: { notice?: string | undefined }) {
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
          {t("Telegram akkauntingiz tasdiqlandi")}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("Hisob Telegramga bog‘lanishi uchun email kiriting — bir marta so‘raladi.")}
        </p>

        {notice === "email_taken" && (
          <p className="mt-4 text-sm text-destructive">
            {t("Bu email parol bilan ro‘yxatdan o‘tgan — parolingizni kiriting.")}
          </p>
        )}

        <form action="/api/auth/telegram/signup" method="post" className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="telegram-email">{t("Email")}</Label>
            <Input
              id="telegram-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder={t("siz@kompaniya.uz")}
              required
            />
          </div>
          <Button type="submit" className="w-full">
            {t("Hisobni ochish")}
          </Button>
          <Link
            to="/auth"
            search={{ mode: "login" }}
            className="block text-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {t("Bekor qilish")}
          </Link>
        </form>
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

function AuthPage() {
  const navigate = useNavigate();
  const lang = useLang();
  const { mode: initialMode, redirect: redirectTo, token: resetToken, notice } = Route.useSearch();
  const adminOnly = (redirectTo ?? "").startsWith("/super-admin");
  const [mode, setMode] = useState<AuthSearch["mode"]>(
    resetToken ? "recover" : adminOnly ? "login" : initialMode,
  );
  const [fullName, setFullName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  // Kalitlar sozlanmagan bo'lsa tugmalar ko'rinmaydi — eski kirish oqimi o'zgarmaydi.
  const [googleEnabled, setGoogleEnabled] = useState(false);
  const [telegramUsername, setTelegramUsername] = useState<string | null>(null);

  useEffect(() => {
    void getAuthProviders()
      .then((providers) => {
        setGoogleEnabled(providers.google);
        setTelegramUsername(providers.telegramUsername);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (resetToken) return;
    void getAuthSession()
      .then((session) => {
        if (session) void navigate({ to: redirectTo ?? "/dashboard" });
      })
      .catch(() => undefined);
  }, [navigate, redirectTo, resetToken]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === "recover") {
        if (!resetToken) {
          throw new Error(
            t("Tiklash havolasi topilmadi. Email orqali tiklash sozlanmagan — administrator bilan bog‘laning."),
          );
        }
        if (password !== confirmPassword) throw new Error(t("Parollar mos kelmadi"));
        await applyPasswordReset({ data: { token: resetToken, password } });
        toast.success(t("Parol yangilandi. Endi yangi parol bilan kiring."));
        setPassword("");
        setConfirmPassword("");
        setMode("login");
        void navigate({ to: "/auth", search: { mode: "login" } });
        return;
      }
      if (mode === "register") {
        await signUp({
          data: {
            email,
            password,
            fullName: fullName.trim(),
            businessName: businessName.trim() || undefined,
          },
        });
        void recordRegistration().catch(() => undefined);
        navigate({ to: redirectTo ?? "/dashboard" });
        return;
      }
      try {
        await signIn({ data: { email, password } });
      } catch (error) {
        void recordFailedLogin({ data: { email } }).catch(() => undefined);
        throw error;
      }
      void recordLogin().catch(() => undefined);
      navigate({ to: redirectTo ?? "/dashboard" });
    } catch (error) {
      toast.error(friendlyError(error, t("Kirishda xatolik yuz berdi")));
    } finally {
      setBusy(false);
    }
  };

  // Telegram javobi tekshirilgan, keyingi qadam — email.
  if (mode === "telegram") return <TelegramEmailStep notice={notice} />;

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
          {mode === "recover"
            ? t("Parolni tiklash")
            : adminOnly
              ? t("Boshqaruv markaziga kirish")
              : mode === "login"
                ? "Kabinaga kirish"
                : "Bepul boshlash"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "recover"
            ? t("Yangi parol kiriting — eski parol ishlamaydi.")
            : adminOnly
              ? t("Bu bo‘lim faqat platforma administratorlari uchun.")
              : mode === "login"
                ? "Mijozlar, savdo va jamoangizni boshqarishni davom ettiring."
                : "Hisob yarating — keyin sohangizni tanlab CRMni sozlaymiz."}
        </p>

        {!adminOnly && mode !== "recover" && (
          <div className="mt-6 grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 text-sm font-medium">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={mode === "login" ? "clay-raised bg-card py-2" : "rounded-xl py-2 text-muted-foreground"}
            >
              {t("Kirish")}
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={
                mode === "register" ? "clay-raised bg-card py-2" : "rounded-xl py-2 text-muted-foreground"
              }
            >
              {t("Ro‘yxatdan o‘tish")}
            </button>
          </div>
        )}


        {notice === "email_taken" && (
          <p className="mt-4 text-sm text-destructive">
            {t("Bu email parol bilan ro‘yxatdan o‘tgan — parolingizni kiriting.")}
          </p>
        )}
        {(notice === "state" || notice === "failed") && (
          <p className="mt-4 text-sm text-destructive">{t("Google bilan kirish tugadi — qaytadan urinib ko‘ring.")}</p>
        )}
        {notice === "telegram_failed" && (
          <p className="mt-4 text-sm text-destructive">
            {t("Telegram bilan kirish tugadi — qaytadan urinib ko‘ring.")}
          </p>
        )}

        {!adminOnly && mode !== "recover" && (googleEnabled || telegramUsername) && (
          <div className="mt-6 space-y-4">
            {googleEnabled && (
              <a
                href={`/api/auth/google/start?next=${encodeURIComponent(redirectTo ?? "/dashboard")}`}
                className="clay-raised flex w-full items-center justify-center gap-2.5 bg-card py-2.5 text-sm font-medium text-foreground"
              >
                <GoogleMark />
                {mode === "register" ? t("Google bilan ro‘yxatdan o‘tish") : t("Google bilan kirish")}
              </a>
            )}
            {telegramUsername && (
              <TelegramLoginWidget
                username={telegramUsername}
                next={redirectTo ?? "/dashboard"}
                lang={lang}
              />
            )}
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span>{t("yoki email bilan")}</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          </div>
        )}


        <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === "register" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="full-name">{t("Ismingiz")}</Label>
                <Input
                  id="full-name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder={t("Masalan: Nursultan")}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="business-name">{t("Biznes nomi")}</Label>
                <Input
                  id="business-name"
                  value={businessName}
                  onChange={(event) => setBusinessName(event.target.value)}
                  placeholder={t("Masalan: KetaOne klinikasi")}
                />
              </div>
            </>
          )}
          {mode !== "recover" && (
            <div className="space-y-2">
              <Label htmlFor="email">{t("Email")}</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t("siz@kompaniya.uz")}
                required
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="password">
              {mode === "recover" ? t("Yangi parol") : t("Parol")}
            </Label>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={mode === "login" ? undefined : 8}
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
            {mode !== "login" && (
              <p className="text-xs text-muted-foreground">{t("Kamida 8 belgi")}</p>
            )}
          </div>
          {mode === "recover" && (
            <div className="space-y-2">
              <Label htmlFor="confirm-password">{t("Parolni qayta kiriting")}</Label>
              <Input
                id="confirm-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
                required
              />
            </div>
          )}
          {mode === "recover" && !resetToken && (
            <p className="text-sm text-destructive">
              {t("Tiklash havolasi topilmadi. Email orqali tiklash sozlanmagan — administrator bilan bog‘laning.")}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy
              ? t("Yuklanmoqda…")
              : mode === "recover"
                ? t("Parolni saqlash")
                : mode === "login"
                  ? t("Kirish")
                  : t("Ro‘yxatdan o‘tish")}
          </Button>
          {mode === "login" && !adminOnly && (
            <a
              href={CONTACT_EMAIL_HREF}
              className="block w-full text-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {t("Parolni unutdingizmi? {v0} manziliga yozing — administrator yangi parolni qo‘lda belgilaydi.", { v0: CONTACT_EMAIL })}
            </a>
          )}
        </form>

        <p className="mt-5 text-xs text-muted-foreground">
          {adminOnly
            ? t("Ro‘yxatdan o‘tish bu bo‘limda mavjud emas — faqat mavjud administrator hisobi bilan kiriladi.")
            : mode === "register"
              ? "Ro‘yxatdan o‘tgach biznes sohangizni tanlaysiz — CRM sizga moslab tayyorlanadi."
              : "Hisobingiz yo‘qmi? “Ro‘yxatdan o‘tish”ni tanlang — karta talab qilinmaydi."}
        </p>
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
