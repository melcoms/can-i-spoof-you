// Works out what to change, with records that are ready to copy.
import type { Fix } from "../shared/report.ts";
import type { Findings } from "./verdict.ts";

const textRecord = (host: string, value: string): Fix["record"] => ({ host, type: "TXT", value });

/** For a domain that has no email at all, two records are enough. */
const shutTheDoor = (domain: string): Fix[] => [
  {
    title: "Say that this domain never sends email",
    why: "If that's true, two records shut the door completely.",
    record: textRecord(domain, "v=spf1 -all"),
  },
  {
    title: "Turn away anything that claims otherwise",
    why: "With no real email to lose, you can go straight to the strictest setting.",
    record: textRecord(`_dmarc.${domain}`, "v=DMARC1; p=reject"),
  },
];

function explainOpenness(entry?: string): string {
  if (entry && /^\+?all$/i.test(entry))
    return `The record contains "${entry}", which lets anyone through. Change it to "-all".`;
  const cause = entry ? `"${entry}" stands for` : "Together, the ranges in the record cover";
  return `${cause} every address there is. List only the ones that really send your email.`;
}

function fixSenders({ domain, spf }: Findings): Fix[] {
  const fixes: Fix[] = spf.unowned.map((unowned) => ({
    title: `Remove ${unowned}`,
    why: "Your SPF record trusts it, but nobody owns it. Anyone could register it today and send email as you.",
  }));
  if (spf.allowsAnyone) {
    fixes.push({
      title: "Stop allowing the whole internet",
      why: explainOpenness(spf.openEntry),
    });
  }
  if (spf.problem === "several") {
    fixes.push({
      title: "Merge your SPF records into one",
      why: "There's more than one, so email providers ignore them all.",
    });
  }
  if (spf.problem === "too-many-lookups") {
    fixes.push({
      title: "Shorten your list of senders",
      why: `Checking it takes ${spf.lookups} lookups, and email providers give up after 10. Remove services you no longer use.`,
    });
  }
  if (!spf.record) {
    fixes.push({
      title: "List who may send your email",
      why: 'Your email provider will tell you what to put in place of "...".',
      record: textRecord(domain, "v=spf1 include:... ~all"),
    });
  }
  return fixes;
}

/** Tightens the policy one step at a time, so that no real email gets lost on the way. */
function fixPolicy({ domain, receivesEmail, dmarc }: Findings): Fix[] {
  const covered = dmarc.foundAt ?? domain;
  const reports = `rua=mailto:dmarc@${covered}`;
  const policy = (name: string) =>
    textRecord(`_dmarc.${covered}`, `v=DMARC1; p=${name}; ${reports}`);
  const fixes: Fix[] = [];

  if (!dmarc.record) {
    fixes.push({
      title: "Start watching",
      why: "This changes nothing yet. It gets you reports on who is sending as you, so that you don't block your own email later.",
      record: policy("none"),
    });
  } else if (!dmarc.hasReports && receivesEmail) {
    fixes.push({
      title: "Ask for reports",
      why: `Without them you can't see who is sending as you. Add "${reports}" to your DMARC record.`,
    });
  }
  if (dmarc.policy !== "quarantine" && dmarc.policy !== "reject") {
    fixes.push({
      title: "Then send forgeries to spam",
      why: "Do this once the reports show that all your real email passes.",
      record: policy("quarantine"),
    });
  }
  if (dmarc.policy !== "reject" || dmarc.percent < 100) {
    fixes.push({
      title: "Finally, turn them away",
      why: "This is the setting that makes the answer a clear no.",
      record: policy("reject"),
    });
  } else if (dmarc.subdomainPolicy !== "reject") {
    fixes.push({
      title: "Cover your subdomains too",
      why: `Your own address is safe, but billing.${domain} isn't. Remove the "sp" part of your DMARC record, or set it to "reject".`,
    });
  }
  return fixes;
}

/** What to change, in the order to do it. */
export function suggestFixes(findings: Findings): Fix[] {
  const { domain, receivesEmail, spf, dmarc } = findings;
  const sendsNothing = !receivesEmail && !spf.root?.senders.length;
  if (sendsNothing && dmarc.policy !== "reject") return shutTheDoor(domain);
  return [...fixSenders(findings), ...fixPolicy(findings)];
}
