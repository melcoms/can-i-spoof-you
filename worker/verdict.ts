// Decides whether a stranger could send email as a domain, and what would stop them.
//
// What counts is the address people see. SPF alone doesn't protect it: it only checks a hidden one,
// which a forger can set to a domain of their own. DMARC ties the two together, and says what to do
// with email that fails. Without it, each email provider makes up its own mind.
import type { Report, Verdict } from "../shared/report.ts";

/** What was read from the records, before drawing any conclusions. */
export type Findings = Pick<Report, "domain" | "receivesEmail" | "spf" | "dmarc">;

/** The first of these that fits decides, from the most to the least specific. */
export function decide({ spf, dmarc }: Findings): Verdict {
  if (spf.allowsAnyone && !spf.problem) {
    return {
      answer: "yes",
      landing: "inbox",
      reason: "Its own settings let every computer on the internet send email in its name.",
    };
  }
  if (spf.unowned.length > 0 && !spf.problem) {
    return {
      answer: "yes",
      landing: "inbox",
      reason: `Its list of senders includes ${spf.unowned[0]}, which nobody owns. Whoever registers it can send as this domain.`,
    };
  }
  if (dmarc.policy === "reject" && dmarc.percent === 100) {
    return {
      answer: "no",
      landing: "rejected",
      reason:
        "It tells email providers to turn away anything that isn't really from it, and the big ones do.",
    };
  }
  if (dmarc.policy === "reject" || (dmarc.policy === "quarantine" && dmarc.percent === 100)) {
    return {
      answer: "probably-not",
      landing: "spam",
      reason:
        "It asks email providers to treat forgeries as spam. Most would never be seen, but some people check that folder.",
    };
  }
  if (dmarc.policy === "quarantine") {
    return {
      answer: "probably",
      landing: "inbox",
      reason: `Its protection only covers ${dmarc.percent}% of forgeries. The rest are let through.`,
    };
  }
  if (dmarc.policy === "none") {
    return {
      answer: "probably",
      landing: "inbox",
      reason:
        "It has the right protection, but it's switched to watching only. Forgeries aren't stopped.",
    };
  }
  if (spf.record && !spf.problem) {
    return {
      answer: "probably",
      landing: "inbox",
      reason:
        "It lists who may send its email, but never says what to do with the rest. Each provider decides for itself.",
    };
  }
  return {
    answer: "yes",
    landing: "inbox",
    reason:
      "Nothing tells email providers which messages are really from it, so a forgery looks as good as the real thing.",
  };
}
