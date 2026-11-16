import { useCallback, useEffect, useRef, useState } from "react";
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
import { NyArt } from "@/components/app/NyArt";
import { useSeasonTheme } from "@/components/app/SeasonalSkin";
import { friendlyError } from "@/lib/friendly-error";
import { LEGAL_LABELS, LEGAL_PATHS } from "@/lib/legal";
import { seoTags } from "@/lib/seo";
import {
  parseTgAuthResult,
  telegramDataFields,
  telegramUserFromMessage,
  TELEGRAM_OAUTH_ORIGIN,
} from "@/lib/telegram-login.browser";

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
  // Telegram ruxat oynasi shu kalit bilan qaytadi (`/api/auth/telegram/state`).
  state?: string | undefined;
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
    const state = search["state"];
    if (typeof state === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(state)) result.state = state;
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
 * Telegram'ning qog'oz samolyot belgisi.
 *
 * Brend rangi (ko'k) CSS'dan olinmaydi — tugma qorong'i rejimda ham taniladigan
 * bir xil ko'rinishi kerak.
 */
function TelegramMark() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px] shrink-0"
      fill="#2AABEE"
    >
      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.56 7.28l-1.86 8.77c-.14.62-.51.77-1.03.48l-2.85-2.1-1.37 1.32c-.15.15-.28.28-.57.28l.2-2.9 5.27-4.76c.23-.2-.05-.32-.35-.12l-6.52 4.11-2.81-.88c-.61-.19-.62-.61.13-.9l10.98-4.23c.51-.19.96.12.78 1.03z" />
    </svg>
  );
}

/** Ruxat sahifasi faqat Telegram'ning tillarini biladi; Qaraqalpaqsha yo'q — o'zbekchaga qaytadi. */
const TELEGRAM_LANG: Record<Lang, string> = { uz: "uz", kaa: "uz", ru: "ru", en: "en" };

/**
 * Telegram ruxat sahifasiga olib boruvchi o'z tugmamiz.
 *
 * Telegram'ning rasmiy «Login Widget» iframe'ida matnni biz bera olmaymiz — u
 * faqat Telegram'ning o'z tarjima jadvalidan oladi, Qaraqalpaqsha esa unda yo'q.
 * Shuning uchun tugmani o'zimiz chizamiz (matn sayt tili bilan bir xil), lekin
 * ruxat oynasini Telegram'ning o'zi `telegram-widget.js`'da ishlatadigan
 * mexanizm bilan ochamiz:
 *   1) `window.open` bilan alohida oyna — shunda u `window.close()` bilan o'zini
 *      yopa oladi va `window.opener` orqali javobni bizning sahifaga qaytara
 *      oladi. `window.opener`ni o'chiradigan havola ishlatilmaydi: javob yetib
 *      kelmaydi, oyna jimgina yopiladi (jonli sinovda aynan shunday bo'ldi);
 *   2) javob `message` event'i ko'rinishida kelsa — uni olamiz;
 *   3) oyna yopilgach javob kelmasa — widget'ning zaxira so'rovi `POST
 *      oauth.telegram.org/auth/get` (cookie bilan) javobidagi imzolangan
 *      maydonlarni olamiz;
 *   4) popup bloklansa — butun sahifa bilan o'tamiz, javob `#tgAuthResult`
 *      hash'i bilan qaytadi.
 * Qaysi yo'l bilan kelmasin, javob barchasida bizning eski yo'lga —
 * `/api/auth/telegram/verify`ga `application/x-www-form-urlencoded` POST qilinadi;
 * server tekshiruvi (hash, `auth_date` muddati) umuman o'zgarmaydi.
 */
/**
 * Kirish niyati kalitini serverdan olish: javob HttpOnly cookie'ga ham yoziladi,
 * shuning uchun keyinchalik keladigan ruxat javobi shu brauzerga tegishli
 * ekanini isbotlay olamiz.
 */
async function requestLoginState(): Promise<string | null> {
  try {
    const response = await fetch("/api/auth/telegram/state", {
      method: "post",
      credentials: "same-origin",
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { state?: unknown };
    return typeof payload.state === "string" && payload.state ? payload.state : null;
  } catch {
    return null;
  }
}

function TelegramLoginButton({
  botId,
  next,
  lang,
  label,
  loginState,
}: {
  botId: number;
  next: string;
  lang: Lang;
  label: string;
  /** Ruxat oynasi shu kalit bilan qaytgan sahifada ochilgan (`?state=`). */
  loginState?: string | undefined;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  // Bir marta yuborilgan bo'lsa ikkinchi POST bo'lmaydi.
  const postedRef = useRef(false);
  const pollRef = useRef<number | null>(null);
  // Kirish niyati kaliti: tugma bosilganda serverdan olinadi (HttpOnly cookie bilan
  // bir xil) yoki ruxatdan qaytgan sahifa manzilidan o'qiladi.
  const stateRef = useRef(loginState ?? "");

  const postAuthResult = useCallback(
    (user: Record<string, unknown>) => {
      const host = hostRef.current;
      if (!host) return;
      postedRef.current = true;
      const form = document.createElement("form");
      form.method = "post";
      form.enctype = "application/x-www-form-urlencoded";
      form.action = "/api/auth/telegram/verify";
      const addField = (name: string, value: string) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        form.append(input);
      };
      for (const [name, value] of telegramDataFields(user)) addField(name, value);
      addField("hash", String(user["hash"] ?? ""));
      addField("next", next);
      addField("state", stateRef.current);
      host.append(form);
      form.submit();
    },
    [next],
  );

  useEffect(() => {
    if (postedRef.current) return;
    const user = parseTgAuthResult(window.location.hash);
    if (!user) return;
    // Imzolangan javob URL'da qolib ketmasin — Telegram'ning o'zi ham shunday qiladi.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    postAuthResult(user);
  }, [postAuthResult]);

  // Ruxat oynasi javobni `window.opener`ga shu event bilan qaytaradi
  // (`{event: "auth_result", result: {...imzolangan maydonlar}}`).
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (postedRef.current) return;
      const user = telegramUserFromMessage(event.origin, event.data);
      if (!user) return;
      postAuthResult(user);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [postAuthResult]);

  const { origin } = window.location;
  /**
   * Ruxat sahifasi manzili. Qaytish manzili to'liq yoziladi: Telegram uni faqat
   * `/setdomain` qo'yilgan domenning ichida deb qabul qiladi. Unga `state` ham
   * qo'yiladi: Telegram uni o'zgartirmaydi, lekin imzolagan ham emas
   * (`next`/`return_url`/`state` imzoga kirmaydi) — u faqat «bu javob shu brauzer
   * boshlagan kirishga tegishli» degan belgi. Server uni HttpOnly cookie'dagi
   * qiymat bilan solishtiradi.
   */
  const consentUrl = useCallback(
    (state: string) => {
      const returnTo = `${origin}/auth?mode=login&redirect=${encodeURIComponent(
        next,
      )}&state=${encodeURIComponent(state)}`;
      return `https://oauth.telegram.org/auth?bot_id=${botId}&origin=${encodeURIComponent(
        origin,
      )}&lang=${TELEGRAM_LANG[lang]}&return_to=${encodeURIComponent(returnTo)}`;
    },
    [botId, lang, next, origin],
  );

  /** Widget'ning zaxira yo'li: oyna yopilgach Telegram'dan imzolangan javobni so'rash. */
  const fetchAuthData = useCallback(async () => {
    if (postedRef.current) return;
    try {
      const response = await fetch(`${TELEGRAM_OAUTH_ORIGIN}/auth/get`, {
        method: "post",
        credentials: "include",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: `bot_id=${encodeURIComponent(String(botId))}&lang=${TELEGRAM_LANG[lang]}`,
      });
      const result = (await response.json()) as { user?: unknown };
      // Javob to'g'ridan-to'g'ri `oauth.telegram.org`dan HTTPS orqali keldi.
      const user = telegramUserFromMessage(TELEGRAM_OAUTH_ORIGIN, result.user);
      if (user) postAuthResult(user);
    } catch {
      // CORS yoki tarmoq uzilse jim qolamiz: `#tgAuthResult` yoki `message` yo'li
      // javobni baribir yetkazadi.
    }
  }, [botId, lang, postAuthResult]);

  const openConsent = useCallback(async () => {
    if (postedRef.current) return;
    // Kirish niyati kaliti — kalitsiz ruxat javobi server tomonida qabul
    // qilinmaydi, shuning uchun uni olmasdan oynani ochmaymiz.
    const state = await requestLoginState();
    if (!state) {
      toast.error(t("Kirishda xatolik yuz berdi"));
      return;
    }
    stateRef.current = state;
    const url = consentUrl(state);
    const width = 500;
    const height = 640;
    const left = Math.max(0, Math.round((window.screen.availWidth - width) / 2));
    const top = Math.max(0, Math.round((window.screen.availHeight - height) / 2));
    const popup = window.open(
      url,
      `telegram_oauth_bot${botId}`,
      `width=${width},height=${height},left=${left},top=${top},scrollbars=yes,status=0,location=0,menubar=0,toolbar=0`,
    );
    if (!popup) {
      window.location.assign(url);
      return;
    }
    popup.focus();
    if (pollRef.current !== null) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(() => {
      if (postedRef.current) {
        if (pollRef.current !== null) window.clearInterval(pollRef.current);
        pollRef.current = null;
        return;
      }
      if (!popup.closed) return;
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
      pollRef.current = null;
      void fetchAuthData();
    }, 200);
  }, [botId, consentUrl, fetchAuthData]);

  useEffect(
    () => () => {
      if (pollRef.current !== null) window.clearInterval(pollRef.current);
    },
    [],
  );

  return (
    <div ref={hostRef}>
      <button
        type="button"
        onClick={openConsent}
        className="clay-raised flex w-full items-center justify-center gap-2.5 bg-card py-2.5 text-sm font-medium text-foreground"
      >
        <TelegramMark />
        {label}
      </button>
    </div>
  );
}

/**
 * Telegram uchun bir martalik email qadami.
 *
 * Ruxat javobi tekshirilib shifrlangan HttpOnly cookie'da qoldi — bu ekran faqat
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
          <p className="text-xs leading-5 text-muted-foreground">
            {t("Ro‘yxatdan o‘tish orqali quyidagi hujjatlar shartlarini qabul qilasiz:")}{" "}
            <a href={LEGAL_PATHS.terms} className="underline underline-offset-2 hover:text-foreground">
              {t(LEGAL_LABELS.terms)}
            </a>
            ,{" "}
            <a href={LEGAL_PATHS.privacy} className="underline underline-offset-2 hover:text-foreground">
              {t(LEGAL_LABELS.privacy)}
            </a>
            .{" "}
            {t("Shu bilan siz KetaOne’ga shaxsiy ma’lumotlaringizni ushbu siyosatlarga muvofiq qayta ishlashga ruxsat berasiz.")}
          </p>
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
  const ny = useSeasonTheme();
  const { mode: initialMode, redirect: redirectTo, token: resetToken, notice, state: loginState } =
    Route.useSearch();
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
  const [telegramBot, setTelegramBot] = useState<{ username: string; botId: number } | null>(null);

  useEffect(() => {
    void getAuthProviders()
      .then((providers) => {
        setGoogleEnabled(providers.google);
        const username = providers.telegramUsername;
        const botId = providers.telegramBotId;
        setTelegramBot(username && botId ? { username, botId } : null);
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
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-12">
      {/* Kirish ekrani — platformaga kirishdan oldingi yagona sahifa. Bezak
          katta ekranda, formalning ikki yonidagi bo'sh joyga qo'yiladi:
          1024 px'da ham archa ham oy forma chekkasiga tegmaydi, kichik
          ekranlarda esa umuman ko'rsatilmaydi. */}
      {ny ? <NyArt art="moon" className="absolute bottom-8 left-8 hidden w-36 lg:block xl:w-44" /> : null}
      {ny ? <NyArt art="snowman" className="absolute right-8 top-8 hidden w-32 lg:block xl:w-40" /> : null}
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

        {!adminOnly && mode !== "recover" && (googleEnabled || telegramBot) && (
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
            {telegramBot && (
              <TelegramLoginButton
                botId={telegramBot.botId}
                next={redirectTo ?? "/dashboard"}
                lang={lang}
                loginState={loginState}
                label={
                  mode === "register" ? t("Telegram bilan ro‘yxatdan o‘tish") : t("Telegram bilan kirish")
                }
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
          {mode === "register" && (
            <p className="text-xs leading-5 text-muted-foreground">
              {t("Ro‘yxatdan o‘tish orqali quyidagi hujjatlar shartlarini qabul qilasiz:")}{" "}
              <a href={LEGAL_PATHS.terms} className="underline underline-offset-2 hover:text-foreground">
                {t(LEGAL_LABELS.terms)}
              </a>
              ,{" "}
              <a href={LEGAL_PATHS.privacy} className="underline underline-offset-2 hover:text-foreground">
                {t(LEGAL_LABELS.privacy)}
              </a>
              .{" "}
              {t("Shu bilan siz KetaOne’ga shaxsiy ma’lumotlaringizni ushbu siyosatlarga muvofiq qayta ishlashga ruxsat berasiz.")}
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
