// The answer, as a rubber stamp.
import type { Answer, Report } from "../../shared/report.ts";
import { $, el } from "../dom.ts";

const STAMPS: Record<Answer, string> = {
  yes: "Yes",
  probably: "Probably",
  "probably-not": "Probably not",
  no: "No",
};

export function showVerdict({ domain, verdict }: Report): void {
  const section = $("verdict");
  section.dataset.answer = verdict.answer;
  section.replaceChildren(
    el("p.question", "Can a stranger send email as ", el("b", domain), "?"),
    el("p.stamp", STAMPS[verdict.answer]),
    el("p.reason", verdict.reason),
  );
}
