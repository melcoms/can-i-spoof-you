// Decides whether a stranger could send email as a domain, and what would stop them.
//
// What counts is the address people see. SPF alone doesn't protect it: it only checks a hidden one,
// which a forger can set to a domain of their own. DMARC ties the two together, and says what to do
// with email that fails. Without it, each email provider makes up its own mind.
import type { Fix, Report, Verdict } from "../shared/report.ts";

type Findings = Pick<Report, "domain" | "receivesEmail" | "spf" | "dmarc">;

export function decide({ spf, dmarc }: Findings): Verdict {
  if (spf.allowsAnyone && !spf.problem) {
    return { answer: "yes", landing: "inbox", reason: "Its own settings let every computer on the internet send email in its name." };
  }
  if (spf.unowned.length > 0 && !spf.problem) {
    return { answer: "yes", landing: "inbox", reason: `Its list of senders includes ${spf.unowned[0]}, which nobody owns. Whoever registers it can send as this domain.` };
  }
  if (dmarc.policy === "reject" && dmarc.percent === 100) {
    return { answer: "no", landing: "rejected", reason: "It tells email providers to turn away anything that isn't really from it, and the big ones do." };
  }
  if (dmarc.policy === "reject" || (dmarc.policy === "quarantine" && dmarc.percent === 100)) {
    return { answer: "probably-not", landing: "spam", reason: "It asks email providers to treat forgeries as spam. Most would never be seen, but some people check that folder." };
  }
  if (dmarc.policy === "quarantine") {
    return { answer: "probably", landing: "inbox", reason: `Its protection only covers ${dmarc.percent}% of forgeries. The rest are let through.` };
  }
  if (dmarc.policy === "none") {
    return { answer: "probably", landing: "inbox", reason: "It has the right protection, but it's switched to watching only. Forgeries aren't stopped." };
  }
  if (spf.record && !spf.problem) {
    return { answer: "probably", landing: "inbox", reason: "It lists who may send its email, but never says what to do with the rest. Each provider decides for itself." };
  }
  return { answer: "yes", landing: "inbox", reason: "Nothing tells email providers which messages are really from it, so a forgery looks as good as the real thing." };
}

const txt = (host: string, value: string) => ({ host, type: "TXT" as const, value });

/** What to change, most important first. */
export function suggestFixes({ domain, receivesEmail, spf, dmarc }: Findings): Fix[] {
  const fixes: Fix[] = [];
  const dmarcHost = `_dmarc.${dmarc.foundAt ?? domain}`;
  const reports = `rua=mailto:dmarc@${dmarc.foundAt ?? domain}`;

  if (!receivesEmail && !spf.root?.senders.length && dmarc.policy !== "reject") {
    return [
      { title: "Say that this domain never sends email", why: "If that's true, two records shut the door completely.", record: txt(domain, "v=spf1 -all") },
      { title: "Turn away anything that claims otherwise", why: "With no real email to lose, you can go straight to the strictest setting.", record: txt(`_dmarc.${domain}`, "v=DMARC1; p=reject") },
    ];
  }

  if (spf.allowsAnyone) {
    fixes.push({ title: "Stop allowing the whole internet", why: 'The record contains "+all", which lets anyone through. Change it to "-all".' });
  }
  for (const domain of spf.unowned) {
    fixes.push({ title: `Remove ${domain}`, why: "Your SPF record trusts it, but nobody owns it. Anyone could register it today and send email as you." });
  }
  if (spf.problem === "several") {
    fixes.push({ title: "Merge your SPF records into one", why: "There's more than one, so email providers ignore them all." });
  }
  if (spf.problem === "too-many-lookups") {
    fixes.push({ title: "Shorten your list of senders", why: `Checking it takes ${spf.lookups} lookups, and email providers give up after 10. Remove services you no longer use.` });
  }
  if (!spf.record) {
    fixes.push({ title: "List who may send your email", why: 'Your email provider will tell you what to put in place of "...".', record: txt(domain, "v=spf1 include:... ~all") });
  }

  if (!dmarc.record) {
    fixes.push({ title: "Start watching", why: "This changes nothing yet. It gets you reports on who is sending as you, so that you don't block your own email later.", record: txt(dmarcHost, `v=DMARC1; p=none; ${reports}`) });
  } else if (!dmarc.hasReports && receivesEmail) {
    fixes.push({ title: "Ask for reports", why: `Without them you can't see who is sending as you. Add "${reports}" to your DMARC record.` });
  }
  if (dmarc.policy !== "quarantine" && dmarc.policy !== "reject") {
    fixes.push({ title: "Then send forgeries to spam", why: "Do this once the reports show that all your real email passes.", record: txt(dmarcHost, `v=DMARC1; p=quarantine; ${reports}`) });
  }
  if (dmarc.policy !== "reject" || dmarc.percent < 100) {
    fixes.push({ title: "Finally, turn them away", why: "This is the setting that makes the answer a clear no.", record: txt(dmarcHost, `v=DMARC1; p=reject; ${reports}`) });
  }
  if (dmarc.policy === "reject" && dmarc.subdomainPolicy !== "reject") {
    fixes.push({ title: "Cover your subdomains too", why: `Your own address is safe, but billing.${domain} isn't. Remove the "sp" part of your DMARC record, or set it to "reject".` });
  }
  return fixes;
}
