import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Mic, MicOff, RotateCcw, Volume2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { AssistantBookingCard } from "@/components/app/AssistantBookingCard";
import type { BookingProposal } from "@/lib/assistant-booking";
import { askVoiceAssistant, getVoiceState, speakVoiceAnswer } from "@/lib/voice.functions";
import {
  BROWSER_STT_EMPTY,
  BROWSER_STT_MAX_SECONDS,
  browserSttSupported,
  startBrowserSpeech,
  type BrowserSpeechHandle,
} from "@/lib/voice-stt-browser";
import {
  RECORD_MAX_SECONDS,
  VoiceRecorder,
  micErrorMessage,
  micSupported,
} from "@/lib/voice-recorder";
import { playBase64Audio, speakInBrowser, stopSpeaking } from "@/lib/voice-speak";
import { useLang, t } from "@/lib/i18n";
import { ASK_DEADLINE_MS, withDeadline } from "@/lib/request-deadline";
import { friendlyError } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";

type Phase = "idle" | "listening" | "thinking" | "answered";

interface VoiceTurn {
  question: string;
  answer: string;
  audio: string | null;
  audioType: string;
  /** Model qabul taklifini tuzsa — kartochka shu yerda chiqadi (yozilmagan holat). */
  proposal: BookingProposal | null;
}

export type { VoiceTurn };

/**
 * Bir bosishda ishlaydigan ovozli yordamchi: bosasan → gapirasen → tugatasan
 * → javob matn va ovozda chiqadi. Qabulxonadagi odam ham, yosh kattalar ham
 * biror narsa o'qib o'rganmasligi uchun ekranda bitta katta tugma qoladi.
 *
 * `browserStt` — tanib olishni brauzerning o'zi qiladi (Web Speech API). Bu
 * yo'l STT kalitisiz ham ishlaydi va serverga audio yuborilmaydi, shuning
 * uchun kalit sozlanmagan Android/Chrome qurilmalarida mikrofon ochiq qoladi.
 */
function useVoiceAsk(onTurn?: (turn: VoiceTurn) => void, browserStt = false) {
  const ask = useServerFn(askVoiceAssistant);
  const speak = useServerFn(speakVoiceAnswer);
  const lang = useLang();
  const recorder = useRef<VoiceRecorder | null>(null);
  const speech = useRef<BrowserSpeechHandle | null>(null);
  const speechStartedAt = useRef(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [waited, setWaited] = useState(0);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const [turn, setTurn] = useState<VoiceTurn | null>(null);

  useEffect(() => {
    const tick = setInterval(() => {
      if (speech.current) {
        setSeconds(Math.round((Date.now() - speechStartedAt.current) / 1000));
        return;
      }
      if (recorder.current?.listening) setSeconds(recorder.current.seconds());
    }, 500);
    return () => clearInterval(tick);
  }, []);

  // «Jimgina» kutish — eng yoqimsiz holat: soniyalar ko'rinmasa odam tugmani
  // qayta bosadi, so'rovlar ustma-ust tushadi.
  useEffect(() => {
    if (phase !== "thinking") return;
    const started = Date.now();
    setWaited(0);
    const tick = setInterval(() => setWaited(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(tick);
  }, [phase]);

  useEffect(
    () => () => {
      speech.current?.cancel();
      speech.current = null;
      recorder.current?.cancel();
      recorder.current = null;
      stopSpeaking();
    },
    [],
  );

  /**
   * Javob ko'rsatilgandan keyin ovoz yuboriladi. Audio kechiksa yoki umuman
   * kelmasa matn shu yo'lda qoladi — brauzerning o'zi o'qib beradi.
   */
  const attachAudio = useCallback(
    async (answer: string) => {
      try {
        const spoken = await speak({ data: { answer, lang } });
        if (!spoken.audio) {
          speakInBrowser(answer, lang);
          return;
        }
        setTurn((prev) =>
          prev && prev.answer === answer
            ? { ...prev, audio: spoken.audio, audioType: spoken.audioType }
            : prev,
        );
        await playBase64Audio(spoken.audio, spoken.audioType);
      } catch {
        speakInBrowser(answer, lang);
      }
    },
    [lang, speak],
  );

  const submit = useCallback(
    async (payload: { audio?: string; transcript?: string }) => {
      const startedAt = Date.now();
      try {
        const result = await withDeadline(
          ASK_DEADLINE_MS,
          ask({ data: { ...payload, lang } }),
          t("Javob kech keldi — qayta urinib ko‘ring."),
        );
        const next: VoiceTurn = { ...result, audio: null, audioType: "" };
        setTurn(next);
        setPhase("answered");
        onTurn?.(next);
        console.log(`[voice] ${payload.audio ? "audio" : "matn"} ${Date.now() - startedAt}ms`);
        void attachAudio(next.answer);
      } catch (caught) {
        setError(friendlyError(caught, t("Javobni olishning iloji bo‘lmadi.")));
        setPhase("idle");
      }
    },
    [ask, attachAudio, lang, onTurn],
  );

  const stopAndAsk = useCallback(async () => {
    const handle = speech.current;
    if (handle) {
      speech.current = null;
      setPhase("thinking");
      setInterim("");
      handle.stop();
      const outcome = await handle.result;
      const text = outcome.text.trim();
      if (text.length < 2) {
        setError(outcome.error || t(BROWSER_STT_EMPTY));
        setPhase("idle");
        return;
      }
      await submit({ transcript: text });
      return;
    }
    const current = recorder.current;
    recorder.current = null;
    if (!current) return;
    setPhase("thinking");
    let clip;
    try {
      clip = await current.stop();
    } catch (caught) {
      setError(micErrorMessage(caught));
      setPhase("idle");
      return;
    }
    if (!clip) {
      setError(t("Yozuv bo‘sh chiqdi. Qayta urinib ko‘ring."));
      setPhase("idle");
      return;
    }
    await submit({ audio: clip.base64 });
  }, [submit]);

  const start = useCallback(async () => {
    stopSpeaking();
    // Oldingi yozuv qolib ketsa mikrofon band bo'ladi (`NotReadableError`) va
    // telefon qizil nuqtani o'chirmaydi — har bosishda avval tozalanadi.
    speech.current?.cancel();
    speech.current = null;
    recorder.current?.cancel();
    recorder.current = null;
    setError("");
    setTurn(null);
    setSeconds(0);
    setWaited(0);
    setInterim("");
    if (browserStt) {
      const handle = startBrowserSpeech({
        lang,
        maxSeconds: BROWSER_STT_MAX_SECONDS,
        onInterim: setInterim,
      });
      if (!handle) {
        setPhase("idle");
        setError(t("Bu brauzer ovozni o'zi tanib ololmaydi."));
        return;
      }
      speech.current = handle;
      speechStartedAt.current = Date.now();
      setPhase("listening");
      return;
    }
    const instance = new VoiceRecorder();
    instance.onLevel = setLevel;
    instance.onAutoStop = () => void stopAndAsk();
    recorder.current = instance;
    try {
      await instance.start();
      setPhase("listening");
    } catch (caught) {
      recorder.current = null;
      setPhase("idle");
      setError(micErrorMessage(caught));
    }
  }, [browserStt, lang, stopAndAsk]);

  const reset = useCallback(() => {
    speech.current?.cancel();
    speech.current = null;
    recorder.current?.cancel();
    recorder.current = null;
    stopSpeaking();
    setPhase("idle");
    setTurn(null);
    setError("");
    setSeconds(0);
    setWaited(0);
    setLevel(0);
    setInterim("");
  }, []);

  const replay = useCallback(() => {
    if (!turn) return;
    if (turn.audio) void playBase64Audio(turn.audio, turn.audioType);
    else speakInBrowser(turn.answer, lang);
  }, [lang, turn]);

  return { phase, level, seconds, waited, interim, error, turn, start, stopAndAsk, reset, replay };
}

/**
 * Qaysi ovoz yo'li shu qurilmada bor — faqat mountdan keyin aniqlanadi.
 * HTML'da `window` yo'q, shuning uchun birinchi renderda tugma chiqmasligi
 * kerak: aks holda SSR va gidratatsiya matni bir-biriga to'g'ri kelmaydi.
 */
function useVoicePaths(sttConfigured: boolean) {
  const [paths, setPaths] = useState({ serverStt: false, freeStt: false });
  useEffect(() => {
    setPaths({ serverStt: sttConfigured && micSupported(), freeStt: browserSttSupported() });
  }, [sttConfigured]);
  return paths;
}

/** Pastki chapdagi katta mikrofon — «+ Yangi» tugmasi o'ngda turadi. */
export function VoiceAsk() {
  const [open, setOpen] = useState(false);
  const fetchState = useServerFn(getVoiceState);
  const { data } = useQuery({ queryKey: ["voice-state"], queryFn: () => fetchState() });
  // Kalit bo'lmasa — brauzerning tekin yo'liga o'tamiz. Ikkalasi ham bo'lmasa
  // tugma ko'rinmaydi: ishlamaydigan tugma chalkashtiradi.
  const { serverStt, freeStt } = useVoicePaths(Boolean(data?.stt));
  const useBrowser = freeStt && !serverStt;
  const { phase, level, seconds, waited, interim, error, turn, start, stopAndAsk, reset, replay } =
    useVoiceAsk(undefined, useBrowser);
  const available = serverStt || freeStt;
  const listening = phase === "listening";
  const thinking = phase === "thinking";
  const maxSeconds = useBrowser ? BROWSER_STT_MAX_SECONDS : RECORD_MAX_SECONDS;
  const [dismissed, setDismissed] = useState(false);

  // Har yangi javobda kartochka yana ko'rinadi — oldingi bekur qilish yangi
  // taklifni yashirmasin.
  useEffect(() => {
    setDismissed(false);
  }, [turn]);

  // Panel yopilganda mikrofon ham, ovoz ham bosh qolishi kerak.
  useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  if (!available) return null;

  return (
    <>
      <Button
        type="button"
        size="icon"
        aria-label={t("Ovoz bilan so‘rash")}
        onClick={() => {
          setOpen(true);
          void start();
        }}
        className={cn(
          "clay-raised fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-40 size-16 rounded-full bg-primary text-primary-foreground shadow-lg",
          "lg:bottom-8 lg:left-auto lg:right-8",
        )}
      >
        <Mic className="size-7" />
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="bottom"
          className="flex max-h-[88vh] flex-col gap-0 overflow-y-auto rounded-t-3xl px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4"
        >
          <SheetTitle className="text-center font-display text-lg">{t("AI yordamchi")}</SheetTitle>
          <SheetDescription className="sr-only">{t("Savolni ovoz bilan bering")}</SheetDescription>

          <div className="mt-5 flex flex-1 flex-col items-center justify-center gap-5 text-center">
            <button
              type="button"
              onClick={() => (listening ? void stopAndAsk() : void start())}
              disabled={thinking}
              aria-label={listening ? t("Yozishni tugatish") : t("Gapirishni boshlash")}
              className={cn(
                "grid size-28 place-items-center rounded-full transition-transform",
                listening
                  ? "scale-105 bg-primary text-primary-foreground"
                  : "clay-raised bg-card text-foreground",
                thinking && "opacity-60",
              )}
            >
              {thinking ? (
                <Loader2 className="size-10 animate-spin" />
              ) : listening ? (
                useBrowser ? (
                  <Mic className="size-10 animate-pulse text-primary-foreground" />
                ) : (
                  <span className="flex items-end gap-1" aria-hidden>
                    {[0.35, 0.7, 1, 0.7, 0.35].map((factor, index) => (
                      <span
                        key={index}
                        className="w-1.5 rounded-full bg-primary-foreground transition-all duration-100"
                        style={{ height: `${Math.max(8, factor * (level || 0.15) * 48)}px` }}
                      />
                    ))}
                  </span>
                )
              ) : (
                <Mic className="size-10" />
              )}
            </button>

            <p className="font-display text-base text-foreground">
              {thinking
                ? `${t("Tahlil qilinmoqda…")} ${waited ? `${waited}s` : ""}`.trim()
                : listening
                  ? t("Tinglayapman — gapiring, keyin tugmani bosing")
                  : t("Mikrofonni bosib, savol bering")}
            </p>
            {listening ? (
              <p className="text-sm text-muted-foreground">
                {seconds}s / {maxSeconds}s
              </p>
            ) : null}
            {/* Brauzer tanib olganda so'zlar darrov ko'rinadi — xato eshitilsa
                «to'xtat»dan oldin odam o'zi payqaydi. */}
            {listening && interim ? (
              <p className="clay-inset w-full rounded-2xl p-3 text-left text-sm text-foreground">
                {interim}
              </p>
            ) : null}

            {error ? (
              <div className="clay-inset w-full space-y-3 rounded-2xl p-4 text-left">
                <p className="flex items-start gap-2 text-sm">
                  <MicOff className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <span>{error}</span>
                </p>
                <Button variant="outline" size="sm" onClick={() => void start()}>
                  <RotateCcw className="size-4" /> {t("Qayta urinish")}
                </Button>
              </div>
            ) : null}

            {turn ? (
              <div className="w-full space-y-3 text-left">
                <p className="text-xs text-muted-foreground">{turn.question}</p>
                <div className="clay-inset whitespace-pre-wrap rounded-2xl p-4 font-display text-lg leading-relaxed">
                  {turn.answer}
                </div>
                {/* Yozuv hali qilinmagan: odam «Tasdiqlash»ni bosgandagina yoziladi. */}
                {turn.proposal && !dismissed ? (
                  <AssistantBookingCard
                    proposal={turn.proposal}
                    onDone={() => setDismissed(true)}
                  />
                ) : null}
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={replay}>
                    <Volume2 className="size-4" /> {t("Qayta eshitish")}
                  </Button>
                  <Button size="sm" onClick={() => void start()}>
                    <Mic className="size-4" /> {t("Yana so‘rash")}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * Matnli suhbatdagi kichik mikrofon: yozuv tayyor bo'lishi bilan savol
 * suhbatga qo'shiladi va javob ostida chiqadi.
 */
export function VoiceMicButton({
  onTurn,
  disabled,
}: {
  onTurn: (turn: VoiceTurn) => void;
  disabled?: boolean | undefined;
}) {
  const fetchState = useServerFn(getVoiceState);
  const { data } = useQuery({ queryKey: ["voice-state"], queryFn: () => fetchState() });
  const { serverStt, freeStt } = useVoicePaths(Boolean(data?.stt));
  const useBrowser = freeStt && !serverStt;
  const { phase, error, start, stopAndAsk } = useVoiceAsk(onTurn, useBrowser);
  const listening = phase === "listening";
  const thinking = phase === "thinking";

  useEffect(() => {
    if (error) toast.error(error);
  }, [error]);

  if (!serverStt && !freeStt) return null;

  return (
    <Button
      type="button"
      size="icon"
      variant={listening ? "default" : "outline"}
      disabled={disabled || thinking}
      aria-label={listening ? t("Yozishni tugatish") : t("Ovoz bilan yuborish")}
      onClick={() => (listening ? void stopAndAsk() : void start())}
      className={cn(listening && "animate-pulse")}
    >
      {thinking ? <Loader2 className="size-4 animate-spin" /> : <Mic className="size-4" />}
    </Button>
  );
}
