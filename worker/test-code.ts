// The code that ties an email to the page that's waiting for it.

/** Without letters and digits that are easy to mix up. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const HALF = 4;

/** For example "K7QM-2XPA". */
export function newCode(): string {
  const random = crypto.getRandomValues(new Uint32Array(2 * HALF));
  const text = Array.from(random, (n) => ALPHABET[n % ALPHABET.length]).join("");
  return `${text.slice(0, HALF)}-${text.slice(HALF)}`;
}

/** Finds a code anywhere in a subject or address. */
export const findCode = (text: string): string | undefined =>
  new RegExp(`\\b[${ALPHABET}]{${HALF}}-[${ALPHABET}]{${HALF}}\\b`).exec(text.toUpperCase())?.[0];
