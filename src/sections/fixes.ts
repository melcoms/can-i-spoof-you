// What to change, with records ready to copy.
import type { Fix, Report } from "../../shared/report.ts";
import { copyButton } from "../copy-button.ts";
import { $, el } from "../dom.ts";

const recordBox = ({ host, type, value }: NonNullable<Fix["record"]>): HTMLElement =>
  el(
    "div.record",
    el("p", `${type} record for `, el("b", host)),
    el("code", value),
    copyButton(value),
  );

export function showFixes({ fixes, verdict }: Report): void {
  $("fixes-title").textContent =
    verdict.answer === "no" && fixes.length === 0 ? "Nothing to fix" : "How to fix it";
  $("fixes").replaceChildren(
    ...(fixes.length > 0
      ? fixes.map(({ title, why, record }) =>
          el("li", el("h3", title), el("p", why), record && recordBox(record)),
        )
      : [
          el(
            "li.done",
            el(
              "p",
              "This domain is set up the way it should be. Look again after adding or dropping an email service.",
            ),
          ),
        ]),
  );
}
