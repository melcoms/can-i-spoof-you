// Talks to the Worker.
import type { Report, TwinMessage } from "../shared/report.ts";

/** A message meant for the visitor. */
export class ApiError extends Error {}

async function ask(path: string, domain: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(`/api/${path}?${new URLSearchParams({ domain })}`, { signal });
  if (response.ok) return response;
  const { error } = await response
    .json()
    .catch(() => ({ error: "Something went wrong. Try again." }));
  throw new ApiError(error);
}

export async function checkDomain(domain: string, signal: AbortSignal): Promise<Report> {
  return (await ask("check", domain, signal)).json();
}

/** Lookalikes, one by one as they're found. */
export async function* findTwins(domain: string, signal: AbortSignal): AsyncGenerator<TwinMessage> {
  const { body } = await ask("twins", domain, signal);
  if (!body) return;
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let unfinished = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (unfinished + value).split("\n");
    unfinished = lines.pop() ?? "";
    for (const line of lines) yield JSON.parse(line);
  }
}
