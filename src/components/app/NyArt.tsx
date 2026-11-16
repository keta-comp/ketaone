/**
 * Yangi yil rasmlari — landing va platforma ichidagi bayram bezaklari.
 *
 * Uchta narsa ataylab shunday tanlandi:
 * 1. Rasm faqat mavsum ochiq bo'lganda DOM'ga kiradi (`ny ? <NyArt/> : null`
 *    chaqiruvchi tomondan). Qolgan o'n bir oyda brauzer bu fayllarni
 *    yuklamaydi ham — 1 MB ga yaqin rasm hech kimga og'irlik qilmaydi.
 * 2. Bezak `pointer-events: none` va `select-none`: u mijozning tugmasini,
 *    matnini va skrollini o'z qo'liga olmaydi.
 * 3. Joylashuv chaqiruvchida Tailwind klasslari bilan beriladi — har bir rasm
 *    qayerda turgani o'sha bo'limning yonida ko'rinib turadi, bitta markaziy
 *    jadvalda yashirinmaydi.
 *
 * Fayllar `public/ny/`da, WebP (460px, ~60-95 KB): asl PNG'lar 2-3 MB edi.
 */

import { cn } from "@/lib/utils";

export type NyArtName =
  | "giftbox"
  | "giftpile"
  | "giftsLeft"
  | "giftsRight"
  | "glow"
  | "lantern"
  | "moon"
  | "moon2027"
  | "reindeer"
  | "sleigh"
  | "snowman"
  | "snowsanta"
  | "think"
  | "tree"
  | "wide2027"
  | "wreath"
  | "wreath2027";

const ART: Record<NyArtName, string> = {
  giftbox: "/ny/fig-giftbox.webp",
  giftpile: "/ny/fig-giftpile.webp",
  // Burchak kompozitsiyalari: bron sahifasi allaqachon yuklab olgan fayllar —
  // landing pastidagi sovg'a uyumi uchun qayta og'irlik qilmaydi.
  giftsLeft: "/ny/ny-bl.webp",
  giftsRight: "/ny/ny-br.webp",
  glow: "/ny/fig-glow.webp",
  lantern: "/ny/fig-lantern.webp",
  moon: "/ny/fig-moon.webp",
  moon2027: "/ny/fig-moon2027.webp",
  reindeer: "/ny/fig-reindeer.webp",
  sleigh: "/ny/fig-sleigh.webp",
  snowman: "/ny/fig-snowman.webp",
  snowsanta: "/ny/fig-snowsanta.webp",
  think: "/ny/fig-think.webp",
  tree: "/ny/fig-tree.webp",
  wide2027: "/ny/fig-wide2027.webp",
  wreath: "/ny/fig-wreath.webp",
  wreath2027: "/ny/fig-wreath2027.webp",
};

export function NyArt({ art, className }: { art: NyArtName; className?: string }) {
  return (
    <img
      alt=""
      aria-hidden="true"
      className={cn("ny-art", className)}
      decoding="async"
      loading="lazy"
      src={ART[art]}
    />
  );
}
