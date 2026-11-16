/**
 * Yangi yil bezagi — bron sahifasining ustidan tushadigan qor.
 *
 * Ikki narsa ataylab tanlandi:
 * 1. Harakat CSS animatsiyasida, JS `requestAnimationFrame` emas. Eski
 *    telefonlarda bron sahifasi mijozning pul to'lashidan oldingi yagona
 *    ekrani — uni sekinlashtirishga bo'lmaydi.
 * 2. Parcha joyi va kechikishi `Math.random()` dan emas, indeksdan chiqadi.
 *    Sahifa serverda ham bo'yaladi: tasodifiy son HTML va brauzerdagi nusxada
 *    farq qilib, React hydratsiyasini buzadi.
 */

const FLAKES = 24;

// Burchak bezaklari: birinchi ikkitasi yuqoriga, keyingilari pastga. Fayllar
// `public/ny/`da saqlanadi va WebP'ga aylantirilgan — asl PNG'lar 2 MB edi,
// bron sahifasi esa mijozning pul to'lashidan oldingi yengil ekrani bo'lishi
// kerak.
const CORNERS = [
  { className: "ny-orn-tl", src: "/ny/ny-tl.webp" },
  { className: "ny-orn-tr", src: "/ny/ny-tr.webp" },
  { className: "ny-orn-bl", src: "/ny/ny-bl.webp" },
  { className: "ny-orn-br", src: "/ny/ny-br.webp" },
];

/** Bitta qor parchasi — olti nurli yulduzcha. Rangi `currentColor`dan keladi. */
export function SnowflakeIcon({ className }: { className?: string }) {
  const arm = "M12 12V3.4M12 7.2L9.8 5.4M12 7.2L14.2 5.4M12 10.1L9.3 8.2M12 10.1L14.7 8.2";
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="1.3"
      viewBox="0 0 24 24"
    >
      {[0, 60, 120, 180, 240, 300].map((deg) => (
        <path key={deg} d={arm} transform={`rotate(${deg} 12 12)`} />
      ))}
    </svg>
  );
}

/** To'rt burchakdagi shox-sovg'alar. Ustun emas: qatlam ekranning chekkasida
 * turadi, kontent ustuni ustidan chiqib qolmaydi. */
export function NyCorners() {
  return (
    <>
      {CORNERS.map((corner) => (
        <img
          alt=""
          className={`ny-orn ${corner.className}`}
          decoding="async"
          draggable={false}
          key={corner.src}
          src={corner.src}
        />
      ))}
    </>
  );
}

export function Snowfall() {
  return (
    <div aria-hidden="true" className="ny-snow">
      {Array.from({ length: FLAKES }, (_, index) => (
        <span
          className={index % 3 === 0 ? "ny-flake ny-flake-alt" : "ny-flake"}
          key={index}
          style={{
            // 41 ga ko'paytirish parchalarni ekranga bir tekis sochadi va
            // birinchi qatorni ikkinchisiga to'g'ri keltirmaydi.
            left: `${((index * 41) % 100).toFixed(2)}%`,
            fontSize: `${10 + (index % 4) * 5}px`,
            opacity: 0.45 + (index % 4) * 0.14,
            animationDuration: `${9 + (index % 5) * 3}s`,
            animationDelay: `-${(index * 1.7).toFixed(1)}s`,
          }}
        >
          <SnowflakeIcon />
        </span>
      ))}
    </div>
  );
}
