import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Menu, X } from "lucide-react";

import {
  BRAND_NAME,
  BrandMark,
  CONTACT_EMAIL,
  CONTACT_EMAIL_HREF,
} from "@/components/app/brand";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { LEGAL_KINDS, LEGAL_LABELS, LEGAL_PATHS, legalDoc, type LegalKind } from "@/lib/legal";
import { t } from "@/lib/i18n";

/**
 * Uchta huquqiy sahifaning bitta qolipi. Matn `src/lib/legal.ts`da, tillar bo‘yicha
 * yuritiladi — shu yerda faqat tartib va aloqa ma'lumotlari qoladi.
 */
export function LegalPage({ kind }: { kind: LegalKind }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const doc = legalDoc(kind);
  const others = LEGAL_KINDS.filter((item) => item !== kind);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/60 bg-card/70">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-4">
          <Link to="/" aria-label={t("Bosh sahifaga")}>
            <BrandMark size="sm" subtitle={false} />
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label={t("Boshqa huquqiy sahifalar")}
              aria-expanded={menuOpen}
              className="inline-flex size-9 items-center justify-center rounded-xl border border-input text-muted-foreground hover:bg-accent"
            >
              {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav className="border-t border-border/60 bg-card">
            <ul className="mx-auto flex w-full max-w-3xl flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:gap-6">
              {LEGAL_KINDS.map((item) => (
                <li key={item}>
                  <a
                    href={LEGAL_PATHS[item]}
                    onClick={() => setMenuOpen(false)}
                    className={
                      item === kind
                        ? "font-semibold text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }
                  >
                    {t(LEGAL_LABELS[item])}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-10">
        <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
          {t("Huquqiy ma'lumot")} — {BRAND_NAME}
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          {doc.title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {t("Amaldagi sana")}: {doc.updated}
        </p>
        <p className="mt-6 text-[15px] leading-7 text-foreground/90">{doc.intro}</p>

        <div className="mt-8 space-y-8">
          {doc.sections.map((section, index) => (
            <section key={section.heading}>
              <h2 className="text-lg font-semibold text-foreground">
                {index + 1}. {section.heading}
              </h2>
              {section.body.map((paragraph) => (
                <p key={paragraph} className="mt-2 text-[15px] leading-7 text-foreground/85">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
          <p>
            {t("Savollar bo‘yicha:")}{" "}
            <a href={CONTACT_EMAIL_HREF} className="underline-offset-4 hover:text-foreground hover:underline">
              {CONTACT_EMAIL}
            </a>
          </p>
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
            {others.map((item) => (
              <a key={item} href={LEGAL_PATHS[item]} className="hover:text-foreground">
                {t(LEGAL_LABELS[item])}
              </a>
            ))}
            <Link to="/" className="inline-flex items-center gap-1.5 hover:text-foreground">
              <ArrowLeft className="size-4" /> {t("Bosh sahifaga")}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
