// Registered lookalikes, added one by one as they're found.
import type { Twin } from "../../shared/report.ts";
import { ApiError, findTwins } from "../api.ts";
import { $, el, plural } from "../dom.ts";

/** Marks the part of a lookalike that differs from the real domain. */
function marked(fake: string, real: string): HTMLElement {
  let start = 0;
  while (start < fake.length && fake[start] === real[start]) start++;
  let end = 0;
  while (
    end < Math.min(fake.length, real.length) - start &&
    fake.at(-1 - end) === real.at(-1 - end)
  )
    end++;
  const stop = fake.length - end;
  // A missing letter leaves nothing to mark, so the one before the gap is marked instead.
  if (start === stop && start > 0) start--;
  return el("b", fake.slice(0, start), el("mark", fake.slice(start, stop)), fake.slice(stop));
}

function card(twin: Twin, real: string): HTMLLIElement {
  const status = twin.sameOwner
    ? "Probably yours"
    : twin.receivesEmail
      ? "Can receive replies"
      : "Registered";
  const item = el(
    "li",
    marked(twin.domain, real),
    el("span", twin.trick),
    el("span.status", status),
  );
  if (twin.receivesEmail && !twin.sameOwner) item.classList.add("danger");
  return item;
}

export async function showTwins(real: string, signal: AbortSignal): Promise<void> {
  const progress = el("p.note", "Looking for lookalikes…");
  const list = el("ul.twins");
  $("twins").replaceChildren(progress, list);
  const found: Twin[] = [];
  let total = 0;

  try {
    for await (const message of findTwins(real, signal)) {
      if (message.type === "start") total = message.total;
      if (message.type === "progress")
        progress.textContent = `Checked ${message.checked} of ${total} lookalikes. ${found.length} are registered.`;
      if (message.type === "twin") {
        found.push(message.twin);
        const item = card(message.twin, real);
        // The ones that can receive replies are the most dangerous, so they go first.
        if (item.classList.contains("danger")) list.prepend(item);
        else list.append(item);
      }
    }
    const ready = found.filter((t) => t.receivesEmail && !t.sameOwner).length;
    progress.textContent =
      found.length === 0
        ? `None of the ${total} most convincing lookalikes are registered. Someone could still change that.`
        : `${plural(found.length, "lookalike is", "lookalikes are")} registered, out of ${total} checked. ${ready} can receive replies. Many will be harmless, but your settings can't stop email from any of them.`;
  } catch (error) {
    if (signal.aborted) return;
    progress.textContent =
      error instanceof ApiError
        ? error.message
        : "The search stopped early. Check the domain again to restart it.";
  }
}
