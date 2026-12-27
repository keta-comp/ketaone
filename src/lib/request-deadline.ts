/**
 * Server funksiyasini kutish vaqt chegarasi.
 *
 * Telefon tarmog'i uzilsa yoki ekran o'chsa `fetch` hech qachon tugamasligi
 * mumkin: tugma «o'ylayapti» holatida qoladi, keyingi bosishlar ishlamaydi va
 * odam «javob bir soatdan keyin keldi» deb o'ylaydi. Chegara brauzer tomonida —
 * server o'z bosqichlarini allaqachon uzadi, lekin ulanishning o'zi uzilganda
 * uni faqat mijoz to'xtata oladi.
 */
export const ASK_DEADLINE_MS = 60_000;

/** `promise` `ms` ichida kelmasa `message` bilan rad etiladi. */
export function withDeadline<T>(ms: number, promise: Promise<T>, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
