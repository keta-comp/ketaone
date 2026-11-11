// @ts-nocheck
import { describe, expect, test } from "bun:test";

import { getLang } from "@/lib/i18n";
import { requestLang, runWithRequestLang } from "@/lib/request-lang.server";

const restore = getLang();

function request(path: string, cookie?: string): Request {
  return new Request(`https://keta.one${path}`, cookie ? { headers: { cookie } } : undefined);
}

describe("ommaviy sahifalar serverda qoraqalpoqcha quriladi", () => {
  test("bosh sahifa va bron havolasi — kaa", () => {
    expect(requestLang(request("/"))).toBe("kaa");
    expect(requestLang(request("/b/nur-salon"))).toBe("kaa");
  });

  test("narx sahifasi ham ommaviy — landing bilan bir tilda", () => {
    expect(requestLang(request("/pricing"))).toBe("kaa");
    expect(requestLang(request("/pricing?soha=oquv&davri=year"))).toBe("kaa");
    expect(requestLang(request("/pricing", "ketaone-lang=uz"))).toBe("uz");
  });

  test("kabinet va auth avvalgidek o'zbekcha", () => {
    expect(requestLang(request("/dashboard"))).toBe("uz");
    expect(requestLang(request("/auth?mode=login"))).toBe("uz");
    expect(requestLang(request("/api/public/telegram/webhook"))).toBe("uz");
  });

  test("foydalanuvchi tanlovi (cookie) yo'l nominalidan ustun", () => {
    expect(requestLang(request("/", "ketaone-lang=uz"))).toBe("uz");
    expect(requestLang(request("/b/nur-salon", "theme=dark; ketaone-lang=ru"))).toBe("ru");
    expect(requestLang(request("/", "ketaone-lang=KAA"))).toBe("kaa");
    expect(requestLang(request("/dashboard", "ketaone-lang=de"))).toBe("uz");
  });

  test("?lang= so'rov parametri ham ishlaydi", () => {
    expect(requestLang(request("/?lang=en"))).toBe("en");
    expect(requestLang(request("/dashboard?lang=kaa"))).toBe("kaa");
    expect(requestLang(request("/?lang=de"))).toBe("kaa");
  });
});

describe("ikki so'rov tilining aralashmasligi", () => {
  test("har bir SSR o'z tili ichida quriladi", async () => {
    const results = await Promise.all([
      runWithRequestLang(request("/"), async () => {
        await Promise.resolve();
        return getLang();
      }),
      runWithRequestLang(request("/dashboard"), async () => {
        await Promise.resolve();
        return getLang();
      }),
    ]);
    expect(results).toEqual(["kaa", "uz"]);
  });

  test("so'rov tugagach til eski holiga qaytadi", () => {
    expect(runWithRequestLang(request("/"), () => getLang())).toBe("kaa");
    expect(getLang()).toBe(restore);
  });
});
