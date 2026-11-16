import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Building2,
  CalendarCheck,
  Check,
  CircleDot,
  GraduationCap,
  Handshake,
  HardHat,
  Layers,
  Mail,
  Megaphone,
  Menu,
  Phone,
  Play,
  Scissors,
  ShoppingCart,
  Smile,
  Stethoscope,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
  ShieldCheck,
  Gamepad2,
  type LucideIcon,
} from "lucide-react";

import {
  BRAND_NAME,
  BRAND_TAGLINE,
  BrandMark,
  CONTACT_EMAIL,
  CONTACT_EMAIL_HREF,
  CONTACT_PHONE,
  CONTACT_PHONE_HREF,
  KarakalpakFlag,
} from "@/components/app/brand";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchPlatformStats } from "@/lib/public-stats";
import { t } from "@/lib/i18n";
import { BRAND_DESCRIPTION, BRAND_TITLE, landingJsonLd, seoTags } from "@/lib/seo";
import { LanguageSwitcher } from "@/components/app/LanguageSwitcher";
import { INDUSTRIES } from "@/lib/presets";
import { familyFromPrice, formatPrice } from "@/lib/pricing";
import { LEGAL_KINDS, LEGAL_LABELS, LEGAL_PATHS } from "@/lib/legal";
import { CountUp, Reveal } from "@/components/landing/reveal";
import { DashboardPreview } from "@/components/landing/dashboard-preview";
import { FeedbackPanel } from "@/components/landing/feedback-panel";
import { PricingPlans } from "@/components/landing/pricing";
import { NyArt } from "@/components/app/NyArt";
import { useSeasonTheme } from "@/components/app/SeasonalSkin";

const TITLE = BRAND_TITLE;
const DESCRIPTION = BRAND_DESCRIPTION;

export const Route = createFileRoute("/")({
  head: () => seoTags({ title: t(TITLE), description: t(DESCRIPTION), path: "/" }),
  component: Landing,
});

const NAV = [
  { href: "#about", label: "Biz haqimizda" },
  { href: "#features", label: "Imkoniyatlar" },
  { href: "#industries", label: "Sohalar" },
  { href: "#pricing", label: "Tariflar" },
  { href: "#stats", label: "Statistika" },
  { href: "#contact", label: "Aloqa" },
];

/** Platformaning haqiqiy bo'limlari — kabinetdagi CORE_ITEMS bilan bir xil nomlar. */
const MODULES: { icon: LucideIcon; label: string }[] = [
  { icon: CalendarCheck, label: "Qabul va bron" },
  { icon: Users, label: "Mijozlar (CRM)" },
  { icon: ShoppingCart, label: "Savdo" },
  { icon: Boxes, label: "Ombor" },
  { icon: UserCog, label: "Xodimlar" },
  { icon: Wallet, label: "Moliya va buxgalteriya" },
  { icon: BarChart3, label: "Hisobotlar" },
];

/**
 * Landing'dagi soha kartochkalari `INDUSTRIES` reestridan quriladi — ro'yxatga
 * yangi preset qo'shilsa, shu jadvalda ikonka va nom yetishmasa test yonadi.
 * Shunda sayt "bizda yo'q sohani" ham va'da qilmaydi, "bor sohani" ham unutmaydi.
 */
const INDUSTRY_CARDS: Record<string, { icon: LucideIcon; label: string }> = {
  stomatologiya: { icon: Smile, label: "Stomatologiya klinikalari" },
  klinika: { icon: Stethoscope, label: "Klinika va tibbiyot markazlari" },
  oquv: { icon: GraduationCap, label: "Ta'lim markazlari" },
  ecommerce: { icon: ShoppingCart, label: "Onlayn do'konlar" },
  avtoservis: { icon: Wrench, label: "Avtoservis va ta'mirlash" },
  kochmas_mulk: { icon: Building2, label: "Ko'chmas mulk agentliklari" },
  beauty: { icon: Scissors, label: "Go'zallik salonlari va sartaroshxonalar" },
  qurilish: { icon: HardHat, label: "Qurilish va obodonlashtirish" },
  xizmat: { icon: Handshake, label: "Xizmat ko'rsatish markazlari" },
  smm: { icon: Megaphone, label: "SMM va marketing agentliklari" },
  playstation: { icon: Gamepad2, label: "PlayStation klublari" },
  bilyard: { icon: CircleDot, label: "Bilyard klublari" },
  boshqa: { icon: Layers, label: "Boshqa xizmat bizneslari" },
};

const BENEFITS: { icon: LucideIcon; title: string; body: string }[] = [
  { icon: Zap, title: "Vaqtni tejaydi", body: "Kundalik jarayonlar avtomatlashadi — qog'oz va chatga qayta-qayta yozish shart emas." },
  { icon: ShieldCheck, title: "Nazorat va tartib", body: "Xodimlar, ombor va moliya bitta joyda; har bir yozuv kimniki, qachon — aniq." },
  { icon: TrendingUp, title: "Savdoni oshiradi", body: "Mijozlar tarixi va qoldiqlar ko'rinadi — taklifni to'g'ri vaqtida berasiz." },
  { icon: Layers, title: "Rivojlanish imkoniyati", body: "Soha o'zgarsa ham platforma moslashadi: presetlar, rollar va hisobotlar birga o'sadi." },
];

function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  const ny = useSeasonTheme();
  const stats = useQuery({ queryKey: ["platform-stats"], queryFn: fetchPlatformStats });

  const statItems = [
    { key: "users", label: "Real foydalanuvchilar", icon: Users, value: stats.data?.users },
    { key: "businesses", label: "Ro‘yxatdan o‘tgan bizneslar", icon: Building2, value: stats.data?.businesses },
    { key: "crms", label: "Yaratilgan CRMlar", icon: BarChart3, value: stats.data?.crms },
  ].filter((item) => stats.isLoading || (item.value ?? 0) > 0);

  return (
    <div className="min-h-screen">
      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <BrandMark />
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground lg:flex">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="transition-colors hover:text-foreground">
                {t(item.label)}
              </a>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <KarakalpakFlag className="hidden sm:block" />
            <Button asChild size="sm" className="hidden rounded-full px-5 sm:inline-flex">
              <Link to="/auth" search={{ mode: "login", redirect: undefined }}>
                {t("Kabinaga kirish")} <ArrowRight className="ml-1 size-4" />
              </Link>
            </Button>
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label={t("Menyu")}
              onClick={() => setMenuOpen((value) => !value)}
            >
              {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
            </Button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-border/60 bg-background px-4 py-4 lg:hidden">
            <nav className="flex flex-col gap-3 text-sm font-medium">
              {NAV.map((item) => (
                <a key={item.href} href={item.href} onClick={() => setMenuOpen(false)}>
                  {t(item.label)}
                </a>
              ))}
            </nav>
            <Button asChild className="mt-4 w-full rounded-full">
              <Link to="/auth" search={{ mode: "login", redirect: undefined }}>
                {t("Kabinaga kirish")}
              </Link>
            </Button>
          </div>
        )}
      </header>

      {/* Hero */}
      <section className="relative mx-auto grid w-full max-w-7xl items-center gap-12 px-4 py-14 lg:grid-cols-[1fr_1.15fr] lg:py-20">
        {/* Bayram rasmlari panel burchaklariga qo'yilgan stikerdek: ularning
            aksari kontentdan tashqarida, chetiga faqat qirrasi tegadi. */}
        {ny ? <NyArt art="moon" className="absolute -top-6 right-0 w-28 sm:w-36 lg:w-40" /> : null}
        {ny ? <NyArt art="snowman" className="absolute -bottom-8 right-0 w-24 sm:w-32 lg:w-36" /> : null}
        <div>
          {ny ? <NyArt art="wide2027" className="mb-5 block w-40 sm:w-48" /> : null}
          <span className="clay-raised inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 text-xs font-medium text-muted-foreground">
            <KarakalpakFlag /> {t("Qoraqalpog‘istonidagi bizneslar uchun")}
          </span>
          <h1 className="mt-6 font-display text-4xl font-bold leading-[1.05] text-foreground sm:text-5xl lg:text-6xl">
            {t("Biznesingizni to'liq boshqaring —")}
            <br />
            {t("bitta")} <span className="text-metal">{t("platformada.")}</span>
          </h1>
          <p className="mt-5 max-w-xl text-base text-muted-foreground sm:text-lg">
            {t(
              "Mijozlar, savdo, qabul, ombor, xodimlar, moliya va hisobotlar — barchasi KetaOne'da. Har qanday xizmat ko'rsatish biznesi uchun zamonaviy CRM.",
            )}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" className="rounded-full px-7">
              <Link to="/auth" search={{ mode: "register", redirect: undefined }}>
                {t("Bepul boshlash")} <ArrowRight className="ml-1 size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="rounded-full bg-card px-7">
              <a href="#about">{t("Biz haqimizda")}</a>
            </Button>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-muted-foreground">
            {["Tez va oson ishga tushadi", "Karta talab qilinmaydi", "Har qanday qurilmada ishlaydi"].map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span className="grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-3" />
                </span>
                {t(item)}
              </li>
            ))}
          </ul>
          <Link
            to="/pricing"
            className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"
          >
            {t("Narxlar: oyiga {v0} so‘mdan", { v0: formatPrice(familyFromPrice("xizmat")) })}
            <ArrowRight className="size-4" />
          </Link>
        </div>

        <div id="demo">
          <DashboardPreview />
        </div>
      </section>

      {/* Modullar — bitta qatorda platformaning haqiqiy bo'limlari */}
      <section id="features" className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-10">
        {ny ? <NyArt art="tree" className="absolute -bottom-12 left-0 w-24 sm:w-28 lg:w-32" /> : null}
        {ny ? <NyArt art="giftbox" className="absolute -bottom-8 right-0 w-24 sm:w-28 lg:w-32" /> : null}
        <Reveal>
          <div className="clay-panel grid gap-3 p-5 sm:grid-cols-3 lg:grid-cols-7">
            {MODULES.map((module) => (
              <div key={module.label} className="flex flex-col items-center gap-2 rounded-xl px-2 py-3 text-center transition-colors hover:bg-secondary/60">
                <module.icon className="size-6 text-foreground" />
                <p className="text-xs font-medium leading-tight text-foreground">{t(module.label)}</p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      {/* Sohalar — faqat platformada haqiqiy bor presetlar */}
      <section id="industries" className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-12">
        {ny ? <NyArt art="reindeer" className="absolute -bottom-12 left-0 w-24 sm:w-28 lg:w-28" /> : null}
        {ny ? <NyArt art="wreath" className="absolute -bottom-8 right-0 w-24 sm:w-28 lg:w-32" /> : null}
        <Reveal className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{t("Kimlar uchun?")}</p>
            <h2 className="mt-2 max-w-2xl font-display text-2xl font-semibold text-foreground sm:text-3xl">
              {t("Har xil xizmat ko'rsatish bizneslari uchun mos")}
            </h2>
            <p className="mt-3 max-w-2xl text-sm text-muted-foreground">
              {t(
                "KetaOne — klinika, stomatologiya, salon va sartaroshxona, o'quv markazi, avtoservis, qurilish, klub va boshqa xizmat sohalari uchun sozlanadigan CRM.",
              )}
            </p>
          </div>
          <a
            href="#feedback"
            className="inline-flex items-center gap-1 text-sm font-medium text-foreground hover:underline"
          >
            {t("Sohangiz yo'qmi?")} <ArrowRight className="size-4" />
          </a>
        </Reveal>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {INDUSTRIES.map((industry, index) => {
            const card = INDUSTRY_CARDS[industry.key];
            if (!card) return null;
            return (
              <Reveal key={industry.key} delay={index * 45}>
                <div className="clay-panel clay-hover h-full p-5">
                  <span className="clay-inset grid size-11 place-items-center">
                    <card.icon className="size-5 text-foreground" />
                  </span>
                  <p className="mt-4 font-display text-base font-semibold leading-snug text-foreground">
                    {t(card.label)}
                  </p>
                </div>
              </Reveal>
            );
          })}
        </div>
      </section>

      {/* About + afzalliklar */}
      <section id="about" className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-12">
        {ny ? <NyArt art="lantern" className="absolute -top-6 right-0 w-24 sm:w-28 lg:w-32" /> : null}
        {ny ? <NyArt art="think" className="absolute -bottom-12 left-0 w-24 sm:w-28 lg:w-32" /> : null}
        <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
          <Reveal>
            <span className="clay-raised inline-flex items-center gap-2 rounded-full bg-card px-4 py-2 text-xs font-medium text-muted-foreground">
              <KarakalpakFlag /> {t("Qoraqalpog‘istonda yaratilgan")}
            </span>
            <p className="mt-5 text-sm font-medium text-muted-foreground">{t("Nega aynan KetaOne?")}</p>
            <h2 className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">
              {t("Biznesingiz o'sishi uchun asosiy afzalliklar")}
            </h2>
            <p className="mt-4 text-base text-muted-foreground">
              {t(
                "KetaOne — Qoraqalpog‘istondagi bizneslar uchun yaratilgan zamonaviy CRM platformasi. Maqsadimiz — mahalliy bizneslarga mijozlar, savdo, jamoa va kundalik jarayonlarni texnologiya orqali samarali boshqarishga yordam berish.",
              )}
            </p>
            <p className="mt-4 text-sm font-medium text-foreground">
              <a
                href="https://keta.uz"
                target="_blank"
                rel="noreferrer"
                className="underline decoration-border underline-offset-4 hover:decoration-foreground"
              >
                KETA.COMP
              </a>{" "}
              {t("tomonidan ishlab chiqilgan")}
            </p>
            <Button asChild className="mt-7 rounded-full px-6">
              <Link to="/auth" search={{ mode: "register", redirect: undefined }}>
                {t("Bepul boshlash")} <ArrowRight className="ml-1 size-4" />
              </Link>
            </Button>
          </Reveal>

          <Reveal delay={120}>
            <div className="grid gap-4 sm:grid-cols-2">
              {BENEFITS.map((benefit) => (
                <div key={benefit.title} className="clay-panel clay-hover p-6">
                  <span className="clay-inset grid size-11 place-items-center">
                    <benefit.icon className="size-5 text-foreground" />
                  </span>
                  <p className="mt-4 font-display text-base font-semibold text-foreground">
                    {t(benefit.title)}
                  </p>
                  <p className="mt-1.5 text-sm text-muted-foreground">{t(benefit.body)}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      {/* Narxlar — bitta interaktiv bo'lim: soha tanlanadi, narx reestrdan keladi */}
      <section id="pricing" className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-12">
        {ny ? <NyArt art="wreath2027" className="absolute -bottom-12 left-0 w-24 sm:w-28 lg:w-36" /> : null}
        {ny ? <NyArt art="glow" className="absolute -bottom-8 right-0 w-24 sm:w-28 lg:w-32" /> : null}
        <Reveal className="max-w-2xl">
          <p className="text-sm font-medium text-muted-foreground">{t("Narxlar")}</p>
          <h2 className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">
            {t("Sohangizni tanlang — narx o'zi moslashadi")}
          </h2>
          <p className="mt-3 text-sm text-muted-foreground">
            {t(
              "Uchta narx oilasi: xizmat ko'rsatish, o'suvchi biznes, tibbiyot va ta'lim. Har birida Start, Pro va Max tariflari bor.",
            )}
          </p>
        </Reveal>
        <div className="mt-8">
          <PricingPlans variant="section" />
        </div>
      </section>

      {/* Statistika — real baza */}
      <section id="stats" className="relative mx-auto w-full max-w-6xl scroll-mt-24 px-4 py-12">
        {ny ? <NyArt art="snowsanta" className="absolute -bottom-12 left-0 w-24 sm:w-28 lg:w-32" /> : null}
        {ny ? <NyArt art="giftpile" className="absolute -bottom-8 right-0 w-24 sm:w-28 lg:w-32" /> : null}
        <Reveal>
          <div className="clay-panel p-6 sm:p-8">
            <h2 className="font-display text-2xl font-semibold text-foreground">{t("Real statistika")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("Barcha ma'lumotlar KetaOne bazasidan real vaqt rejimida olinadi.")}
            </p>
            {stats.isError ? (
              <p className="mt-6 text-sm text-muted-foreground">
                {t("Statistikani hozir yuklab bo‘lmadi. Birozdan so‘ng qayta urinib ko‘ring.")}
              </p>
            ) : statItems.length === 0 ? (
              <p className="mt-6 text-sm text-muted-foreground">
                {t("Raqamlar bizneslar qo‘shilgani sari bu yerda paydo bo‘ladi.")}
              </p>
            ) : (
              <div className="mt-6 grid gap-4 sm:grid-cols-3">
                {statItems.map((item) => (
                  <div key={item.key} className="clay-inset p-5">
                    <item.icon className="size-5 text-muted-foreground" />
                    {stats.isLoading ? (
                      <Skeleton className="mt-3 h-9 w-24" />
                    ) : (
                      <p className="mt-3 font-display text-3xl font-bold text-foreground">
                        <CountUp value={item.value ?? 0} />
                      </p>
                    )}
                    <p className="mt-1 text-sm text-muted-foreground">{t(item.label)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Reveal>
      </section>

      {/* Taklif va e'tirozlar */}
      <section className="relative mx-auto w-full max-w-6xl px-4 py-12">
        {ny ? <NyArt art="moon2027" className="absolute -top-6 right-0 w-24 sm:w-28 lg:w-32" /> : null}
        <Reveal>
          <FeedbackPanel />
        </Reveal>
      </section>

      {/* CTA */}
      <section className="mx-auto w-full max-w-6xl px-4 pb-14">
        <Reveal>
          <div className="landing-sheen relative overflow-hidden rounded-[2rem] bg-primary px-6 py-12 text-primary-foreground sm:px-12">
            {/* Chana-qor panelning ichida: qop-qora fon ustida uchqun yorqin
                ko'rinadi, matn esa `z-10`da — ustidan chiqib qolmaydi. */}
            {ny ? <NyArt art="sleigh" className="absolute bottom-0 right-0 w-40 sm:w-48 lg:w-60" /> : null}
            <div className="relative z-10 max-w-2xl">
              <h2 className="font-display text-2xl font-bold sm:text-3xl">
                {t("Biznesingizni bugundan raqamlashtiring")}
              </h2>
              <p className="mt-3 text-sm text-primary-foreground/70 sm:text-base">
                {t("KetaOne bilan jarayonlaringizni soddalashtiring va natijani oshiring.")}
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Button asChild size="lg" variant="secondary" className="rounded-full px-6">
                  <Link to="/auth" search={{ mode: "register", redirect: undefined }}>
                    {t("Bepul boshlash")} <ArrowRight className="ml-1 size-4" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="rounded-full border-primary-foreground/25 bg-transparent px-6 text-primary-foreground hover:bg-primary-foreground/10">
                  <a href="#demo">
                    <Play className="mr-1 size-4" /> {t("Demo ko'rish")}
                  </a>
                </Button>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* Footer */}
      <footer id="contact" className="relative mt-10 overflow-hidden border-t border-border/60 bg-card">
        {/* Pastki burchakdagi sovg'a uyumlari — bron sahifasidagi bilan bir
            xil fayl, shuning uchun qo'shimcha yuk emas. Pastki qator (huquqiy
            havolalar va mualliflik yozuvi) rasmning qalin past qismiga
            tushib qolmasin: ichki kovakda `pb` rasm balandligiga mos, shunda
            matn uyumning ingichka yuqori qismiga to'g'ri keladi. */}
        {ny ? <NyArt art="giftsLeft" className="absolute bottom-0 left-0 w-28 sm:w-36 lg:w-44" /> : null}
        {ny ? <NyArt art="giftsRight" className="absolute bottom-0 right-0 w-28 sm:w-36 lg:w-44" /> : null}
        <div className="relative z-10 mx-auto w-full max-w-6xl px-4 pt-12 pb-24 sm:pb-28 lg:pb-32">
          <div className="grid gap-8 md:grid-cols-[1.2fr_1fr_1fr]">
            <div>
              <BrandMark />
              <p className="mt-3 max-w-xs text-sm text-muted-foreground">{BRAND_NAME} — {t("Your Business. One Platform.")}</p>
              <p className="mt-1 text-[11px] uppercase tracking-[0.3em] text-muted-foreground">{BRAND_TAGLINE}</p>
            </div>
            <div>
              <p className="text-sm font-semibold">{t("Sahifalar")}</p>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                {NAV.map((item) => (
                  <li key={item.href}>
                    <a href={item.href} className="hover:text-foreground">
                      {t(item.label)}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="#feedback" className="hover:text-foreground">
                    {t("Taklif va e'tirozlar")}
                  </a>
                </li>
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold">{t("Aloqa")}</p>
              <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                <li>
                  <a href={CONTACT_PHONE_HREF} className="flex items-center gap-2 hover:text-foreground">
                    <Phone className="size-4" /> {CONTACT_PHONE}
                  </a>
                </li>
                <li>
                  <a href={CONTACT_EMAIL_HREF} className="flex items-center gap-2 hover:text-foreground">
                    <Mail className="size-4" /> {CONTACT_EMAIL}
                  </a>
                </li>
              </ul>
            </div>
          </div>
          <nav
            className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"
            aria-label={t("Huquqiy sahifalar")}
          >
            {LEGAL_KINDS.map((kind) => (
              <a key={kind} href={LEGAL_PATHS[kind]} className="hover:text-foreground">
                {t(LEGAL_LABELS[kind])}
              </a>
            ))}
          </nav>
          <div className="mt-6 flex flex-col gap-2 border-t border-border pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p>{t("© 2026 KetaOne — keta.one. Barcha huquqlar himoyalangan.")}</p>
            <p>
              {t("KetaOne —")}{" "}
              <a href="https://keta.uz" target="_blank" rel="noreferrer" className="hover:text-foreground">
                KETA.COMP
              </a>{" "}
              {t("tomonidan ishlab chiqilgan.")}
            </p>
          </div>
        </div>
      </footer>

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: landingJsonLd() }} />
    </div>
  );
}
