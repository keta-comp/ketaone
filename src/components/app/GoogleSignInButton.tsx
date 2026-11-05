import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { signInWithGoogle } from "@/lib/auth.functions";
import { recordLogin } from "@/lib/session.functions";
import { friendlyError } from "@/lib/friendly-error";
import { t, useLang, type Lang } from "@/lib/i18n";
import {
  initializeGoogleId,
  loadGoogleIdApi,
  newGoogleNonce,
  renderGoogleIdButton,
  type GoogleIdTokenResponse,
} from "@/lib/google-gsi";

/** Google'ning tugmasi 120–400 px oralig'ida chiziladi; panel kengligiga moslaymiz. */
const MIN_BUTTON_WIDTH = 200;
const MAX_BUTTON_WIDTH = 400;

/** Qaraqalpaqsha Google'ning til ro'yxatida yo'q — lotin o'zbekchasida ko'rsatiladi. */
const GOOGLE_LOCALE: Record<Lang, string> = { uz: "uz", kaa: "uz", ru: "ru", en: "en" };

type Props = {
  /** Ommaviy Google Client ID — Neon Auth'dagi bilan bir xil bo'lishi shart. */
  clientId: string;
  mode: "login" | "register";
  onSuccess: () => void;
};

export function GoogleSignInButton({ clientId, mode, onSuccess }: Props) {
  const lang = useLang();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  // Token qaytgan chaqiruv hozirgi rejim/hodisani ko'rishi kerak, lekin Google'ga
  // bir marta sozlanadi — shuning uchun handler ref orqali uzatiladi.
  // Nonce yopiq o'zgaruvchi (closure) sifatida beriladi: qaysi so'rovdan kelgan
  // token bo'lsa, o'sha nonce ketadi — orada til/rejim o'zgarsa ham mos qoladi.
  const credentialRef = useRef<(response: GoogleIdTokenResponse, nonce: string) => void>(
    () => undefined,
  );
  credentialRef.current = (response, nonce) => {
    const token = response.credential;
    if (!token) {
      toast.error(t("Google tokeni qaytmadi — qayta urinib ko‘ring."));
      return;
    }
    void (async () => {
      try {
        await signInWithGoogle({ data: { token, nonce } });
        void recordLogin().catch(() => undefined);
        onSuccess();
      } catch (error) {
        toast.error(
          friendlyError(error, t("Google bilan kirish tugamadi — qayta urinib ko‘ring.")),
        );
      }
    })();
  };

  useEffect(() => {
    const nonce = newGoogleNonce();
    let cancelled = false;

    void loadGoogleIdApi()
      .then((api) => {
        const container = containerRef.current;
        if (cancelled || !container) return;
        initializeGoogleId(api, {
          clientId,
          nonce,
          onCredential: (response) => credentialRef.current(response, nonce),
        });
        container.replaceChildren();
        const width = container.clientWidth || MAX_BUTTON_WIDTH;
        renderGoogleIdButton(api, container, {
          text: mode === "register" ? "signup_with" : "signin_with",
          locale: GOOGLE_LOCALE[lang] ?? "en",
          width: Math.min(MAX_BUTTON_WIDTH, Math.max(MIN_BUTTON_WIDTH, width)),
        });
        setReady(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setReady(false);
        toast.error(
          friendlyError(error, t("Google bilan kirish yuklanmadi — qayta urinib ko‘ring.")),
        );
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, lang, mode]);

  return (
    <div className="space-y-4">
      {ready && (
        <div className="flex items-center gap-3">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">{t("yoki email bilan")}</span>
          <span className="h-px flex-1 bg-border" />
        </div>
      )}
      <div ref={containerRef} className="flex justify-center" />
    </div>
  );
}
