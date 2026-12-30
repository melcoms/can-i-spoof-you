// Works out how an email did, from the results that the receiving server wrote into its headers.
import type { Check, EmailTest, Outcome } from "../shared/email-test.ts";
import { registeredDomain } from "./domain.ts";
import { findHeader, type Header } from "./headers.ts";

/** Anyone can write results into their own email, so only this server's count. */
const TRUSTED_SERVER = "mx.cloudflare.net";

/** One result, such as "spf=pass smtp.mailfrom=example.com". */
interface Result {
  method: string;
  outcome: Outcome;
  details: Map<string, string>;
}

const outcomeOf = (text: string): Outcome =>
  text === "pass" ? "pass" : text === "none" ? "none" : "fail";

function readResult(text: string): Result | null {
  const [first = "", ...rest] = text.trim().split(/\s+/);
  const [method, outcome] = first.toLowerCase().split("=");
  if (!method || !outcome) return null;
  const details = new Map(
    rest.map((part) => {
      const [name = "", ...value] = part.split("=");
      return [name.toLowerCase(), value.join("=").replaceAll('"', "").toLowerCase()];
    }),
  );
  return { method, outcome: outcomeOf(outcome), details };
}

/** Reads the header that the trusted server added. It's the first one, because later servers write above earlier ones. */
function readResults(headers: Header[]): Result[] {
  const header = findHeader(headers, "authentication-results") ?? "";
  // Comments in brackets can hold anything, including semicolons.
  const [server = "", ...results] = header.replace(/\([^()]*\)/g, " ").split(";");
  if (server.trim().toLowerCase() !== TRUSTED_SERVER) return [];
  return results.map(readResult).filter((result) => result !== null);
}

/** "example.com" from "ceo@example.com", "@example.com" or "example.com". */
const domainIn = (address?: string): string | undefined =>
  address?.slice(address.lastIndexOf("@") + 1).replace(/[<>\s]/g, "") || undefined;

/** The domain in the address people see. */
function visibleDomain(headers: Header[]): string {
  const from = findHeader(headers, "from")?.toLowerCase() ?? "";
  return domainIn(/<([^<>]+)>\s*$/.exec(from)?.[1] ?? from) ?? "";
}

/** Picks the result that helps the email most, the way receiving servers do. */
function bestCheck(results: Result[], detail: string, from: string): Check {
  const checks = results.map(({ outcome, details }): Check => {
    const domain = domainIn(details.get(detail));
    const matches = domain !== undefined && registeredDomain(domain) === registeredDomain(from);
    return { outcome, domain, matches };
  });
  const passed = checks.filter((check) => check.outcome === "pass");
  return (
    passed.find((check) => check.matches) ??
    passed[0] ??
    checks.find((check) => check.outcome === "fail") ??
    checks[0] ?? { outcome: "none", matches: false }
  );
}

export function readEmailTest(headers: Header[]): EmailTest {
  const from = visibleDomain(headers);
  const results = readResults(headers);
  const by = (method: string) => results.filter((result) => result.method === method);
  return {
    from,
    // The server's own greeting is checked too, but only the sender's address counts.
    spf: bestCheck(
      by("spf").filter((result) => result.details.has("smtp.mailfrom")),
      "smtp.mailfrom",
      from,
    ),
    dkim: bestCheck(by("dkim"), "header.d", from),
    dmarc: by("dmarc")[0]?.outcome ?? "none",
  };
}
