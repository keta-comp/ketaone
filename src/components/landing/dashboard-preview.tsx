import { t } from "@/lib/i18n";

/**
 * Skrinshotdagi hisob manzili (rasmning o'ng ustida, 1672×941 ichida
 * x≈1283..1506, y≈24..50 px). `Dashboard.png` fayliga tegilmaydi — bu qatlam
 * faqat o'sha joyning fon rangini qaytaradi, shuning uchun email ommaviy
 * landing'da ko'rinmaydi va izohsiz qolgan plashka ham sezilmaydi.
 */
const ACCOUNT_COVER = { left: "76.7%", top: "2.55%", width: "13.4%", height: "2.76%" };

/**
 * Hero'dagi ish ekrani — haqiqiy KetaOne dashboard'ning skrinshoti
 * (`public/Dashboard.png`, 1672×941).
 *
 * Rasmning ichiga tegilmaydi: interfeys, matn va raqamlar qabul qilingan
 * ko'rinishida qoladi, shuning uchun bu yerda faqat tashqi ramka — proporsiyani
 * saqlaydigan `width`/`height` + `h-auto w-full` (cho'zilish yo'q), metallik
 * chegara, yumshoq soya va yengil perspektiva.
 */
export function DashboardPreview() {
  return (
    <div className="landing-tilt">
      <div className="landing-frame landing-tilted landing-sheen relative overflow-hidden p-1.5 sm:p-2.5">
        <div className="relative">
          <img
            src="/Dashboard.png"
            alt={t("KetaOne ish ekrani — umumiy ko‘rinish")}
            width={1672}
            height={941}
            fetchPriority="high"
            decoding="async"
            className="block h-auto w-full rounded-xl"
          />
          <span aria-hidden className="absolute rounded-full bg-[#f8f8f9]" style={ACCOUNT_COVER} />
        </div>
      </div>
    </div>
  );
}
