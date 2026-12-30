// Asks for a domain, and lays out what was found.
import "./style.css";
import { ApiError, checkDomain } from "./api.ts";
import { $ } from "./dom.ts";
import { setUpEmailTest } from "./sections/email-test.ts";
import { showEmail } from "./sections/email.ts";
import { showFixes } from "./sections/fixes.ts";
import { showSenders } from "./sections/senders.ts";
import { showTwins } from "./sections/twins.ts";
import { showVerdict } from "./sections/verdict.ts";

const input = $<HTMLInputElement>("domain");
const button = $<HTMLButtonElement>("go");
const message = $("message");
/** Stops the last check when a new one starts. */
let current = new AbortController();

async function check(asked: string): Promise<void> {
  current.abort();
  current = new AbortController();
  const { signal } = current;
  button.disabled = true;
  message.textContent = "Reading the records…";
  $("report").hidden = true;

  try {
    const report = await checkDomain(asked, signal);
    message.textContent = "";
    document.title = `Can I spoof ${report.domain}?`;
    $("report").hidden = false;
    showVerdict(report);
    showEmail(report);
    showSenders(report);
    showFixes(report);
    void showTwins(report.domain, signal);
  } catch (error) {
    if (signal.aborted) return;
    message.textContent =
      error instanceof ApiError
        ? error.message
        : "Couldn't reach the server. Check your connection.";
  } finally {
    if (!signal.aborted) button.disabled = false;
  }
}

/** Checks the domain in the address, so that a result can be linked to. */
function checkFromAddress(): void {
  const domain = new URLSearchParams(location.search).get("domain");
  input.value = domain ?? "";
  if (domain) void check(domain);
}

$("ask").addEventListener("submit", (event) => {
  event.preventDefault();
  const domain = input.value.trim();
  if (!domain) return;
  history.pushState(null, "", `?${new URLSearchParams({ domain })}`);
  void check(domain);
});
addEventListener("popstate", checkFromAddress);
checkFromAddress();
setUpEmailTest();
