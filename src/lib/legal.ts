/**
 * Huquqiy matnlarning yagona manbasi: maxfiylik, foydalanish shartlari va cookie
 * siyosati. Matnlar `t()` luğatlari orqali emas, shu yerda to‘rt tilning o‘zida
 * yuritiladi — uzun qoralama jumlalar kalit sifatida luğatga tushsa, tarjimalar
 * o‘qib bo‘lmaydigan hajmda takrorlanardi.
 *
 * Bandlar soni va tarti har bir tilda bir xil: `legal.test.ts` shuni tekshiradi,
 * shunda bir tildagi yangi band qolgan tillarda unutib qo‘yilmaydi.
 */
import { getLang, type Lang } from "./i18n";

export type LegalKind = "privacy" | "terms" | "cookies";
export type LegalSection = { heading: string; body: string[] };
export type LegalDoc = {
  title: string;
  description: string;
  /** Sahifa sarlavhasi ostida ko‘rinadigan amaldagi sana (ISO). */
  updated: string;
  intro: string;
  sections: LegalSection[];
};

export const LEGAL_KINDS: LegalKind[] = ["privacy", "terms", "cookies"];

/** Har bir hujjatning ochiq manzili — footer, sitemap va rozilik qatorlari shu yerdan oladi. */
export const LEGAL_PATHS: Record<LegalKind, string> = {
  privacy: "/privacy",
  terms: "/terms",
  cookies: "/cookies",
};

/** Footer, sayt xaritasi va sahifalararo havolalarda turadigan qisqa nomlar (tarjima kaliti). */
export const LEGAL_LABELS: Record<LegalKind, string> = {
  privacy: "Maxfiylik siyosati",
  terms: "Foydalanish shartlari",
  cookies: "Cookie siyosati",
};

const UPDATED = "2026-11-10";

/** Sitemap `lastmod`i shu sanadan olinadi — hujjat matnidagi sana bilan bir xil bo'lsin. */
export const LEGAL_UPDATED = UPDATED;

const PRIVACY: Record<Lang, LegalDoc> = {
  uz: {
    title: "Maxfiylik siyosati — KetaOne",
    description:
      "KetaOne qanday ma'lumotlarni yig‘adi, ularni nimaga ishlatadi, kimga beradi va qanday himoyalaydi. O‘zbekiston qonuniga muvofiq.",
    updated: UPDATED,
    intro:
      "Ushbu siyosat keta.one sayti va KetaOne CRM platformasi orqali sizga oid ma'lumotlar qanday yig‘ilishi, ishlatilishi va himoyalanishini tushuntiradi. U O‘zbekiston Respublikasining «Shaxsga oid ma'lumotlar to‘g‘risida»gi 02.07.2019-yildagi ZRU-547-sonli qonuniga asoslanadi.",
    sections: [
      {
        heading: "KetaOne kim va u qanday rolda",
        body: [
          "KetaOne — O‘zbekiston va Qoraqalpog‘iston bizneslari uchun onlayn CRM platformasi. Loyiha KETA.COMP tomonidan yuritiladi: https://keta.one, keta.comp.dev@gmail.com, +998 77 763 02 16.",
          "Agar siz biznes hisobini ochgan bo‘lsangiz, KetaOne sizning ma'lumotlaringiz bo‘yicha operator. Agar siz biznesning ochiq bron sahifasidan (keta.one/b/…) foydalanayotgan mijoz bo‘lsangiz, operator o‘sha biznes, KetaOne esa uning ma'lumotlarini saqlovchi va qayta ishlovchi tashkilot.",
        ],
      },
      {
        heading: "Yig‘iladigan ma'lumotlar",
        body: [
          "Hisob va kirish: ism, elektron pochta, telefon, parol (faqat qayta ishlangan ko‘rinishda saqlanadi), Google yoki Telegram orqali kirilganda shu tarmoqlarning identifikatori va emaili, shuningdek kirish vaqti va qurilma haqidagi texnik ma'lumot.",
          "Biznes kiritgan ma'lumotlar: tashkilot nomi, soha, manzil va ish vaqti, xodimlar, mijozlar va bemorlar, qabullar, xizmatlar va narxlar, ombor qoldiqlari, to‘lov va qarzdorlik yozuvlari, yuklangan fayllar (hujjat, rentgen yoki to‘lov skrinshoti kabi).",
          "Ochiq bron sahifasi orqali: ism, telefon, izoh va tanlangan xizmat — mijoz to‘ladigan avans uchun skrinshot ham qabul qilinishi mumkin.",
          "Texnik jurnallar: IP-manzil, so‘rov vaqti va xato holatlari. Ular xavfsizlik va muammolarni bartaraf etish uchun yoziladi.",
        ],
      },
      {
        heading: "Ma'lumotlardan foydalanish maqsadi",
        body: [
          "Platformani ishlattirish va siz so‘ragan xizmatni ko‘rsatish; qabullarni band qilish va eslatish; to‘lov, avans va qarzdorlikni to‘g‘ri hisoblash; qo‘llab-quvvatlash murojaatlariga javob berish; biznes uchun umumlashgan hisobotlar tuzish; shartnoma buzilishi va firibgarlikdan himoyalanish.",
          "Ma'lumotlar reklama maqsadlarida uchinchi tomlarga sotilmaydi va bizneslararo profil yaratish uchun birlashtirilmaydi.",
        ],
      },
      {
        heading: "Huquqiy asos",
        body: [
          "Hisob ochish va tarifdan foydalanish — o‘zaro kelisim. Ochiq bron sahifasidagi ma'lumotlar — mijozning roziligi yoki uchinchi shaxs ma'lumotlarini biznesga topshirish fakti. buxgalteriya va soliq yozuvlari — qonun talabi. Xavfsizlik va firibgarlikning oldini olish — qonuniy manfaat.",
        ],
      },
      {
        heading: "Uchinchi tomon xizmatlari",
        body: [
          "Ma'lumotlar biz tanlagan infratuzilma provayderlarida saqlanadi: ma'lumotlar bazasi va fayl saqlagichi, veb-hosting va CDN, shuningdek xabarnoma va to‘lov hamkorlari — Telegram Bot API, Google (kirish uchun OAuth), Payme va Click to‘lov tizimlari.",
          "To‘lov karta raqamlari, CVC va PIN KetaOne serverlarida saqlanmaydi: to‘lov ma'lumotlarini to‘lov tizimi o‘zi qabul qiladi, bizda faqat to‘lov fakti va zarur bo‘lsa skrinshot qoladi.",
        ],
      },
      {
        heading: "Saqlash muddati",
        body: [
          "Hisob ochiq bo‘lgan davr davomida. Hisob yopilsa, yozuvlar o‘chiriladi — faqat qonun belgilagan buxgalteriya, soliq va sud talablari bo‘yicha qismlar saqlanib qoladi.",
          "Zaxira nusxalari davriy ravishda yangilanadi va eski nusxalar o‘chiriladi. Ma'lumotlarni to‘liq o‘chirishni so‘rash uchun qo‘llab-quvvatlashga yozing.",
        ],
      },
      {
        heading: "Ma'lumotlarni kimlar ko‘radi",
        body: [
          "Biznes egasi va uning xodimlari — o‘ziga berilgan rol va ruxsat doirasida. Har bir biznesning yozuvlari alohida saqlanadi va boshqa bizneslarga hech qachon ko‘rsatilmaydi.",
          "Tashqariga uzatish faqat qonunda ko‘rsatilgan hollarda: sud yoki vakolatli davlat organining asoslangan talabi, hamda xizmatni ko‘rsatish uchun zarur bo‘lgan provayderlar (mazkur bo‘lim) doirasida.",
        ],
      },
      {
        heading: "Himoya choralari",
        body: [
          "Barcha almashinuv HTTPS orqali ketadi, parollar faqat qayta ishlangan holda saqlanadi, sessiya cookie’lari HttpOnly va SameSite himoyasi bilan beriladi, har bir so‘rov qaysi biznesga tegishligi va ro‘yxatdagi ruxsat (RBAC) bilan tekshiriladi, muhim amallar jurnalga yoziladi.",
          "Hech bir onlayn tizim mutlaq kafolat bermaydi. Shu sababli parolingizni hamkasblaringiz bilan bo‘lishmang va umumiy qurilmalarda hisobdan chiqib chiqing.",
        ],
      },
      {
        heading: "Sizning huquqlaringiz",
        body: [
          "O‘zingizga oid ma'lumotni ko‘rish, to‘g‘rilash, o‘chirish, qayta ishlatilishiga cheklove qo‘yish va berilgan rozilikni qaytarib olish huquqiga egasiz.",
          "Biznes mijozlari bu huquqlarni avval o‘ziga xizmat ko‘rsatayotgan biznes orqali ishlatadi — chunki operator o‘sha biznes. To‘g‘ridan-to‘g‘ri KetaOne ga murojaat ham qabul qilinadi: keta.comp.dev@gmail.com. Murojaat 15 ish kunida ko‘rib chiqiladi, javob yozma shaklda beriladi.",
        ],
      },
      {
        heading: "Siyosatning yangilanishi va aloqa",
        body: [
          "Yangi tahrir shu sahifada e'lon qilinadi va sahifa boshidagi amaldagi sana yangilanadi. Siyosat bo‘yicha savollar uchun: keta.comp.dev@gmail.com.",
        ],
      },
    ],
  },

  kaa: {
    title: "Jeke málimlemelerdiń qúpiyalıǵı — KetaOne",
    description:
      "KetaOne qanday málimlemelerdi jıynaydı, olardı ne ushın paydalanadı, kimga beredi hám qalay qorǵaydı. Ózbekstan Respublikası nızamına sáykes.",
    updated: UPDATED,
    intro:
      "Bul siyosat keta.one sayti hám KetaOne CRM platforması arqalı sizge tiyisli jeke málimlemelerdiń qalay jıynalatuǵının, paydalanılatuǵının hám qorǵalatuǵının túsindiredi. Ol Ózbekstan Respublikasınıń «Jeke málimlemeler tuwralı» 02.07.2019-jıldagı ZRU-547-sanlı nızamına tiykarlanǵan.",
    sections: [
      {
        heading: "KetaOne kim hám ol qanday rolta",
        body: [
          "KetaOne — Ózbekstan hám Qaraqalpaqstan biznesleri ushın onlayn CRM platforması. Joybar KETA.COMP tárepinen júritiledi: https://keta.one, keta.comp.dev@gmail.com, +998 77 763 02 16.",
          "Eki biznes esabın ashqan bolsańız, KetaOne sizdiń málimlemelerińiz boyınsha operator. Al biznestiń ashıq bron betinen (keta.one/b/…) paydalanıp atırǵan kliyent bolsańız, operator sol biznes, KetaOne bolsa onıń málimlemelerin saqlaytuǵın hám qayta isleytuǵın shólkem.",
        ],
      },
      {
        heading: "Jıynalatuǵın málimlemeler",
        body: [
          "Esap hám kiriw: atı-jınısı, elektron poçta, telefon, parol (tek qayta islengen túrinde saqlanadı), Google yamasa Telegram arqalı kiriwde olardı identifikatori hám emaili, sonday-aq kiriw waqıtı hám qurılma tuwralı texnikalıq málimlemeler.",
          "Biznes kirgizgen málimlemeler: shólkeme atı, taraw, mánzil hám is waqıtı, xızmetkerler, kliyentler hám bemorlar, qabıllar, xızmetler hám bahalar, ombor qaldıqları, tólem hám qarzdorlik jazbaları, júklenilgen fayllar (hújjet, rentgen yamasa tólem skrinshotı kabi).",
          "Ashıq bron beti arqalı: at, telefon, izoh hám tańlanǵan xızmet — avans tólewi ushın skrinshot ta qabıl ediliwi múmkin.",
          "Texnikalıq jurnallar: IP-mánzil, soraw waqıtı hám xatalar. Olár qawipsizlik hám mashqalardı sheshiw ushın jazıladı.",
        ],
      },
      {
        heading: "Málimlemelerdi paydalanıw maqsetleri",
        body: [
          "Platformanı isletiw hám siz soraw xızmetti kórsetiw; qabıllardı band etiw hám esletpe beriw; tólem, avans hám qarzdorlıqtı durıs esaplaw; qollap-quwatlaw múrajaatlarına jawap beriw; biznes ushın uliwma xabarlar dúziw; shártnam buzılıwınan hám aldayshılıqtan qorǵanıw.",
          "Málimlemeler reklama maqsetinde úshinshi táreplerge satılmaydı hám biznesler aralıq profil dúziw ushın birlestirilmeydi.",
        ],
      },
      {
        heading: "Nızamlıq tiykar",
        body: [
          "Esap ashıw hám tariften paydalanıw — eki tárepleme kelisim. Ashıq bron betindegi málimlemeler — kliyrettiń ruxsatı yamasa jeke málimlemelerdi bizneske tapsırıw fakti. Buxgalteriya hám salıq jazbaları — nızam talabı. Qawipsizlik hám aldayshılıqtıń aldın alıw — nızamlıq payda.",
        ],
      },
      {
        heading: "Úshinshi táreple xızmetler",
        body: [
          "Málimlemeler tańlanǵan infrastruktura provayderlerinde saqlanadı: málimlemeler bazası hám fayl saqlǵısh, veb-hosting hám CDN, sonday-aq xabarlama hám tólem sherikleri — Telegram Bot API, Google (kiriw ushın OAuth), Payme hám Click tólem sistemaları.",
          "Tólem karta nomerleri, CVC hám PIN KetaOne serverlerinde saqlanbaydı: tólem málimlemelerin tólem sisteması ózi qabıl etedi, bizde tek tólem fakti hám kerek bolsa skrinshot qaladı.",
        ],
      },
      {
        heading: "Saqlaw múddeti",
        body: [
          "Esap ashıq turǵan dáwir dawamında. Esap jabılsa, jazbalar joyıladı — tek nızam belgilegen buxgalteriya, salıq hám sud talapları boyınsha bólimler saqlanıp qaladı.",
          "Zaxira kóshpeleri muntazam aylanadı hám eskisi joyıladı. Málimlemelerdi tolıq joyıwdı soraw ushın qollap-quwatlawǵa jazıń.",
        ],
      },
      {
        heading: "Málimlemelerdi kimler kóredi",
        body: [
          "Biznes iyesi hám onıń xızmetkerleri — ózine berilgen rol hám ruxsat sheńberinde. Hár bir biznestiń jazbaları bólek saqlanadı hám basqa bizneslergeesh qashan kórsetilmeydi.",
          "Tısqarı uzatıw tek nızamda kórsetilgen jaǵdaylarda: sud yamasa wákallı mámleket organınıń tiykarlanǵan talabı, sonday-aq xızmetti kórsetiw ushın kerek bolǵan provayderler sheńberinde.",
        ],
      },
      {
        heading: "Qorǵaw ilajları",
        body: [
          "Barlıq almastırıw HTTPS arqalı baraı, parollar tek qayta islengen túrinde saqlanadı, sessiya cookie’leri HttpOnly hám SameSite qorǵawı menen beriledi, hár bir soraw qaysı bizneske tiyisli hám ruxsat (RBAC) menen tekseriledi, áhmiyetli ámelletler jurnalǵa jazıladı.",
          "Eshqandaı onlayn sistema 100% kepillik bermeydi. Sol sebepli parolingizdi xızmetleslerińiz benen bólispeń hám ortalıq qurılmalarda esaptan shıǵıń.",
        ],
      },
      {
        heading: "Sizdiń huqıqlarıńız",
        body: [
          "Ózińizge tiyisli málimlemeni kóriw, tuwırılaw, joyıw, qayta isletiwge sheklem qoyıw hám berilgen ruxsattı qaytarıp alıw huqıqına iyesiz.",
          "Biznes kliyentleri bul huqıqlardı ózine xızmet kórsetip atırǵan biznes arqalı isletedi — sebebi operator sol biznes. Tuwrdan-tuwra KetaOneǵa múrajaat ta qabıl etiledi: keta.comp.dev@gmail.com. Múrajaat 15 jumıs kúninde kórip shıǵıladı, jawap jazba túrinde beriledi.",
        ],
      },
      {
        heading: "Siyostıń jańalanıwı hám baylanıs",
        body: [
          "Jańa redaciya bul bette jarıya etiledi hám bet basındaǵı kuymi sana jańalanadı. Siyosat boyınsha sorawlar ushın: keta.comp.dev@gmail.com.",
        ],
      },
    ],
  },

  ru: {
    title: "Политика конфиденциальности — KetaOne",
    description:
      "Какие данные собирает KetaOne, зачем их использует, кому передаёт и как защищает. В соответствии с законодательством Узбекистана.",
    updated: UPDATED,
    intro:
      "Эта политика объясняет, как собираются, используются и защищаются ваши персональные данные на сайте keta.one и в CRM-платформе KetaOne. Она основана на Законе Республики Узбекистан «О персональных данных» от 02.07.2019 № ZRU-547.",
    sections: [
      {
        heading: "Кто такой KetaOne и в какой роли он выступает",
        body: [
          "KetaOne — онлайн CRM-платформа для бизнеса Узбекистана и Каракалпакстана. Проект ведёт KETA.COMP: https://keta.one, keta.comp.dev@gmail.com, +998 77 763 02 16.",
          "Если вы зарегистрировали бизнес-аккаунт, KetaOne выступает оператором ваших данных. Если вы клиент, пользующийся открытой страницей записи (keta.one/b/…), оператор — соответствующий бизнес, а KetaOne — организация, которая хранит и обрабатывает его данные.",
        ],
      },
      {
        heading: "Какие данные собираются",
        body: [
          "Аккаунт и вход: имя, электронная почта, телефон, пароль (хранится только в обработанном виде), при входе через Google или Telegram — идентификатор и e-mail этой сети, а также время входа и технические сведения об устройстве.",
          "Данные, внесённые бизнесом: название организации, отрасль, адрес и часы работы, сотрудники, клиенты и пациенты, записи на приём, услуги и цены, остатки склада, платежи и задолженность, загруженные файлы (документы, рентген, скриншот оплаты).",
          "Через открытую страницу записи: имя, телефон, примечание и выбранная услуга — для предоплаты может приниматься и скриншот платежа.",
          "Технические журналы: IP-адрес, время запроса и ошибки. Они нужны для безопасности и устранения неисправностей.",
        ],
      },
      {
        heading: "Цели использования данных",
        body: [
          "Работа платформы и оказание запрошенной услуги; бронирование приёмов и напоминания; корректный расчёт платежей, авансов и задолженности; ответы на обращения в поддержку; формирование обобщённых отчётов для бизнеса; защита от нарушения договора и мошенничества.",
          "Данные не продаются третьим лицам в рекламных целях и не объединяются для создания межбизнесовых профилей.",
        ],
      },
      {
        heading: "Правовое основание",
        body: [
          "Регистрация аккаунта и использование тарифа — договор. Данные на открытой странице записи — согласие клиента либо факт передачи персональных данных бизнесу. Бухгалтерские и налоговые записи — требование закона. Безопасность и предотвращение мошенничества — законный интерес.",
        ],
      },
      {
        heading: "Сервисы третьих сторон",
        body: [
          "Данные хранятся у выбранных нами инфраструктурных поставщиков: база данных и файловое хранилище, веб-хостинг и CDN, а также партнёры по уведомлениям и оплате — Telegram Bot API, Google (OAuth для входа), платёжные системы Payme и Click.",
          "Номера банковских карт, CVC и PIN не хранятся на серверах KetaOne: платёжные данные принимает сама платёжная система, у нас остаются только факт платежа и, при необходимости, скриншот.",
        ],
      },
      {
        heading: "Срок хранения",
        body: [
          "В течение всего времени, пока аккаунт активен. При закрытии аккаунта записи удаляются — сохраняются только те, к которым обязывают бухгалтерские, налоговые и судебные требования закона.",
          "Резервные копии ротируются, и старые копии удаляются. Чтобы запросить полное удаление данных, напишите в службу поддержки.",
        ],
      },
      {
        heading: "Кто видит данные",
        body: [
          "Владелец бизнеса и его сотрудники — в пределах выданной им роли и прав. Записи каждого бизнеса хранятся раздельно и никогда не показываются другому бизнесу.",
          "Передача вовне возможна только в случаях, предусмотренных законом: обоснованное требование суда или уполномоченного государственного органа, а также в пределах, необходимых поставщикам услуги (см. выше).",
        ],
      },
      {
        heading: "Меры защиты",
        body: [
          "Обмен идёт по HTTPS, пароли хранятся только в обработанном виде, cookie сессии выдаются с защитой HttpOnly и SameSite, каждый запрос проверяется на принадлежность бизнесу и на разрешение роли (RBAC), важные действия записываются в журнал.",
          "Ни одна онлайн-система не даёт абсолютной гарантии. Поэтому не передавайте пароль коллегам и выходите из аккаунта на общих устройствах.",
        ],
      },
      {
        heading: "Ваши права",
        body: [
          "Вы имеете право просматривать свои данные, исправлять, удалять, ограничивать их обработку и отзывать ранее данное согласие.",
          "Клиенты бизнеса реализуют эти права прежде всего через сам бизнес — потому что оператор именно он. Обращение напрямую к KetaOne тоже принимается: keta.comp.dev@gmail.com. Обращение рассматривается в течение 15 рабочих дней, ответ даётся в письменной форме.",
        ],
      },
      {
        heading: "Обновление политики и контакты",
        body: [
          "Новая редакция публикуется на этой странице, и дата в её начале обновляется. Вопросы по политике: keta.comp.dev@gmail.com.",
        ],
      },
    ],
  },

  en: {
    title: "Privacy policy — KetaOne",
    description:
      "What data KetaOne collects, why it is used, who it is shared with and how it is protected. In line with Uzbekistan law.",
    updated: UPDATED,
    intro:
      "This policy explains how personal data about you is collected, used and protected through the keta.one website and the KetaOne CRM platform. It follows the Law of the Republic of Uzbekistan On Personal Data No. ZRU-547 of 2 July 2019.",
    sections: [
      {
        heading: "Who KetaOne is and in what role",
        body: [
          "KetaOne is an online CRM platform for businesses in Uzbekistan and Karakalpakstan, operated by KETA.COMP: https://keta.one, keta.comp.dev@gmail.com, +998 77 763 02 16.",
          "If you opened a business account, KetaOne is the operator of your data. If you are a customer using a public booking page (keta.one/b/…), that business is the operator and KetaOne stores and processes the data on its behalf.",
        ],
      },
      {
        heading: "What data is collected",
        body: [
          "Account and sign-in: name, email, phone, password (stored only in processed form), and when you sign in with Google or Telegram, that network identifier and email, plus sign-in time and technical device details.",
          "Data entered by a business: company name, industry, address and opening hours, staff, customers and patients, appointments, services and prices, warehouse stock, payments and debts, and uploaded files such as documents, X-rays or payment screenshots.",
          "Through a public booking page: name, phone, note and the chosen service; a payment screenshot may also be collected when a deposit is required.",
          "Technical logs: IP address, request time and errors, used for security and troubleshooting.",
        ],
      },
      {
        heading: "Why the data is used",
        body: [
          "To run the platform and deliver the service you asked for; to book appointments and send reminders; to calculate payments, deposits and balances correctly; to answer support requests; to build aggregated reports for the business; and to protect against breach of contract and fraud.",
          "Data is never sold to third parties for advertising and is not merged to build cross-business profiles.",
        ],
      },
      {
        heading: "Legal basis",
        body: [
          "Opening an account and using a plan is a contract. Data on a public booking page rests on the customer consent or on the fact of handing personal data to the business. Accounting and tax records are a legal obligation. Security and fraud prevention are legitimate interests.",
        ],
      },
      {
        heading: "Third-party services",
        body: [
          "Data is stored with the infrastructure providers we selected: the database and object storage, web hosting and CDN, plus notification and payment partners — Telegram Bot API, Google (OAuth for sign-in) and the Payme and Click payment systems.",
          "Card numbers, CVC and PIN are never stored on KetaOne servers: the payment system receives those details itself. We keep only the fact of the payment and, when required, a screenshot.",
        ],
      },
      {
        heading: "How long data is kept",
        body: [
          "For as long as the account stays open. Once an account is closed the records are deleted, except the parts that accounting, tax or court obligations require us to keep.",
          "Backups rotate and older copies are removed. Write to support if you want data fully erased.",
        ],
      },
      {
        heading: "Who can see the data",
        body: [
          "The business owner and their staff, within the role and permissions granted to each person. Every business is stored separately, and no business ever sees another business records.",
          "Disclosure outside the platform happens only where the law allows: a justified court or competent state authority request, and within the scope needed by the service providers listed above.",
        ],
      },
      {
        heading: "Protection measures",
        body: [
          "All traffic uses HTTPS, passwords are stored only in processed form, session cookies are issued with HttpOnly and SameSite protection, every request is checked for tenant ownership and role permission (RBAC), and important actions are written to an audit log.",
          "No online system offers an absolute guarantee. Please do not share your password with colleagues and always sign out on shared devices.",
        ],
      },
      {
        heading: "Your rights",
        body: [
          "You may access your data, correct it, delete it, restrict its processing and withdraw consent you gave earlier.",
          "Customers of a business should exercise these rights through that business first, since it is the operator. Requests sent directly to KetaOne are also accepted at keta.comp.dev@gmail.com and are reviewed within 15 working days, with a written reply.",
        ],
      },
      {
        heading: "Changes to this policy and contact",
        body: [
          "A new version is published on this page and the effective date at the top changes. Questions: keta.comp.dev@gmail.com.",
        ],
      },
    ],
  },
};

const TERMS: Record<Lang, LegalDoc> = {
  uz: {
    title: "Foydalanish shartlari — KetaOne",
    description:
      "KetaOne platformasidan foydalanish tartibi: hisob, ma'lumotlarni kiritish, tariflar va to'lovlar, taqiqlar, mas'uliyat va shartnomaning yakunlanishi.",
    updated: UPDATED,
    intro:
      "Ushbu shartlar keta.one sayti va KetaOne CRM platformasidan foydalanish tartibini belgilaydi. Hisob ochish yoki platformadan foydalanishni boshlash shu shartlarni qabul qilish hisoblanadi.",
    sections: [
      {
        heading: "Taraflar va yosh chegarasi",
        body: [
          "Shartnomaning bir tomoni — KetaOne platformasini yurituvchi KETA.COMP, ikkinchi tomoni — platformadan foydalanuvchi jismoniy yoki yuridik shaxs (biznes). Platforma 18 yoshdan oshgan va biznes yoki o‘z faoliyati uchun javobgarlikni olovchi shaxslar uchun mo‘ljallangan.",
        ],
      },
      {
        heading: "Hisob va uning xavfsizligi",
        body: [
          "Har bir biznes uchun bir hisob ochiladi va undan foydalanish uchun to‘liq javobgarlik hisob egasida qoladi. Parolni uchinchi shaxslarga bermang, xodimlarga kerakli miqdorda alohida hisob va rol bering.",
          "Hisobda amalga oshirilgan har bir amal uning egasiga tegishli deb hisoblanadi. Shubhali holat darhol qo‘llab-quvvatlashga xabar qiling.",
        ],
      },
      {
        heading: "Uchinchi shaxslar ma'lumotlarini kiritish",
        body: [
          "Mijoz, bemor, xodim yoki yetkazib beruvchi ma'lumotlarini KetaOne ga kiritayotganda, siz o‘sha ma'lumotlarni topshirishga qonuniy asosingiz borligini kafolatlaysiz: tegishli rozilik olinsin yoki ma'lumot shartnoma doirasida topshirilsin.",
          "Siz kiritgan ma'lumotlar uchun javobgarlik sizga qoladi. Maxfiy tibbiy yoki boshqa sezgir ma'lumotlarni faqat ularni qonuniy ravishda qayta ishlash huquqiga ega bo‘lgan taqdirda saqlang.",
        ],
      },
      {
        heading: "Tariflar va to‘lovlar",
        body: [
          "Platforma sinov davrida cheklovlarsiz mavjud. Tariflar va ularning narxlari KetaOne da ko‘rsatilgan; to‘lov oldindan olinadi va obuna avtomatik uzaytirilmaydi — davom ettirish uchun yangi to‘lov qilinadi.",
          "Tarifni o‘zgartirish yoki to‘lovni to‘xtatish hisob ma'lumotlarini o‘chirish huquqini bermaydi. To‘langan muddat ishlatilmagan bo‘lsa, qaytarish yozma murojaat asosida rasmiylashtiriladi.",
        ],
      },
      {
        heading: "Taqiqlar",
        body: [
          "Boshqa biznes ma'lumotlariga kirishga urinish, platformani skanerlash yoki avtomatik usullar bilan ma'lumot yig‘ish, zararli dastur tarqatish, soxta bron yaratish, xizmatni qayta sotish yoki o‘z nomidan bergan kabi ko‘rsatish, qonunga zid kontent joylashtirish taqiqlanadi.",
        ],
      },
      {
        heading: "Mulk va ma'lumotlarning egaligi",
        body: [
          "Platformaning kodi, dizayni va belgilari KetaOne ga tegishli. Siz kiritgan biznes ma'lumotlari esa sizniki qoladi — ularni ko‘rish, tahrirlash va o‘chirish huquqi sizda.",
          "Hisob yopilganda ma'lumotlaringizni eksport qilishni so‘rashingiz mumkin; biz so‘rovni qabul qilinganandan keyin 15 ish kunida bajarishga harakat qilamiz.",
        ],
      },
      {
        heading: "Xizmatning uzluksizligi va texnik ishlar",
        body: [
          "KetaOne platformani imkon qadar uzluksiz ushlab turadi, ammo aniq vaqt foizi ko‘rinishidagi xizmat kafolatini (SLA) bermaydi. Rejalashtirilgan texnik ishlar haqida oldindan xabar berishga harakat qilamiz.",
          "Internet aloqasi, to‘lov tizimlari yoki Telegram kabi tashqi xizmatlarda nosozlik bo‘lsa, KetaOne javobgar emas.",
        ],
      },
      {
        heading: "Hisobni to‘xtatish va shartnomani yakunlash",
        body: [
          "Siz istalgan vaqtda hisobdan foydalanishni to‘xtatishingiz mumkin. KetaOne shartnomani buzish, to‘lov kechikishi yoki firibgarlik belgilari bo‘lganda xizmatni vaqtincha to‘xtatadi — avval ogohlantirish va tushuntirish imkoniyati beriladi.",
        ],
      },
      {
        heading: "Mas'uliyat chegarasi",
        body: [
          "Platforma «bor holicha» taqdim etiladi. KetaOne bizning qasddan yoki og‘ir beparvoligimiz bilan bog‘liq bo‘lmagan yo‘qotishlar, shu jumladan daromad yo‘qotishi uchun javobgar emas; umumiy javobgarlik oxirgi 3 oyda to‘langan summadan oshmaydi.",
        ],
      },
      {
        heading: "Qonunchilik va nizoni hal etish",
        body: [
          "Shartlar O‘zbekiston Respublikasi qonunlariga bo‘ysunadi. Kelishmovchilik avval yozma murojaat orqali hal etishga harakat qilinadi; bo‘lmasa, O‘zbekistondagi vakolatli sud ko‘rib chiqadi.",
        ],
      },
      {
        heading: "Shartlarning o‘zgarishi",
        body: [
          "KetaOne shartlarni yangilashi mumkin va muhim o‘zgarishlar haqida keta.one sayti orqali xabar beriladi. Yangilangan shartlar e'lon qilingandan keyin foydalanish ularni qabul qilish hisoblanadi.",
        ],
      },
    ],
  },

  kaa: {
    title: "Paydalanıw shártleri — KetaOne",
    description:
      "KetaOne platformasın paydalanıw tártibi: esap, málimleme kirgiziw, tarif hám tólemeler, tyıyımlar, juwapkerlik hám shártnamanıń juwmaqlanıwı.",
    updated: UPDATED,
    intro:
      "Bul shártler keta.one saytı hám KetaOne CRM platformasın paydalanıw tártibin belgileydi. Esap ashıw yamasa platformanı paydalanıwdı baslaw — bul shártlerdi qabıl etiw esaplanadı.",
    sections: [
      {
        heading: "Tárepler hám jas sheklemi",
        body: [
          "Shártnamanıń bir tárepi — KetaOne platformasın júritiwshi KETA.COMP, ekinshi tárepi — platformanı paydalanatuǵın fizikalıq yamasa yuridik shaxs (biznes). Platforma 18 jasnan asqan hám biznes yamasa óz iskerligi ushın juwapkershilikti ózine alatuǵın shaxslar ushın mólkerlengen.",
        ],
      },
      {
        heading: "Esap hám onıń qawipsizligi",
        body: [
          "Hár bir biznes ushın bir esap ashıladı hám onı paydalanıw tuwralı tolıq juwapkerlik esap iyesinde qaladı. Parol úshinshi shaxslarǵa bermeslik, xızmetkerlerge kerek sanatta bólek esap hám rol beriń.",
          "Esapta orınlanǵan hár bir ámel onıń iyesine tiyisli dep esaplanadı. Gúmanlı jaǵdayda daral qollap-quwatlawǵa xabar qılıń.",
        ],
      },
      {
        heading: "Úshinshi shaxslardıń málimlemelerin kirgiziw",
        body: [
          "Kliyent, bemor, xızmetker yamasa jetkerip beriwshiniń málimlemesin KetaOneǵa kirgizgende, siz bul málimlemelerdi tapsırıw nızamlı tiykarǵa iye ekenin kepilleydi: kerekli ruxsat alınǵan yamasa málimleme shártnama sheńberinde tapsırıladı.",
          "Siz kirgizgen málimlemeler ushın juwapkerlik sizde qaladı. Maxfiy tibbiy yamasa basqa názik málimlemelerdi tek olardı nızamǵa sáykes qayta islew huqıqıńız bolǵanda ǵana saqlań.",
        ],
      },
      {
        heading: "Tarifler hám tólemeler",
        body: [
          "Sınaw davirinde platforma sheklemsiz qoladı. Tarifler hám olardıń bahaları KetaOne de kórsetilgen; tólem aldın ala alynadı hám jazılıw avtomatik dawam etpeydi — dawamlastırıw ushın jańa tólem qilinadı.",
          "Tarifti ózgertiw yamasa tólemdi toqtatıw esap málimlemelerin joyıw huqıqın bermeydi. Tólenǵan múddet paydalanılǵan bolsa, qaytarıw jazba múrajaat tiykarında resimlestiriledi.",
        ],
      },
      {
        heading: "Tyıyımlar",
        body: [
          "Basqa biznes málimlemelerine kiriwge urınıw, platformanı skanerlaw yamasa avtomatlastırılǵan usıllar menen málimleme jıynaw, zıyanlı dástúr tarqatıw, jalǵan bron dúziw, xızmetti qayta satıw yamasa óz atınan bergendey kórsetiw, nızamǵa zıt kontent jaylastırıw tyıyıladı.",
        ],
      },
      {
        heading: "Mulık hám málimlemelerdiń iyeligi",
        body: [
          "Platformanıń kódi, dizaynı hám belgilari KetaOneǵa tiyisli. Siz kirgizgen biznes málimlemeleri — sizniki: olardı kóriw, ózgertiw hám joyıw huqıqı sizde.",
          "Esap jabılǵanda málimlemelerińizdi eksport etiwdi sorawıńız múmkin; múrajaat qabıl etilgennen keyin 15 jumıs kúninde orınlawǵa háreket qılamız.",
        ],
      },
      {
        heading: "Xızmettiń úzliksizligi hám texnikalıq isler",
        body: [
          "KetaOne platformanı múmkininshe úzliksiz ustırap turadı, biraq anıq waqıt úlesi túrinde xızmet kepilligin (SLA) bermeydi. Rejalastırılǵan texnikalıq isler tuwralı aldınala xabar beriwdi háreket qılamız.",
          "Internet baylanısı, tólem sistemaları yamasa Telegram kabi sırtqı xızmetlerde nosoy bolǵanda, KetaOne juwapker emes.",
        ],
      },
      {
        heading: "Esaptı toqtatıw hám shártnamanı juwmaqlaw",
        body: [
          "Siz qálegen waqıtta esaptı paydalanıwdı toqtatıwıńız múmkin. KetaOne shártnama buzılǵanda, tólem kesingen yamasa aldayshılıq belgilari bolǵanda xızmetti waqıtınsha toqtatadı — áweli esletpe hám túsindiriw múmkinshiligi beriledi.",
        ],
      },
      {
        heading: "Juwapkerlik sheklemi",
        body: [
          "Platforma bar túrinde beriledi. KetaOne bizdiń qasaqan yamasa awır beparwalıǵımız menen baylanıslı bolmaǵan joǵıtıwlar, sonday-aq dáramat joǵalıwı ushın juwapker emes; ulıwma juwapkerlik axırǵı 3 ayda tólenǵan summadan aspaydı.",
        ],
      },
      {
        heading: "Nızamshılıq hám kelispewshiliklerdi sheshiw",
        body: [
          "Shártler Ózbekstan Respublikası nızamlarına boyınadı. Kelispewshilik awelis jazba múrajaat arqalı sheshiwge háreket qılinedi; bolmasa, Ózbekstandaǵı wákallı sud kórip shıǵadı.",
        ],
      },
      {
        heading: "Shártleriń ózgeriwi",
        body: [
          "KetaOne shártlerdi jańalawı múmkin hám áhmiyetli ózgerisler tuwralı keta.one saytı arqalı xabar beriledi. Jańalangan shártler jarıya etilgennen keyin paydalanıw olardı qabıl etiw esaplanadı.",
        ],
      },
    ],
  },

  ru: {
    title: "Условия использования — KetaOne",
    description:
      "Порядок работы с платформой KetaOne: аккаунт, внесение данных, тарифы и платежи, запреты, ответственность и расторжение.",
    updated: UPDATED,
    intro:
      "Эти условия определяют порядок использования сайта keta.one и CRM-платформы KetaOne. Регистрация аккаунта или начало работы с платформой означает принятие этих условий.",
    sections: [
      {
        heading: "Стороны и возраст",
        body: [
          "Одна сторона договора — KETA.COMP, управляющий платформой KetaOne, вторая — физическое или юридическое лицо (бизнес), которое её использует. Платформа предназначена для лиц старше 18 лет, способных нести ответственность за бизнес или свою деятельность.",
        ],
      },
      {
        heading: "Аккаунт и его безопасность",
        body: [
          "На каждый бизнес открывается один аккаунт, и полную ответственность за его использование несёт владелец. Не передавайте пароль третьим лицам; выдавайте сотрудникам отдельные аккаунты и роли в нужном объёме.",
          "Любое действие, выполненное в аккаунте, считается действием его владельца. О сомнительных ситуациях сразу сообщайте в поддержку.",
        ],
      },
      {
        heading: "Внесение данных третьих лиц",
        body: [
          "Вводя в KetaOne данные клиентов, пациентов, сотрудников или поставщиков, вы гарантируете наличие правового основания для их передачи: полученного согласия либо передачи в рамках договора.",
          "Ответственность за внесённые данные остаётся на вас. Конфиденциальные медицинские и иные чувствительные данные храните только если имеете право обрабатывать их законно.",
        ],
      },
      {
        heading: "Тарифы и платежи",
        body: [
          "В пилотный период платформа доступна без ограничений. Тарифы и их цены указаны KetaOne; оплата вносится авансом, и подписка не продлевается автоматически — для продолжения требуется новый платёж.",
          "Смена тарифа или прекращение оплаты не даёт права удалять данные аккаунта. Если оплаченный период не использован, возврат оформляется по письменному обращению.",
        ],
      },
      {
        heading: "Запреты",
        body: [
          "Запрещены: попытки доступа к данным другого бизнеса, сканирование платформы и автоматический сбор данных, распространение вредоносного кода, создание фиктивных записей, перепродажа услуги или выдача себя за другой бренд, а также размещение контента, нарушающего закон.",
        ],
      },
      {
        heading: "Собственность и принадлежность данных",
        body: [
          "Код, дизайн и обозначения платформы принадлежат KetaOne. Данные вашего бизнеса, которые вы вносите, остаются вашими: вы можете их просматривать, изменять и удалять.",
          "После закрытия аккаунта можно запросить экспорт своих данных; мы постараемся выполнить запрос в течение 15 рабочих дней после его получения.",
        ],
      },
      {
        heading: "Доступность сервиса и технические работы",
        body: [
          "KetaOne поддерживает работу платформы по мере возможности, но не гарантирует уровень доступности в процентах (SLA). О плановых технических работах мы стараемся предупреждать заранее.",
          "Мы не отвечаем за сбои интернета, платёжных систем, Telegram и других внешних сервисов.",
        ],
      },
      {
        heading: "Приостановка и прекращение",
        body: [
          "Вы можете прекратить использование аккаунта в любое время. KetaOne вправе временно приостановить доступ при нарушении договора, неоплате или признаках мошенничества — сначала с предупреждением и возможностью разъяснить ситуацию.",
        ],
      },
      {
        heading: "Предел ответственности",
        body: [
          "Сервис предоставляется как есть. KetaOne не отвечает за потери, включая упущенную прибыль, если они не вызваны нашим умышленным поведением или грубой небрежностью; общая ответственность не превышает сумму, уплаченную за последние 3 месяца.",
        ],
      },
      {
        heading: "Применимое право и споры",
        body: [
          "Условия подчиняются законодательству Республики Узбекистан. Спор сначала предлагается урегулировать письменным обращением; при недостижении согласия его рассматривает компетентный суд в Узбекистане.",
        ],
      },
      {
        heading: "Изменение условий",
        body: [
          "KetaOne может обновлять условия и уведомляет о существенных изменениях через сайт keta.one. Использование платформы после публикации новой редакции означает принятие обновлённых условий.",
        ],
      },
    ],
  },

  en: {
    title: "Terms of use — KetaOne",
    description:
      "How the KetaOne platform may be used: accounts, entering data, plans and payments, prohibitions, liability and termination.",
    updated: UPDATED,
    intro:
      "These terms define how the keta.one website and the KetaOne CRM platform are used. Opening an account or starting to use the platform means you accept them.",
    sections: [
      {
        heading: "Parties and age",
        body: [
          "One party is KETA.COMP, which operates the KetaOne platform; the other is the individual or company (the business) using it. The platform is intended for people aged 18 and above who can take responsibility for a business or their own activity.",
        ],
      },
      {
        heading: "Your account and its security",
        body: [
          "One account is opened per business, and the account owner stays fully responsible for its use. Do not share your password; give staff their own accounts and the roles they actually need.",
          "Any action performed in an account is treated as the owner action. Report anything suspicious to support immediately.",
        ],
      },
      {
        heading: "Entering other people data",
        body: [
          "When you enter customer, patient, staff or supplier data into KetaOne, you confirm there is a lawful basis for handing it over: consent was obtained or the data is shared under a contract.",
          "Responsibility for the data you enter remains with you. Keep sensitive or medical data only where you are entitled to process it.",
        ],
      },
      {
        heading: "Plans and payments",
        body: [
          "During the pilot period the platform is available without limits. Plans and prices are published by KetaOne; payment is collected in advance and the subscription does not renew automatically — continuing requires a new payment.",
          "Changing a plan or stopping payment does not give the right to delete account data. If a paid period went unused, a refund is processed on a written request.",
        ],
      },
      {
        heading: "Prohibitions",
        body: [
          "Not allowed: attempting to reach another business data, scanning the platform or automated data harvesting, spreading malicious code, creating fake bookings, reselling the service or offering it under another brand, and publishing content that breaks the law.",
        ],
      },
      {
        heading: "Ownership of the platform and of your data",
        body: [
          "The platform code, design and marks belong to KetaOne. The business data you enter remains yours: you may view, edit and delete it.",
          "After an account is closed you can request an export of your data, and we will aim to fulfil the request within 15 working days of receiving it.",
        ],
      },
      {
        heading: "Availability and maintenance",
        body: [
          "KetaOne keeps the platform running as reliably as it can but does not promise a percentage availability level (SLA). Planned maintenance is announced in advance where possible.",
          "We are not liable for failures of internet access, payment systems, Telegram or other external services.",
        ],
      },
      {
        heading: "Suspension and termination",
        body: [
          "You may stop using the account at any time. KetaOne may temporarily suspend access for breach of these terms, missed payment or signs of fraud, after a warning and a chance to explain.",
        ],
      },
      {
        heading: "Limit of liability",
        body: [
          "The service is provided as is. KetaOne is not liable for losses, including lost profit, unless caused by our wilful misconduct or gross negligence; total liability does not exceed the amount paid during the last three months.",
        ],
      },
      {
        heading: "Governing law and disputes",
        body: [
          "These terms follow the law of the Republic of Uzbekistan. Disputes are first addressed through a written request; if no agreement is reached, a competent court in Uzbekistan decides.",
        ],
      },
      {
        heading: "Changes to these terms",
        body: [
          "KetaOne may update the terms and announces material changes through the keta.one website. Using the platform after publication means accepting the updated terms.",
        ],
      },
    ],
  },
};

const COOKIES: Record<Lang, LegalDoc> = {
  uz: {
    title: "Cookie siyosati — KetaOne",
    description:
      "keta.one qanday cookie va localStorage ma'lumotlarini ishlatadi, ular nima uchun kerak va qanday o‘chiriladi.",
    updated: UPDATED,
    intro:
      "Ushbu sahifa keta.one sayti va KetaOne platformasi brauzeringizga nima yozishini, nega yozishini va buni qanday boshqarish mumkinligini tushuntiradi.",
    sections: [
      {
        heading: "Cookie nima",
        body: [
          "Cookie — sayt brauzerga yozib qoldiradigan kichik fayl. Brauzer keyingi tashriflarda uni qayta yuboradi, shunda sayt sizni tanib turadi va sozlamalaringizni eslaydi. Shu fayllar orqali biz siz haqingizda xulasa chiqarmaymiz.",
        ],
      },
      {
        heading: "Ishlatiladigan cookie va local saqlamalar",
        body: [
          "ketaone-lang — tanlangan til (uz, kaa, ru, en). Bir yilga saqlanadi va qoraqalpoqcha, ruscha yoki inglizcha sahifani qayta-qayta so‘ramaslik uchun kerak. Xuddi shu kalit localStorage’da ham turadi.",
          "Sessiya va autentifikatsiya cookie’lari — kirganingizni eslab turadi va havolalaringizni begona odamdan himoyalaydi. Ular HttpOnly va SameSite belgilari bilan yuboriladi, ya’ni brauzer dasturlari va tashqi sahifalar ularga kira olmaydi.",
          "Tanlanma (state) saqlamalar — brauzeringizda qoladigan so‘nggi tanlovlaringiz (masalan, til).",
        ],
      },
      {
        heading: "Majburiy cookie’lar",
        body: [
          "Kirish, biznes ma'lumotlarini ko‘rish va bron qilish uchun sessiya cookie’lari shart. Ulari o‘chirib qo‘ysangiz, platforma ishlamaydi — bu funksiya talabi, tanlov emas.",
        ],
      },
      {
        heading: "Analitik cookie’lar",
        body: [
          "Sahifa qancha odam ko‘rayotganini o‘lchash uchun tahlil vositalari (Google Analytics 4 yoki Google Tag Manager) qo‘shilishi mumkin. Bunday vositalar yoqilmaganida hech qanday tahlil cookie’si yozilmaydi — ular faqat tegishli sozlamalar kiritilganda va shu sahifada e'lon qilingandan keyin ishlaydi.",
          "Tahlil yoqilsa, u ma'lumotlar faqat sayt va xizmatlardan foydalanishni tushunish uchun ishlatiladi va shaxsingizni aniqlashga qaratilmaydi.",
        ],
      },
      {
        heading: "Uchinchi tomon sahifalari",
        body: [
          "Google orqali kirishda brauzer Google cookie’larini ishlatadi — ular Google shartlariga bo‘ysunadi. Telegram orqali kirishda Telegram’ning identifikatsiya vositalari ishlatiladi.",
        ],
      },
      {
        heading: "Cooki’larni boshqarish",
        body: [
          "Brauzer sozlamalarida cookie’larni o‘chirish yoki sayt bo‘yicha taqiqlash mumkin (Chrome, Firefox, Safari, Edge da Maxfiylik bo‘limi). Til cookie’sini o‘chirsangiz, sahifa tili standart holatga qaytadi.",
          "Hisobdan chiqish sessiya cookie’sini o‘chiradi — bu eng tez yo‘l.",
        ],
      },
      {
        heading: "Savollar",
        body: [
          "Cookie siyosati bo‘yicha savollar uchun: keta.comp.dev@gmail.com. Ushbu sahifa amaldagi holatga mos yuritiladi va o‘zgarishlar shu yerda e'lon qilinadi.",
        ],
      },
    ],
  },

  kaa: {
    title: "Cookie siyosatı — KetaOne",
    description:
      "keta.one qanday cookie hám localStorage málimlemelerin paydalanadı, ne ushın kerek hám qalay joyıladı.",
    updated: UPDATED,
    intro:
      "Bul bet keta.one saytı hám KetaOne platforması brauzeringizge ne jazıwın, ne ushın jazıwın hám bunı qalay baslaw múmkinligin túsindiredi.",
    sections: [
      {
        heading: "Cookie degen ne",
        body: [
          "Cookie — saytıń brauzerge jazıp qalatın kishi faylı. Brauzer keyingi keliwlerde onı qayta jiberedi, sol arqalı sayt sizińizdi tanıydı hám sazlamalarıńızdı esleydi. Bul fayllar arqalı biz siz tuwralı xulasa shıqarmaymız.",
        ],
      },
      {
        heading: "Paydalanılatuǵın cookie hám jerge saqlamalar",
        body: [
          "ketaone-lang — tańlanǵan til (uz, kaa, ru, en). Bir jılǵa saqlanadı hám qaraqalpaqsha, orıs yamasa inglis betin hár seferde qaytadan tańlamaw ushın kerek. Bul kalit localStorage’da da turadı.",
          "Sessiya hám autentifikatsiya cookie’leri — kiriwinińizdi eslep turadı hám siltemelerińizdi begona adamnan qorǵaydı. Olár HttpOnly hám SameSite belgileri menen jiberiledi, ya'ni brauzer dástúrleri hám sırtqı betler olarǵa kira almaydı.",
          "Brauzerde qalatuǵın sońǵı tańlawlarıńız (máseleń, til) saqlanadı.",
        ],
      },
      {
        heading: "Májburiy cookie’ler",
        body: [
          "Kiriw, biznes málimlemelerin kóriw hám bron qılıw ushın sessiya cookie’leri kerek. Olardı joyıp qoysañız, platforma islemeydi — bul funksiya talabı, tańlaw emes.",
        ],
      },
      {
        heading: "Analitika cookie’leri",
        body: [
          "Betti qansha adam kórip atırǵanın ólshew ushın taldaw ásbapları (Google Analytics 4 yamasa Google Tag Manager) qosılıwı múmkin. Bunday ásbaplar qosılmasa,eshqanday taldaw cookie’si jazılmaydı — olár tek kerekli sazlaw kirgizilǵanda hám bul bette jarıya etilgennen keyin isleydi.",
          "Taldaw qosılǵanda, málimlemeler tek sayt hám xızmetlerdi paydalanıwdı túsiniw ushın paydalanıladı hám sizdiń shańızıǵızdı anıqlawǵa baǵdarlanbaydı.",
        ],
      },
      {
        heading: "Úshinshi táreple betler",
        body: [
          "Google arqalı kiriwde brauzer Google cookie’lerin paydalanadı — olár Google shártlerine boyınadı. Telegram arqalı kiriwde Telegram tanıqlastırıw ásbapları qollanıladı.",
        ],
      },
      {
        heading: "Cookie’lerdi basıw",
        body: [
          "Brauzer sazlamalarında cookie’lerdi joyıw yamasa sayt boyınsha tyıyıw múmkin (Chrome, Firefox, Safari, Edge de Qáwipsizlik bólimi). Til cookie’sin joysańız, bet tili standart halatqa qaytadı.",
          "Esaptan shıǵıw sessiya cookie’sin joyadı — bul eń tez jol.",
        ],
      },
      {
        heading: "Sorawlar",
        body: [
          "Cookie siyosatı boyınsha sorawlar ushın: keta.comp.dev@gmail.com. Bul bet ámeldegi halatǵa sáykes júritiledi hám ózgerisler bul jerde jarıya etiledi.",
        ],
      },
    ],
  },

  ru: {
    title: "Политика cookie — KetaOne",
    description:
      "Какие cookie и записи localStorage использует keta.one, зачем они нужны и как их удалить.",
    updated: UPDATED,
    intro:
      "Эта страница объясняет, что сайт keta.one и платформа KetaOne записывают в ваш браузер, зачем это нужно и как этим управлять.",
    sections: [
      {
        heading: "Что такое cookie",
        body: [
          "Cookie — небольшой файл, который сайт сохраняет в браузере. При следующих посещениях браузер отправляет его обратно, поэтому сайт вас узнаёт и помнит ваши настройки. Мы не делаем выводов о вас через эти файлы.",
        ],
      },
      {
        heading: "Используемые cookie и локальные записи",
        body: [
          "ketaone-lang — выбранный язык (uz, kaa, ru, en). Хранится год и нужен, чтобы не просить язык при каждом открытии страницы. Тот же ключ дублируется в localStorage.",
          "Cookie сессии и аутентификации — помнят, что вы вошли, и защищают ваши ссылки от чужого доступа. Они передаются с флагами HttpOnly и SameSite, поэтому скрипты и внешние страницы к ним не имеют доступа.",
          "В браузере также сохраняются ваши последние выборы (например, язык).",
        ],
      },
      {
        heading: "Обязательные cookie",
        body: [
          "Для входа, просмотра данных бизнеса и записи на приём cookie сессии необходимы. Если их отключить, платформа работать не будет — это техническое требование, а не наш выбор.",
        ],
      },
      {
        heading: "Аналитические cookie",
        body: [
          "Для измерения посещаемости могут подключаться инструменты аналитики (Google Analytics 4 или Google Tag Manager). Пока такой инструмент не включён, аналитические cookie не записываются — они появятся только после включения настройки и объявления на этой странице.",
          "Если аналитика включена, её данные служат только для понимания того, как пользуются сайтом и сервисами, и не направлены на идентификацию вас.",
        ],
      },
      {
        heading: "Сторонние страницы",
        body: [
          "При входе через Google браузер использует cookie Google — они подчиняются условиям Google. При входе через Telegram применяются средства идентификации Telegram.",
        ],
      },
      {
        heading: "Как управлять cookie",
        body: [
          "Удалить cookie или запретить их для конкретного сайта можно в настройках браузера (раздел «Конфиденциальность» в Chrome, Firefox, Safari, Edge). Если удалить cookie с языком, язык страницы вернётся к стандартному.",
          "Выход из аккаунта удаляет cookie сессии — это самый быстрый способ.",
        ],
      },
      {
        heading: "Вопросы",
        body: [
          "Вопросы по политике cookie: keta.comp.dev@gmail.com. Страница ведётся в соответствии с фактическим состоянием платформы, изменения публикуются здесь.",
        ],
      },
    ],
  },

  en: {
    title: "Cookie policy — KetaOne",
    description:
      "Which cookies and localStorage entries keta.one uses, why they are needed and how to remove them.",
    updated: UPDATED,
    intro:
      "This page explains what keta.one and the KetaOne platform write into your browser, why it is needed and how you can control it.",
    sections: [
      {
        heading: "What a cookie is",
        body: [
          "A cookie is a small file a site stores in your browser. On later visits the browser sends it back, so the site recognises you and remembers your settings. We do not draw conclusions about you from these files.",
        ],
      },
      {
        heading: "Cookies and local storage we use",
        body: [
          "ketaone-lang — the language you chose (uz, kaa, ru, en). It is kept for a year so the page does not ask again each time; the same value is also stored in localStorage.",
          "Session and authentication cookies — they remember that you are signed in and protect your links from other people. They are sent with HttpOnly and SameSite flags, so scripts and external pages cannot read them.",
          "Your last choices in the browser, such as the selected language, are stored locally as well.",
        ],
      },
      {
        heading: "Strictly necessary cookies",
        body: [
          "Signing in, viewing business data and booking an appointment all require the session cookie. Block it and the platform cannot work — this is a technical requirement, not a choice.",
        ],
      },
      {
        heading: "Analytics cookies",
        body: [
          "Measurement tools (Google Analytics 4 or Google Tag Manager) may be added to count page visits. While no such tool is enabled, no analytics cookie is written — they appear only after the setting is enabled and announced on this page.",
          "If analytics is enabled, its data is used only to understand how the site and services are used, not to identify you.",
        ],
      },
      {
        heading: "Third-party pages",
        body: [
          "Signing in with Google makes the browser use Google cookies, which follow Google terms. Signing in with Telegram uses Telegram identification tools.",
        ],
      },
      {
        heading: "Controlling cookies",
        body: [
          "You can delete cookies or block them per site in your browser settings (the Privacy section of Chrome, Firefox, Safari or Edge). Deleting the language cookie returns the page language to its default.",
          "Signing out removes the session cookie — the quickest option.",
        ],
      },
      {
        heading: "Questions",
        body: [
          "Questions about this cookie policy: keta.comp.dev@gmail.com. The page is kept in line with how the platform actually works, and changes are published here.",
        ],
      },
    ],
  },
};

const DOCS: Record<LegalKind, Record<Lang, LegalDoc>> = {
  privacy: PRIVACY,
  terms: TERMS,
  cookies: COOKIES,
};

/** Hujjatning aktiv tildagi matni; tillar soni kemsa, o‘zbekcha asl nusxa qoladi. */
export function legalDoc(kind: LegalKind, lang: Lang = getLang()): LegalDoc {
  return DOCS[kind][lang] ?? DOCS[kind].uz;
}
