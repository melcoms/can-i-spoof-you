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

interface Term {
  /** Whether matching this lets an email through. */
  passes: boolean;
  name: string;
  /** What comes after the colon or equals sign. */
  value: string;
  /** Size of the network, from "a:example.com/24". */
  bits?: number;
}

function readTerms(record: string): Term[] {
  return record
    .split(/\s+/)
    .slice(1)
    .flatMap((text) => {
      const match = /^([+?~-]?)([a-z0-9]+)(?:[:=]([^/]*(?:\/\d+)?))?(?:\/(\d+))?/i.exec(text);
      if (!match) return [];
      const [, sign, name = "", value = "", bits] = match;
      const isAddress = /^ip[46]$/i.test(name);
      const [host = "", size] = isAddress ? [value] : value.split("/");
      const network = bits ?? size;
      return [{ passes: !sign || sign === "+", name: name.toLowerCase(), value: host, bits: network ? Number(network) : undefined }];
    });
}

class Walk {
  lookups = 0;
  allowsAnyone = false;
  readonly ranges: Range[] = [];
  readonly unowned: string[] = [];

  /** Reads one domain's record and everything it includes. `path` holds the domains that led here. */
  async follow(domain: string, path: string[] = []): Promise<Sender> {
    const sender: Sender = { domain, owner: ownerOf(domain), addresses: 0, hasIpv6: false, senders: [] };
    if (path.includes(domain)) return { ...sender, problem: "loop" };
    if (domain.includes("%")) return { ...sender, problem: "varies" };

    const { exists, values } = await lookUpText(domain);
    const record = values.find(isSpf);
    if (!record) {
      if (exists) return { ...sender, problem: "empty" };
      const owned = (await lookUpNameServers(registeredDomain(domain))).exists;
      if (!owned) this.unowned.push(registeredDomain(domain));
      return { ...sender, problem: owned ? "missing" : "unowned" };
    }

    const own: Range[] = [];
    for (const term of readTerms(record).filter((t) => t.passes)) {
      if (this.lookups >= LOOKUPS_FOLLOWED) break;
      if (term.name === "all") this.allowsAnyone = true;
      else if (term.name === "ip4") own.push(...rangesOf([term.value]));
      else if (term.name === "ip6") sender.hasIpv6 = true;
      else if (term.name === "include" || term.name === "redirect") {
        this.lookups++;
        sender.senders.push(await this.follow(term.value.toLowerCase(), [...path, domain]));
      } else if (term.name === "a" || term.name === "mx") {
        this.lookups++;
        own.push(...(await this.serversOf(term, domain)));
      } else if (term.name === "exists" || term.name === "ptr") {
        this.lookups++;
        sender.senders.push({ domain: term.value || domain, owner: ownerOf(domain), addresses: 0, hasIpv6: false, senders: [], problem: "varies" });
      }
    }
    sender.addresses = countAddresses(own);
    this.ranges.push(...own);
    return sender;
  }

  private async serversOf({ name, value, bits }: Term, domain: string): Promise<Range[]> {
    const host = value || domain;
    if (host.includes("%")) return [];
    const hosts = name === "mx" ? await lookUpMailServers(host) : [host];
    const found = await Promise.all(hosts.map((h) => lookUp(h, "A")));
    return rangesOf(found.flatMap((f) => f.values), bits);
  }
}

const ownerOf = (domain: string) => companyBehind(registeredDomain(domain)) ?? registeredDomain(domain);

const rangesOf = (addresses: string[], bits?: number): Range[] => addresses.map((a) => readRange(a, bits)).filter((r) => r !== null);

export async function readSpf(domain: string): Promise<Spf> {
  const records = (await lookUpText(domain)).values.filter(isSpf);
  const [record] = records;
  if (!record) return { addresses: 0, allowsAnyone: false, lookups: 0, unowned: [] };

  const walk = new Walk();
  const root = await walk.follow(domain);
  const { lookups, allowsAnyone } = walk;
  // With either problem, receiving servers ignore the whole record.
  const problem = records.length > 1 ? "several" : lookups > LOOKUPS_ALLOWED ? "too-many-lookups" : undefined;
  return { record, root, addresses: countAddresses(walk.ranges), allowsAnyone, lookups, unowned: walk.unowned, problem };
}
