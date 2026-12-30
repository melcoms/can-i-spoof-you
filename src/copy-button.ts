import { el } from "./dom.ts";

const SHOW_RESULT_MS = 1500;

/** A button that copies `text`, and says so for a moment. */
export function copyButton(text: string): HTMLButtonElement {
  const button = el("button.copy", "Copy");
  button.type = "button";
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Couldn't copy";
    }
    setTimeout(() => (button.textContent = "Copy"), SHOW_RESULT_MS);
  });
  return button;
}
