// Finds registered domains that are easy to mistake for the real one.
import type { Twin, TwinMessage } from "../shared/report.ts";
import { lookUpMailServers, lookUpNameServers } from "./dns.ts";
import { registeredDomain, splitDomain } from "./domain.ts";

/** At most this many are checked, the most convincing first. */
const MOST = 240;
/** Lookups at the same time. A Worker can't have more connections open than this. */
const AT_ONCE = 6;
/** Says how far it is after this many. */
const REPORT_EVERY = 12;

/** Letters that look like others, especially in a small font. The most convincing come first. */
const LOOKALIKES: [real: string, fake: string][] = [
  ["m", "rn"], ["w", "vv"], ["d", "cl"], ["l", "1"], ["l", "i"], ["i", "l"], ["i", "1"], ["o", "0"],
  ["rn", "m"], ["vv", "w"], ["cl", "d"], ["1", "l"], ["0", "o"], ["e", "3"], ["s", "5"], ["g", "q"], ["u", "v"], ["n", "m"],
];
const ENDINGS = ["com", "net", "org", "co", "io", "us", "info", "biz", "online", "app", "cm", "email", "support"];
const ADDED_WORDS = ["login", "secure", "mail", "support", "pay", "billing", "account", "hr", "online"];
const NEARBY_KEYS: Record<string, string> = {
  q: "wa", w: "qes", e: "wrd", r: "etf", t: "ryg", y: "tuh", u: "yij", i: "uok", o: "ipl", p: "ol",
  a: "qsz", s: "adw", d: "sfe", f: "dgr", g: "fht", h: "gjy", j: "hku", k: "jli", l: "kop",
  z: "xa", x: "zcs", c: "xvd", v: "cbf", b: "vng", n: "bmh", m: "nk",
};

type Candidate = Pick<Twin, "domain" | "trick">;

/** Every name made by changing one place in `name`. `change` gets each position. */
const atEachLetter = (name: string, change: (i: number) => string[]): string[] => [...name].flatMap((_, i) => change(i));

/** Lookalikes of a domain, the most convincing first. */
export function imagineTwins(domain: string): Candidate[] {
  const { name, ending } = splitDomain(domain);
  const swap = (i: number, length: number, text: string) => name.slice(0, i) + text + name.slice(i + length);

  const names: [trick: string, names: string[]][] = [
    ["Looks the same", LOOKALIKES.flatMap(([real, fake]) => atEachLetter(name, (i) => (name.startsWith(real, i) ? [swap(i, real.length, fake)] : [])))],
    ["Letters swapped", atEachLetter(name, (i) => (i + 1 < name.length ? [swap(i, 2, name[i + 1]! + name[i]!)] : []))],
    ["Letter missing", atEachLetter(name, (i) => [swap(i, 1, "")])],
    ["Letter doubled", atEachLetter(name, (i) => [swap(i, 1, name[i]! + name[i]!)])],
    ["Word added", ADDED_WORDS.flatMap((word) => [`${name}-${word}`, `${word}-${name}`, `${name}${word}`])],
    ["Hyphen added", atEachLetter(name, (i) => (i > 1 && i < name.length - 1 ? [swap(i, 0, "-")] : []))],
    ["Typing slip", atEachLetter(name, (i) => [...(NEARBY_KEYS[name[i]!] ?? "")].map((key) => swap(i, 1, key)))],
  ];
  const otherEndings = ENDINGS.map((e) => ({ domain: `${name}.${e}`, trick: "Different ending" }));
  const all = [
    ...names.slice(0, 2).flatMap(([trick, list]) => list.map((n) => ({ domain: `${n}.${ending}`, trick }))),
    ...otherEndings,
    ...names.slice(2).flatMap(([trick, list]) => list.map((n) => ({ domain: `${n}.${ending}`, trick }))),
  ];

  const seen = new Set([registeredDomain(domain)]);
  return all
    .filter(({ domain: twin }) => {
      const usable = !seen.has(twin) && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?\./.test(twin);
      seen.add(twin);
      return usable;
    })
    .slice(0, MOST);
}

const isSameList = (a: string[], b: string[]) => a.length > 0 && a.length === b.length && a.every((x) => b.includes(x));

/** Checks which lookalikes exist, and passes each one on as soon as it's found. */
export async function findTwins(domain: string, send: (message: TwinMessage) => Promise<void>): Promise<void> {
  const candidates = imagineTwins(domain);
  await send({ type: "start", total: candidates.length });
  const real = registeredDomain(domain);
  const [realNames, realMail] = await Promise.all([lookUpNameServers(real), lookUpMailServers(real)]);

  let checked = 0;
  const queue = [...candidates];
  const takeTurns = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const twin = await inspect(next);
      if (twin) await send({ type: "twin", twin });
      if (++checked % REPORT_EVERY === 0) await send({ type: "progress", checked });
    }
  };
  const inspect = async ({ domain: name, trick }: Candidate): Promise<Twin | null> => {
    try {
      const nameServers = await lookUpNameServers(name);
      if (nameServers.values.length === 0) return null;
      const mail = await lookUpMailServers(name);
      const sameOwner = isSameList(nameServers.values, realNames.values) && isSameList(mail, realMail);
      return { domain: name, trick, receivesEmail: mail.length > 0, sameOwner };
    } catch {
      return null; // One failed lookup shouldn't end the search.
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, takeTurns));
  await send({ type: "progress", checked });
}
