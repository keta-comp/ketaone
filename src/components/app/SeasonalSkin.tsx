/**
 * Yangi yil terisi — butun platforma uchun bitta yo'sin.
 *
 * Avval teri faqat ommaviy bron sahifasiga qo'yilardi, endi u `<html>`ga
 * yopishadi: rang tokenlari (`--background`, `--sidebar`, `--border`…) shu
 * klass ostida qayta yozilgani uchun 47 sahifaning barchasi birla sovuq
 * bo'yaldi — hech bir komponentga tegilmadan.
 *
 * Teri sanadan chiqadi, hech qanday sozlama yoki baza yozuvi yo'q. `?theme=`
 * parametri endi istalgan sahifada ishlaydi (demo uchun), shuning uchun u
 * rout emas, butun URL'dan o'qiladi.
 *
 * Klass effekt ichida qo'shiladi: server HTML'ida u bo'lmaydi, shunda bo'yash
 * brauzerdagi nusxa bilan zid chiqmaydi va sahifa ochilganda bir lahzaga
 * o'zgarib ketmaydi.
 */

import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";

import { seasonTheme } from "@/lib/seasonal-theme";
import { Snowfall } from "./Snowfall";

/** Havoladagi `theme` yozuvi — `newyear` mavsumni kutmaydi, `off` o'chiradi. */
function useThemeOverride(): string | undefined {
  return useRouterState({
    select: (state) => new URLSearchParams(state.location.searchStr).get("theme") ?? undefined,
  });
}

/** Sahifadagi bayram aksentlari (moh, tana, noyob tugma) shu bayroqdan yonadi. */
export function useSeasonTheme(): boolean {
  const override = useThemeOverride();
  const [active, setActive] = useState(false);

  useEffect(() => {
    setActive(seasonTheme(new Date(), override) === "newyear");
  }, [override]);

  return active;
}

/**
 * Ildiz montaj: teri yoqilganda klass `<html>`ga, qor esa uning ustiga.
 * Burchak bezaklari bu yerda emas — ular faqat bron sahifasida, chunki
 * dashboardda chap yuqori burchakda logotip va menyu turadi.
 */
export function SeasonalSkin() {
  const active = useSeasonTheme();

  useEffect(() => {
    document.documentElement.classList.toggle("ny-page", active);
  }, [active]);

  return active ? <Snowfall /> : null;
}
