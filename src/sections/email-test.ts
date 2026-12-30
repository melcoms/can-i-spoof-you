// The real test: the visitor sends an email, and sees what a receiving server makes of it.
import type { Check, EmailTest, NewTest, Outcome } from "../../shared/email-test.ts";
import { ApiError, startTest, waitForTest } from "../api.ts";
import { copyButton } from "../copy-button.ts";
import { $, el } from "../dom.ts";

const box = $("test-body");

const MARKS: Record<Outcome, string> = { pass: "Pass", fail: "Fail", none: "Missing" };

function explainSpf({ outcome, domain, matches }: Check, from: string): string {
  if (outcome === "none") return "There's no list of senders to check it against.";
  if (outcome === "fail")
    return `It came from a server that isn't on the list of ${domain ?? from}.`;
  if (matches) return `It came from a server on the list of ${domain}.`;
  return `It passed for ${domain}, which isn't the address people see. It doesn't count.`;
}

function explainDkim({ outcome, domain, matches }: Check): string {
  if (outcome === "none") return "It isn't signed, so nobody can tell whether it was changed.";
  if (outcome === "fail")
    return "The signature doesn't match. The email was changed, or the key is wrong.";
  if (matches) return `Signed by ${domain}, and not changed on the way.`;
  return `Signed by ${domain}, which isn't the address people see. It doesn't count.`;
}

const DMARC: Record<Outcome, string> = {
  pass: "At least one of the two matches the address people see. That's what makes it really from you.",
  fail: "Neither matches the address people see. A receiving server can't tell this from a forgery.",
  none: "There's no DMARC record, so nobody checks whether the other two match.",
};

function row(name: string, meaning: string, outcome: Outcome, explanation: string): HTMLElement {
  const item = el(
    "li",
    el("div", el("h3", name), el("span", meaning)),
    el("b.mark", MARKS[outcome]),
    el("p", explanation),
  );
  item.dataset.outcome = outcome;
  return item;
}

function showResult({ from, spf, dkim, dmarc }: EmailTest): void {
  // Passing for someone else's domain is no help, so it isn't shown as a pass.
  const counted = (check: Check): Outcome =>
    check.outcome === "pass" && !check.matches ? "fail" : check.outcome;
  const stamp = el("p.stamp", dmarc === "pass" ? "Genuine" : "Not proven");
  const verdict = el("div.test-verdict", stamp, el("p", "Your email from ", el("b", from)));
  verdict.dataset.answer = dmarc === "pass" ? "no" : "yes";
  box.replaceChildren(
    verdict,
    el(
      "ul.checks",
      row("SPF", "Sent from the right place?", counted(spf), explainSpf(spf, from)),
      row("DKIM", "Signed, and unchanged?", counted(dkim), explainDkim(dkim)),
      row("DMARC", "Really from you?", dmarc, DMARC[dmarc]),
    ),
    startButton("Test another email"),
  );
}

function showInstructions({ code, address, minutes }: NewTest): void {
  const subject = `Spoof test ${code}`;
  const link = el("a.button", "Open a ready-made email");
  link.href =
    `mailto:${address}?${new URLSearchParams({ subject, body: "Just press send." })}`.replaceAll(
      "+",
      "%20",
    );
  box.replaceChildren(
    link,
    el("p.note", "Or send any email from the address you want to test:"),
    el(
      "dl.address-lines",
      el("div", el("dt", "To"), el("dd", address), copyButton(address)),
      el("div", el("dt", "Subject"), el("dd", subject), copyButton(subject)),
    ),
    el("p.waiting", `Waiting for your email. This test stays open for ${minutes} minutes.`),
  );
}

async function run(): Promise<void> {
  const test = await startTest();
  showInstructions(test);
  for (;;) {
    const answer = await waitForTest(test.code);
    if (answer.status === "done") return showResult(answer.test);
  }
}

function startButton(label: string): HTMLButtonElement {
  const button = el("button.button", label);
  button.type = "button";
  button.addEventListener("click", () => {
    button.disabled = true;
    run().catch((error) => {
      const known = error instanceof ApiError;
      const message = known ? error.message : "Lost the connection while waiting. Try again.";
      box.replaceChildren(el("p.note", message), startButton("Start a new test"));
    });
  });
  return button;
}

export function setUpEmailTest(): void {
  box.replaceChildren(startButton("Start a test"));
}
