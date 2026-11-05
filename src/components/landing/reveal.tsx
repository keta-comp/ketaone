import { useEffect, useRef, useState, type ReactNode } from "react";

import { formatCount } from "@/lib/public-stats";
import { cn } from "@/lib/utils";

/**
 * Blok ekranga kirganda silliq ochiladi.
 *
 * Muhim tartib: server HTML'ida bolalar HAMISHA ko'rinadi — aks holda JS'siz
 * yoki izlovchi bot sahifani bo'sh ko'radi. Yashirish faqat gidratsiyadan keyin,
 * blok ekran ostida bo'lsa qo'llaniladi, ya'ni foydalanuvchi uni allaqachon
 * ko'rmagan joyida.
 */
export function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (node.getBoundingClientRect().top < window.innerHeight) return;

    setWaiting(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setWaiting(false);
          observer.disconnect();
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={cn(
        "transition-[opacity,transform] duration-700 ease-out motion-reduce:transition-none",
        waiting ? "translate-y-6 opacity-0" : "translate-y-0 opacity-100",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Raqamni 0'dan ko'rsatilgan qiymatgacha sanaydi; kamaytirilgan harakatda — to'g'ridan-to'g'ri. */
export function CountUp({ value, duration = 900 }: { value: number; duration?: number }) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now: number) {
      const progress = Math.min(1, (now - start) / duration);
      setShown(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return <>{formatCount(shown)}</>;
}
