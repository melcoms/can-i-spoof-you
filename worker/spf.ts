// Follows an SPF record to the end, to find everyone who may send email as a domain.
//
// A record lists addresses, and can include other domains' records, which include others in turn.
// Receiving servers give up after 10 lookups. This carries on, to show the whole tree.
import type { Sender, Spf } from "../shared/report.ts";
import { countAddresses, readRange, type Range } from "./addresses.ts";
import { companyBehind } from "./companies.ts";
import { lookUp, lookUpMailServers, lookUpNameServers, lookUpText } from "./dns.ts";
import { registeredDomain } from "./domain.ts";

/** Receiving servers stop here. */
const LOOKUPS_ALLOWED = 10;
/** And this stops, in case a record is built to go on forever. */
const LOOKUPS_FOLLOWED = 60;

const isSpf = (text: string) => /^v=spf1(\s|$)/i.test(text);

/** One entry in a record, such as "include:example.com" or "~all". */
interface Term {
  /** Whether an email that matches is let through. Others are only matched to be refused. */
  passes: boolean;
  /** "ip4", "include", "all" and so on. */
  kind: string;
  value: string;
  /** Size of the network, from "a:example.com/24". */
  networkBits?: number;
}

function readTerm(text: string): Term {
  const sign = /^[+?~-]/.exec(text)?.[0] ?? "+";
  const [, kind = "", rest = ""] =
    /^([a-z0-9]+)[:=]?(.*)$/i.exec(text.replace(/^[+?~-]/, "")) ?? [];
  const term = { passes: sign === "+", kind: kind.toLowerCase() };
  // Addresses keep their network size. It's part of the range.
  if (/^ip[46]$/.test(term.kind)) return { ...term, value: rest };
  const [value = "", bits] = rest.split("/");
  return { ...term, value: value.toLowerCase(), networkBits: bits ? Number(bits) : undefined };
}

const readTerms = (record: string): Term[] => record.trim().split(/\s+/).slice(1).map(readTerm);

const ownerOf = (domain: string): string => {
  const registered = registeredDomain(domain);
  return companyBehind(registered) ?? registered;
};

const rangesOf = (addresses: string[], networkBits?: number): Range[] =>
  addresses.map((a) => readRange(a, networkBits)).filter((range) => range !== null);

/** Follows records from one domain to the next, and adds up what it finds on the way. */
class Trail {
  lookups = 0;
  allowsAnyone = false;
  readonly ranges: Range[] = [];
  readonly unowned: string[] = [];

  /** Reads one domain's record and everything it includes. `path` holds the domains that led here. */
  async follow(domain: string, path: string[] = []): Promise<Sender> {
    const sender = newSender(domain);
    if (path.includes(domain)) return { ...sender, problem: "loop" };
    if (domain.includes("%")) return { ...sender, problem: "varies" };

    const { exists, values } = await lookUpText(domain);
    const record = values.find(isSpf);
    if (!record)
      return { ...sender, problem: exists ? "empty" : await this.explainMissing(domain) };

    const own: Range[] = [];
    for (const term of readTerms(record)) {
      if (!term.passes) continue;
      if (this.lookups >= LOOKUPS_FOLLOWED) break;
      switch (term.kind) {
        case "all":
          this.allowsAnyone = true;
          break;
        case "ip4":
          own.push(...rangesOf([term.value]));
          break;
        case "ip6":
          sender.hasIpv6 = true;
          break;
        case "include":
        case "redirect":
          this.lookups++;
          sender.senders.push(await this.follow(term.value, [...path, domain]));
          break;
        case "a":
        case "mx":
          this.lookups++;
          own.push(...(await addressesOf(term, domain)));
          break;
        case "exists":
        case "ptr":
          this.lookups++;
          sender.senders.push({ ...newSender(term.value || domain), problem: "varies" });
      }
    }
    sender.addresses = countAddresses(own);
    this.ranges.push(...own);
    return sender;
  }

  /** A name can be gone while its domain still has an owner. If it doesn't, anyone can register it. */
  private async explainMissing(domain: string): Promise<"missing" | "unowned"> {
    const registered = registeredDomain(domain);
    const { exists } = await lookUpNameServers(registered);
    if (exists) return "missing";
    this.unowned.push(registered);
    return "unowned";
  }
}

const newSender = (domain: string): Sender => ({
  domain,
  owner: ownerOf(domain),
  addresses: 0,
  hasIpv6: false,
  senders: [],
});

/** The addresses behind "a" and "mx" entries. Without a name, they mean the domain itself. */
async function addressesOf({ kind, value, networkBits }: Term, domain: string): Promise<Range[]> {
  const name = value || domain;
  if (name.includes("%")) return [];
  const hosts = kind === "mx" ? await lookUpMailServers(name) : [name];
  const found = await Promise.all(hosts.map((host) => lookUp(host, "A")));
  return rangesOf(
    found.flatMap(({ values }) => values),
    networkBits,
  );
}

/** With either of these, receiving servers ignore the whole record. */
function problemWith(records: number, lookups: number): Spf["problem"] {
  if (records > 1) return "several";
  if (lookups > LOOKUPS_ALLOWED) return "too-many-lookups";
  return undefined;
}

export async function readSpf(domain: string): Promise<Spf> {
  const records = (await lookUpText(domain)).values.filter(isSpf);
  const [record] = records;
  if (!record) return { addresses: 0, allowsAnyone: false, lookups: 0, unowned: [] };

  const trail = new Trail();
  const root = await trail.follow(domain);
  const { lookups, allowsAnyone, unowned } = trail;
  return {
    record,
    root,
    addresses: countAddresses(trail.ranges),
    allowsAnyone,
    lookups,
    unowned,
    problem: problemWith(records.length, lookups),
  };
}
