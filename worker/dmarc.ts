// Reads what a domain tells receiving servers to do with forged email.
import type { Dmarc, Policy } from "../shared/report.ts";
import { lookUpText } from "./dns.ts";
import { withParents } from "./domain.ts";

const POLICIES: readonly string[] = ["none", "quarantine", "reject"] satisfies Policy[];
const readPolicy = (text?: string): Policy | undefined =>
  text && POLICIES.includes(text) ? (text as Policy) : undefined;

/** Turns "v=DMARC1; p=reject; pct=50" into its named parts. */
function readTags(record: string): Map<string, string> {
  const pairs = record.split(";").map((part) => part.split("=").map((s) => s.trim()));
  return new Map(
    pairs
      .filter(([name]) => name)
      .map(([name, ...value]) => [name!.toLowerCase(), value.join("=")]),
  );
}

export async function readDmarc(domain: string): Promise<Dmarc> {
  // A domain without a record of its own follows the one above it.
  for (const foundAt of withParents(domain)) {
    const { values } = await lookUpText(`_dmarc.${foundAt}`);
    const records = values.filter((v) => /^v=DMARC1\s*(;|$)/i.test(v));
    const [record] = records;
    if (!record) continue;
    // More than one, and receiving servers ignore them all.
    if (records.length > 1) break;

    const tags = readTags(record);
    const main = readPolicy(tags.get("p")?.toLowerCase()) ?? "none";
    const forSubdomains = readPolicy(tags.get("sp")?.toLowerCase()) ?? main;
    const percent = Number(tags.get("pct") ?? 100);
    return {
      record,
      foundAt,
      policy: foundAt === domain ? main : forSubdomains,
      subdomainPolicy: forSubdomains,
      percent: Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 100,
      hasReports: Boolean(tags.get("rua")),
    };
  }
  return { percent: 100, hasReports: false };
}
