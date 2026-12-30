// Makes sense of what people type, and of the parts of a domain.
import { parse } from "tldts";

const LABEL = /^(?!-)[a-z0-9_-]{1,63}(?<!-)$/;
const MAX_LENGTH = 253;

/** Finds the domain in "example.com", "https://example.com/about" or "ceo@example.com". Null if there isn't one. */
export function readDomain(input: string): string | null {
  const text = input.trim().toLowerCase();
  const host = text.includes("@") ? text.slice(text.lastIndexOf("@") + 1) : text;
  let domain: string;
  try {
    // Also turns names in other scripts into the form that DNS uses.
    domain = new URL(host.includes("://") ? host : `https://${host}`).hostname
      .replace(/^www\./, "")
      .replace(/\.$/, "");
  } catch {
    return null;
  }
  const { isIp, publicSuffix } = parse(domain);
  if (isIp || domain === publicSuffix || domain.length > MAX_LENGTH) return null;
  const labels = domain.split(".");
  return labels.length > 1 && labels.every((l) => LABEL.test(l)) ? domain : null;
}

/** Splits "mail.example.co.uk" into the part someone chose, "example", and the ending, "co.uk". */
export function splitDomain(domain: string): { name: string; ending: string } {
  const { domainWithoutSuffix, publicSuffix } = parse(domain, { allowPrivateDomains: false });
  return { name: domainWithoutSuffix ?? domain, ending: publicSuffix ?? "" };
}

/** The part that someone registered: "example.co.uk" for "mail.example.co.uk". */
export function registeredDomain(domain: string): string {
  const { name, ending } = splitDomain(domain);
  return ending ? `${name}.${ending}` : name;
}

/** The domain and those above it, without the ending: a.b.example.com, b.example.com, example.com. */
export function withParents(domain: string): string[] {
  const top = registeredDomain(domain);
  const chain = [domain];
  while (chain[chain.length - 1] !== top && chain.length < 8) {
    const parent = chain[chain.length - 1]!.split(".").slice(1).join(".");
    if (!parent.includes(".")) break;
    chain.push(parent);
  }
  return chain;
}
