// The forged email, drawn the way it would look, and the folder it would land in.
import type { Landing, Report } from "../../shared/report.ts";
import { $, el } from "../dom.ts";

const FOLDERS: [landing: Landing, name: string][] = [
  ["inbox", "Inbox"],
  ["spam", "Spam"],
  ["rejected", "Turned away"],
];
const OUTCOMES: Record<Landing, string> = {
  inbox: "Most likely, it lands in the inbox and looks like any other email from the boss.",
  spam: "Most likely, it lands in the spam folder. It's only a problem if someone goes looking.",
  rejected: "Most likely, nobody ever sees it. The receiving server refuses it at the door.",
};

export function showEmail({ domain, verdict }: Report): void {
  const folders = el(
    "ul.folders",
    ...FOLDERS.map(([landing, name]) => {
      const folder = el("li", name);
      if (landing === verdict.landing) folder.setAttribute("aria-current", "true");
      return folder;
    }),
  );
  const letter = el(
    "article.letter",
    el(
      "header",
      el("span.avatar", (domain[0] ?? "?").toUpperCase()),
      el("div", el("b", "The Boss"), el("span.address", `ceo@${domain}`)),
      el("time", "9:41 AM"),
    ),
    el("h3", "Quick favor before my flight"),
    el("p", "Hi,"),
    el(
      "p",
      "I'm about to board, and there's a payment that has to go out today. Can you take care of it right away? I'll explain when I land.",
    ),
    el("p", "Thanks!"),
    el("p.never-sent", "An example. This was never sent."),
  );
  letter.dataset.landing = verdict.landing;
  $("email-body").replaceChildren(folders, letter, el("p.note", OUTCOMES[verdict.landing]));
}
