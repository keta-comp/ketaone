/**
 * Mikrofondan yozib olish (brauzer).
 *
 * Foydalanuvchi — qabulxonadagi odam yoki egalik qiluvchi, shuning uchun bitta
 * tugma: bosiladi, gapiriladi, tugadi. Yozuv avtomatik to'xtaydi, chunki
 * «to'xtatish»ni unutish — eng ko'p uchraydigan xato.
 *
 * Sof funksiyalar (mime tanlash, clamp, xato matni) test qilinadi; sinfga
 * kiruvchi MediaRecorder brauzerdagina bor.
 */

/** Shundan keyin yozuv o'zi to'xtaydi — STT chegarasi bilan bir xil. */
export const RECORD_MAX_SECONDS = 60;
/** Telegram va brauzer yozuvi shu hajmdan oshsa serverga yuborilmaydi. */
export const RECORD_MAX_BYTES = 1024 * 1024;

const PREFERRED_MIMES = [
  "audio/webm;codecs=opus",
  "audio/ogg;codecs=opus",
  "audio/mp4",
  "audio/mpeg",
];

/** Brauzer qaysi formatni yozishini o'zi aytadi — birinchi mos kelgani olinadi. */
export function pickRecorderMime(
  isSupported: (mime: string) => boolean = (mime) =>
    typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime),
): string {
  return PREFERRED_MIMES.find((mime) => isSupported(mime)) ?? "";
}

export function micSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window !== "undefined" &&
    typeof window.MediaRecorder !== "undefined"
  );
}

export function clampRecordSeconds(seconds: number): number {
  const value = Number(seconds);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(RECORD_MAX_SECONDS, Math.round(value));
}

/** Xato sababi texnik tilda emas, foydalanuvchiga tushunarli bo'lishi kerak. */
export function micErrorMessage(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Mikrofonga ruxsat berilmagan. Brauzer sozlamalaridan ruxsat bering.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Mikrofon topilmadi — qurilmaga ulanganmi, tekshirib ko‘ring.";
  }
  if (name === "NotReadableError") {
    return "Mikrofon band — boshqa ilova ishlatayotgan bo‘lishi mumkin.";
  }
  return "Yozib bo‘lmadi. Qayta urinib ko‘ring.";
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result ?? "");
      const comma = value.indexOf(",");
      resolve(comma >= 0 ? value.slice(comma + 1) : value);
    };
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(blob);
  });
}

export interface VoiceClip {
  base64: string;
  mime: string;
  seconds: number;
  bytes: number;
}

export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private frames: Uint8Array<ArrayBuffer> | null = null;
  private meterTimer: ReturnType<typeof setInterval> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private chunks: Blob[] = [];
  private stopPromise: Promise<VoiceClip | null> | null = null;
  private startedAt = 0;
  private elapsedRecorded = 0;
  private mime = "";
  private cancelled = false;

  /** Daraja 0..1 — tugma «tinglayapti» ekanini ko'rsatadi. */
  onLevel: ((level: number) => void) | null = null;
  /** Maksimal vaqt tugaganda — chaqiruvchi «jo'natish»ni boshlaydi. */
  onAutoStop: (() => void) | null = null;

  get listening(): boolean {
    return this.recorder !== null;
  }

  seconds(): number {
    if (!this.startedAt) return 0;
    return clampRecordSeconds((Date.now() - this.startedAt) / 1000);
  }

  async start(): Promise<void> {
    if (this.recorder) return;
    this.cancelled = false;
    this.chunks = [];
    this.stopPromise = null;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    this.mime = pickRecorderMime();
    this.recorder = this.mime
      ? new MediaRecorder(this.stream, { mimeType: this.mime })
      : new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) this.chunks.push(event.data);
    };
    this.recorder.start();
    this.startedAt = Date.now();
    this.startMeter();
    this.stopTimer = setTimeout(
      () => {
        void this.stop();
        this.onAutoStop?.();
      },
      (RECORD_MAX_SECONDS + 1) * 1000,
    );
  }

  /** To'xtatib, base64 qaytaradi. Bo'sh yozuv (ruxsat berilgan-u, jim o'tgan) — null. */
  async stop(): Promise<VoiceClip | null> {
    // 60 soniyada taymer o'zi to'xtatadi, odam esa tugmani bosgan bo'lishi mumkin
    // — ikkala chaqiruv ham bir xil klipni olishi kerak. Aks holda ikkinchisi
    // bo'sh qaytadi va «Yozuv bo'sh chiqdi» xatosi ko'rinadi.
    if (this.stopPromise) return this.stopPromise;
    const recorder = this.recorder;
    if (!recorder) return null;
    this.stopPromise = this.stopOnce(recorder);
    return this.stopPromise;
  }

  private async stopOnce(recorder: MediaRecorder): Promise<VoiceClip | null> {
    this.recorder = null;
    this.clearTimers();
    const done = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    try {
      if (recorder.state !== "inactive") recorder.stop();
    } catch (error) {
      console.error("[voice-recorder] stop", error);
    }
    await done;
    this.teardown();
    const blob = new Blob(this.chunks, { type: recorder.mimeType || this.mime || "audio/webm" });
    this.chunks = [];
    if (this.cancelled || !blob.size) return null;
    if (blob.size > RECORD_MAX_BYTES) {
      throw new Error("Yozuv juda uzun — 60 soniyagacha gapiring.");
    }
    return {
      base64: await blobToBase64(blob),
      mime: blob.type,
      seconds: this.elapsedRecorded,
      bytes: blob.size,
    };
  }

  cancel(): void {
    this.cancelled = true;
    this.clearTimers();
    this.teardown();
    this.recorder = null;
    this.chunks = [];
    this.stopPromise = null;
  }

  private startMeter(): void {
    try {
      const Ctor =
        (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.audioContext = new Ctor();
      const source = this.audioContext.createMediaStreamSource(this.stream as MediaStream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      this.frames = new Uint8Array(this.analyser.frequencyBinCount);
      source.connect(this.analyser);
      this.meterTimer = setInterval(() => {
        if (!this.analyser || !this.frames) return;
        this.analyser.getByteTimeDomainData(this.frames);
        let sum = 0;
        for (const value of this.frames) {
          const delta = (value - 128) / 128;
          sum += delta * delta;
        }
        this.onLevel?.(Math.min(1, Math.sqrt(sum / this.frames.length) * 3));
      }, 100);
    } catch {
      // Daraja ko'rsatkichi — chiroy, zarur emas: yozuv davom etaveradi.
      this.audioContext = null;
      this.analyser = null;
    }
  }

  private clearTimers(): void {
    this.elapsedRecorded = this.seconds();
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = null;
  }

  private teardown(): void {
    if (this.meterTimer) clearInterval(this.meterTimer);
    this.meterTimer = null;
    this.analyser = null;
    this.frames = null;
    if (this.audioContext) void this.audioContext.close().catch(() => {});
    this.audioContext = null;
    // Mikrofon yopilmasa — qurilmada qizil nuqta turganiicha qoladi.
    if (this.stream) for (const track of this.stream.getTracks()) track.stop();
    this.stream = null;
    this.startedAt = 0;
    this.onLevel?.(0);
  }
}
