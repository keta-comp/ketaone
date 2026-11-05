import {
  BarChart3,
  CalendarCheck,
  ClipboardList,
  Coins,
  LayoutGrid,
  Receipt,
  Settings,
  Tag,
  Users,
} from "lucide-react";

import { t } from "@/lib/i18n";

/**
 * Hero'dagi ish ekrani maketi — haqiqiy dashboard'ning (Ish ekrani: tushum,
 * sof foyda, yangi mijozlar, savdo dinamikasi) qora-oq-metall ko'rinishi.
 *
 * Raqamlar demo: bu yerda jonli hisob ma'lumoti emas, interfeys ko'rsatiladi.
 * Shu sababli pastda «Demo» izohi bor va hech qanday mijoz ismi/email yozilmaydi.
 */
const MENU = [
  { group: "Asosiy", items: [{ icon: LayoutGrid, label: "Umumiy ko‘rinish", active: true }] },
  {
    group: "Amaliyot",
    items: [
      { icon: CalendarCheck, label: "Qabul va bron" },
      { icon: ClipboardList, label: "Vazifalar" },
    ],
  },
  { group: "Soha modullari", items: [{ icon: Tag, label: "Xizmatlar va narxlar" }] },
  {
    group: "Moliya",
    items: [
      { icon: Receipt, label: "To‘lovlar" },
      { icon: Coins, label: "Moliya" },
    ],
  },
];

const KPIS = [
  { label: "Bugungi tushum", value: "4 800 000", unit: "so'm", delta: "+18%" },
  { label: "Sof foyda", value: "1 950 000", unit: "so'm", delta: "+12%" },
  { label: "Yangi mijozlar", value: "9", unit: "kishi", delta: "+33%" },
];

const CHART_PATH = "M0,86 L40,72 L80,78 L120,52 L160,60 L200,32 L240,38 L280,12";
const WEEKDAYS = ["Du", "Se", "Cho", "Pa", "Ju", "Sha", "Ya"];

/** Donut: 62% doimiy mijoz — aylanasi 2πr, r=42 → ~264. */
const DONUT_CIRCUMFERENCE = 264;
const RETURNING_SHARE = 0.62;

export function DashboardPreview() {
  return (
    <div className="clay-metal landing-sheen relative overflow-hidden p-3 sm:p-4">
      <div className="flex items-center gap-2 px-1 pb-3">
        <span className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-muted-foreground/30" />
          <span className="size-2.5 rounded-full bg-muted-foreground/20" />
          <span className="size-2.5 rounded-full bg-muted-foreground/10" />
        </span>
        <span className="clay-inset ml-1 rounded-full px-3 py-1 text-[11px] text-muted-foreground">
          keta.one/dashboard
        </span>
      </div>

      <div className="grid gap-3 rounded-2xl bg-card p-3 shadow-clay sm:grid-cols-[150px_1fr]">
        {/* Yon panel — haqiqiy kabinetdagi bo'limlar tartibi bilan */}
        <aside className="hidden flex-col gap-3 rounded-xl bg-primary p-3 text-primary-foreground sm:flex">
          {MENU.map((section) => (
            <div key={section.group}>
              <p className="text-[9px] uppercase tracking-[0.18em] text-primary-foreground/50">
                {t(section.group)}
              </p>
              <ul className="mt-1.5 space-y-1">
                {section.items.map((item) => (
                  <li
                    key={item.label}
                    className={
                      "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] " +
                      ("active" in item && item.active
                        ? "bg-primary-foreground/15 font-medium text-primary-foreground"
                        : "text-primary-foreground/65")
                    }
                  >
                    <item.icon className="size-3" /> {t(item.label)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="mt-auto flex items-center gap-1.5 text-[10px] text-primary-foreground/60">
            <Settings className="size-3" /> {t("Sozlamalar")}
          </p>
        </aside>

        <div className="min-w-0 space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <p className="font-display text-sm font-semibold text-foreground">{t("Ish ekrani")}</p>
              <p className="text-[10px] text-muted-foreground">
                {t("Bugungi holat — bazadagi real ma'lumotlardan.")}
              </p>
            </div>
            <span className="clay-raised rounded-full bg-secondary px-2 py-1 text-[9px] font-medium text-muted-foreground">
              {t("Hisobotlar")}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {KPIS.map((kpi, index) => (
              <div
                key={kpi.label}
                className="clay-inset landing-rise p-2.5"
                style={{ animationDelay: `${180 + index * 120}ms` }}
              >
                <p className="truncate text-[9px] uppercase tracking-wide text-muted-foreground">
                  {t(kpi.label)}
                </p>
                <p className="mt-1 font-display text-sm font-bold text-foreground sm:text-base">
                  {kpi.value}
                </p>
                <p className="flex items-center justify-between text-[9px] text-muted-foreground">
                  <span>{t(kpi.unit)}</span>
                  <span className="rounded-full bg-secondary px-1.5 py-0.5 font-medium text-foreground">
                    {kpi.delta}
                  </span>
                </p>
              </div>
            ))}
          </div>

          <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr]">
            <div className="clay-inset p-2.5">
              <p className="text-[9px] uppercase tracking-wide text-muted-foreground">
                {t("Savdo dinamikasi")}
              </p>
              <svg viewBox="0 0 280 100" className="mt-2 h-20 w-full" role="img" aria-label={t("Savdo dinamikasi")}>
                <defs>
                  <linearGradient id="landing-spark" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="oklch(0.35 0 0 / 22%)" />
                    <stop offset="100%" stopColor="oklch(0.35 0 0 / 0%)" />
                  </linearGradient>
                </defs>
                <path d={`${CHART_PATH} L280,100 L0,100 Z`} fill="url(#landing-spark)" />
                <path
                  d={CHART_PATH}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  className="landing-draw text-foreground"
                  style={{ ["--draw-length" as string]: "340" }}
                />
              </svg>
              <div className="flex justify-between text-[8px] text-muted-foreground">
                {WEEKDAYS.map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>
            </div>

            <div className="clay-inset flex items-center gap-3 p-2.5">
              <svg viewBox="0 0 100 100" className="size-16 -rotate-90" role="img" aria-label={t("Mijozlar bo'yicha")}>
                <circle cx="50" cy="50" r="42" fill="none" stroke="oklch(0.9 0 0)" strokeWidth="12" />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="oklch(0.2 0 0)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  strokeDasharray={`${DONUT_CIRCUMFERENCE * RETURNING_SHARE} ${DONUT_CIRCUMFERENCE}`}
                  className="landing-draw"
                  style={{ ["--draw-length" as string]: String(DONUT_CIRCUMFERENCE) }}
                />
              </svg>
              <div className="min-w-0 text-[9px] text-muted-foreground">
                <p className="flex items-center gap-1 font-display text-[11px] font-semibold text-foreground">
                  <BarChart3 className="size-3" /> {t("Mijozlar bo'yicha")}
                </p>
                <p className="mt-1 flex items-center gap-1">
                  <span className="size-2 rounded-full bg-foreground" /> {t("Doimiy mijozlar")} 62%
                </p>
                <p className="flex items-center gap-1">
                  <span className="size-2 rounded-full bg-muted-foreground/30" /> {t("Yangi mijozlar")} 38%
                </p>
                <p className="mt-1 flex items-center gap-1 text-foreground">
                  <Users className="size-3" /> 1 247 {t("mijoz")}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p className="mt-2 text-center text-[10px] text-muted-foreground">{t("Demo — KetaOne ish ekrani")}</p>
    </div>
  );
}
