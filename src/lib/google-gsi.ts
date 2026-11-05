/**
 * Google Identity Services — brauzer tomonidagi yagona qatlam.
 *
 * Bu fayl Google'dan ID token oladi va uni server funksiyamizga beradi;
 * token'ni tekshirishni Neon Auth bajaradi. Shuning uchun bu yerda client
 * secret ISHLATILMAYDI — faqat ommaviy Client ID.
 *
 * Nonce: token shu sahifa so'raganini tasdiqlovchi bir martalik chalkashlik.
 * Google uni token'ning ichiga yozadi, biz esa serverga yuboramiz — Neon Auth
 * ikkalasini solishtiradi.
 */

const GIS_SRC = "https://accounts.google.com/gsi/client";

export type GoogleIdTokenResponse = {
  credential?: string;
};

type GoogleIdConfiguration = {
  client_id: string;
  nonce: string;
  auto_select: false;
  callback: (response: GoogleIdTokenResponse) => void;
};

type GoogleButtonOptions = {
  theme: "outline";
  size: "large";
  shape: "pill";
  text: "signin_with" | "signup_with";
  locale: string;
  width: number;
};

type GoogleIdApi = {
  initialize: (config: GoogleIdConfiguration) => void;
  renderButton: (parent: HTMLElement, options: GoogleButtonOptions) => void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleIdApi } };
  }
}

let apiPromise: Promise<GoogleIdApi> | null = null;

/** Google skripti bir marta yuklanadi; takror chaqiruvlar shu so'rovga ulanadi. */
export function loadGoogleIdApi(): Promise<GoogleIdApi> {
  const existing = window.google?.accounts?.id;
  if (existing) return Promise.resolve(existing);
  if (apiPromise) return apiPromise;

  apiPromise = new Promise<GoogleIdApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.onload = () => {
      const api = window.google?.accounts?.id;
      if (api) resolve(api);
      else reject(new Error("Google bilan kirish tayyor bo'lmadi — qayta urinib ko'ring."));
    };
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error("Google bilan kirish yuklanmadi — internet aloqasini tekshiring."));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

const NONCE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function nonceChar(value: number): string {
  return NONCE_CHARS[value & 63] ?? "A";
}

/** 24 tasodifiy bayt → base64url: belgilari [A-Za-z0-9_-], uzunligi 32. */
export function newGoogleNonce(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let out = "";
  // Har 3 bayt (24 bit) 4 ta 6 belgili blokka bo'linadi; baytlar soni 3 ga bo'linadi.
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index] ?? 0;
    const b = bytes[index + 1] ?? 0;
    const c = bytes[index + 2] ?? 0;
    const triple = ((a << 16) | (b << 8) | c) >>> 0;
    out +=
      nonceChar(triple >>> 18) +
      nonceChar(triple >>> 12) +
      nonceChar(triple >>> 6) +
      nonceChar(triple);
  }
  return out;
}

export function initializeGoogleId(
  api: GoogleIdApi,
  input: {
    clientId: string;
    nonce: string;
    onCredential: (response: GoogleIdTokenResponse) => void;
  },
): void {
  api.initialize({
    client_id: input.clientId,
    nonce: input.nonce,
    auto_select: false,
    callback: input.onCredential,
  });
}

export function renderGoogleIdButton(
  api: GoogleIdApi,
  parent: HTMLElement,
  input: { text: "signin_with" | "signup_with"; locale: string; width: number },
): void {
  api.renderButton(parent, {
    theme: "outline",
    size: "large",
    shape: "pill",
    text: input.text,
    locale: input.locale,
    width: input.width,
  });
}
