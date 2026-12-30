// Makes domains that are easy to mistake for a real one.
import type { Twin } from "../shared/report.ts";
import { registeredDomain, splitDomain } from "./domain.ts";

/** At most this many are worth checking. */
const MOST = 240;

/** Letters that look like others, especially in a small font. The most convincing come first. */
const LOOKALIKE_LETTERS: [real: string, fake: string][] = [
  ["m", "rn"],
  ["w", "vv"],
  ["d", "cl"],
  ["l", "1"],
  ["l", "i"],
  ["i", "l"],
  ["i", "1"],
  ["o", "0"],
  ["rn", "m"],
  ["vv", "w"],
  ["cl", "d"],
  ["1", "l"],
  ["0", "o"],
  ["g", "q"],
  ["u", "v"],
  ["n", "m"],
  ["e", "3"],
  ["s", "5"],
];
const ENDINGS = "com net org co io us info biz online app cm email support".split(" ");
const WORDS = "login secure mail support pay billing account hr online".split(" ");
/** The keys around each key. */
const NEARBY_KEYS: Record<string, string> = {
  ...{ q: "wa", w: "qes", e: "wrd", r: "etf", t: "ryg", y: "tuh", u: "yij", i: "uok", o: "ipl" },
  ...{ p: "ol", a: "qsz", s: "adw", d: "sfe", f: "dgr", g: "fht", h: "gjy", j: "hku", k: "jli" },
  ...{ l: "kop", z: "xa", x: "zcs", c: "xvd", v: "cbf", b: "vng", n: "bmh", m: "nk" },
};

export type Lookalike = Pick<Twin, "domain" | "trick">;

/** Every name that one kind of trick makes, by changing one place at a time. */
type Trick = (name: string) => string[];

/** The position of each letter. */
const letters = (name: string): number[] => Array.from(name, (_, i) => i);
const replace = (name: string, at: number, length: number, text: string): string =>
  name.slice(0, at) + text + name.slice(at + length);

const lookTheSame: Trick = (name) =>
  LOOKALIKE_LETTERS.flatMap(([real, fake]) =>
    letters(name)
      .filter((i) => name.startsWith(real, i))
      .map((i) => replace(name, i, real.length, fake)),
  );
const swapLetters: Trick = (name) =>
  letters(name.slice(1)).map((i) => replace(name, i, 2, `${name[i + 1]}${name[i]}`));
const dropLetter: Trick = (name) => letters(name).map((i) => replace(name, i, 1, ""));
const doubleLetter: Trick = (name) => letters(name).map((i) => replace(name, i, 0, name.charAt(i)));
const addWord: Trick = (name) =>
  WORDS.flatMap((word) => [`${name}-${word}`, `${word}-${name}`, `${name}${word}`]);
const addHyphen: Trick = (name) =>
  letters(name)
    .slice(2, -1)
    .map((i) => replace(name, i, 0, "-"));
const hitNextKey: Trick = (name) =>
  letters(name).flatMap((i) =>
    [...(NEARBY_KEYS[name.charAt(i)] ?? "")].map((key) => replace(name, i, 1, key)),
  );

const isPossible = (domain: string): boolean => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?\./.test(domain);

/** Lookalikes of a domain, the most convincing first. */
export function imagineLookalikes(domain: string): Lookalike[] {
  const { name, ending } = splitDomain(domain);
  const using = (trick: string, make: Trick): Lookalike[] =>
    make(name).map((fake) => ({ domain: `${fake}.${ending}`, trick }));

  const all = [
    ...using("Looks the same", lookTheSame),
    ...using("Letters swapped", swapLetters),
    ...ENDINGS.map((other) => ({ domain: `${name}.${other}`, trick: "Different ending" })),
    ...using("Letter missing", dropLetter),
    ...using("Letter doubled", doubleLetter),
    ...using("Word added", addWord),
    ...using("Hyphen added", addHyphen),
    ...using("Typing slip", hitNextKey),
  ];

  const unique = new Map<string, Lookalike>();
  for (const lookalike of all) {
    if (isPossible(lookalike.domain) && !unique.has(lookalike.domain)) {
      unique.set(lookalike.domain, lookalike);
    }
  }
  unique.delete(registeredDomain(domain));
  return [...unique.values()].slice(0, MOST);
}
