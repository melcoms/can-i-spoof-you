// Counts IPv4 addresses, without counting any of them twice.

/** From the first address up to, but not including, the last. */
export type Range = [first: number, end: number];

const ALL_BITS = 32;

/** Reads "192.0.2.0/24" or "192.0.2.1". Null if it's not an IPv4 address. */
export function readRange(text: string, bits?: number): Range | null {
  const [address = "", size] = text.split("/");
  const parts = address.split(".").map(Number);
  const prefix = size === undefined ? (bits ?? ALL_BITS) : Number(size);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255))
    return null;
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > ALL_BITS) return null;
  const count = 2 ** (ALL_BITS - prefix);
  const value = parts.reduce((sum, p) => sum * 256 + p, 0);
  const first = Math.floor(value / count) * count;
  return [first, first + count];
}

/** Every address a computer on the internet can have. The rest is reserved. */
const PUBLIC: Range = [2 ** 24, 224 * 2 ** 24];

/** Whether the ranges leave out nobody, on their own or together. */
export function coverEveryone(ranges: Range[]): boolean {
  const [first, end] = PUBLIC;
  const inside = ranges.map(([a, b]): Range => [Math.max(a, first), Math.min(b, end)]);
  return countAddresses(inside.filter(([a, b]) => a < b)) === end - first;
}

/** How many different addresses the ranges cover together. */
export function countAddresses(ranges: Range[]): number {
  let total = 0;
  let reached = 0;
  for (const [first, end] of [...ranges].sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(first, reached));
    reached = Math.max(reached, end);
  }
  return total;
}
