// Everyone who may send email as the domain, as a tree.
import type { Report, Sender, SenderProblem } from "../../shared/report.ts";
import { $, el, number, plural } from "../dom.ts";

const PROBLEMS: Record<SenderProblem, string> = {
  unowned: "Nobody owns this domain. Whoever registers it can send as you.",
  missing: "This doesn't exist anymore.",
  empty: "This doesn't list anyone.",
  varies: "Decides for each email separately.",
  loop: "Leads back to itself.",
};

const everyone = (sender: Sender): Sender[] => [sender, ...sender.senders.flatMap(everyone)];

function branch(sender: Sender): HTMLLIElement {
  const adds =
    sender.addresses > 0
      ? plural(sender.addresses, "address", "addresses")
      : sender.hasIpv6
        ? "IPv6 only"
        : "";
  const isNamed = sender.owner !== sender.domain;
  const item = el(
    "li",
    el(
      "div.sender",
      el("b", sender.owner),
      isNamed && el("span.address", sender.domain),
      el("span.adds", adds),
    ),
    sender.problem && el("p.problem", PROBLEMS[sender.problem]),
    sender.senders.length > 0 && el("ul", ...sender.senders.map(branch)),
  );
  if (sender.problem === "unowned") item.classList.add("danger");
  return item;
}

function summary({ spf }: Report, others: number): string {
  if (spf.problem === "several")
    return "There's more than one list, so email providers ignore them all.";
  if (spf.problem === "too-many-lookups")
    return `Checking this list takes ${spf.lookups} lookups. Email providers give up after 10, so it may not count at all.`;
  if (others === 0) return "Nobody else. That's as short as a list can get.";
  return "Every one of these can send email that passes as you. If one of them is broken into, or lets its customers send as each other, so can someone else.";
}

export function showSenders(report: Report): void {
  const { spf } = report;
  const box = $("senders");
  if (!spf.root) {
    box.replaceChildren(el("p.note", "There's no list of who may send. Nobody is ruled out."));
    return;
  }
  const all = everyone(spf.root);
  const others = new Set(all.map((s) => s.owner));
  others.delete(spf.root.owner);
  const hasIpv6 = all.some((s) => s.hasIpv6);

  box.replaceChildren(
    el(
      "div.figures",
      el(
        "p",
        el("strong", number(others.size)),
        others.size === 1 ? "other company" : "other companies",
      ),
      el(
        "p",
        el("strong", spf.allowsAnyone ? "All" : number(spf.addresses)),
        spf.allowsAnyone ? "addresses on the internet" : `addresses${hasIpv6 ? ", and IPv6" : ""}`,
      ),
    ),
    el("p.note", summary(report, others.size)),
    el("ul.tree", branch(spf.root)),
  );
}
