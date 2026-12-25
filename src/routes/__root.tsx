import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { LanguageProvider } from "@/lib/i18n";
import { getLang, t } from "@/lib/i18n";
import { AnalyticsScripts } from "@/components/app/analytics";
import { SeasonalSkin } from "@/components/app/SeasonalSkin";
import { verificationMeta } from "@/lib/analytics";
import { registerServiceWorker } from "@/lib/pwa";
import {
  BRAND_DESCRIPTION,
  BRAND_TITLE,
  OG_IMAGE_ALT,
  OG_IMAGE_URL,
  SITE_NAME,
  ogLocale,
} from "@/lib/seo";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">{t("Sahifa topilmadi")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Siz izlagan sahifa mavjud emas yoki ko‘chirilgan.")}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-2xl bg-primary px-5 py-2.5 shadow-clay-sm text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("Bosh sahifaga")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {t("Sahifa yuklanmadi")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Bizning tomonda xatolik yuz berdi. Sahifani yangilab ko‘ring yoki bosh sahifaga qayting.")}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-2xl bg-primary px-5 py-2.5 shadow-clay-sm text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {t("Qayta urinish")}
          </Button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-2xl border border-input bg-card px-5 py-2.5 shadow-clay-sm text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {t("Bosh sahifaga")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      // viewport-fit=cover: pastki panel safe-area (uy chizig'i) ostiga o'tadi.
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#F7F7F7" },
      // PWA: telefondan «Ekranga qo'shish» orqali ochilganda mustaqil ilova bo'ladi.
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: SITE_NAME },
      { title: t(BRAND_TITLE) },
      { name: "description", content: t(BRAND_DESCRIPTION) },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: ogLocale(getLang()) },
      { property: "og:type", content: "website" },
      { property: "og:image", content: OG_IMAGE_URL },
      { property: "og:image:alt", content: OG_IMAGE_ALT },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: OG_IMAGE_URL },
      // Bo'sh muhitda massiv band bo'lmaydi — Google tasdiq kaliti sozlangandagina chiqadi.
      ...verificationMeta(),
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap",
      },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "apple-touch-icon", href: "/favicon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang={getLang()}>
      <head>
        <HeadContent />
        <AnalyticsScripts />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useEffect(() => registerServiceWorker(), []);

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
        <Outlet />
        <SeasonalSkin />
      </LanguageProvider>
      <Toaster />
    </QueryClientProvider>
  );
}
