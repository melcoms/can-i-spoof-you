// Talks to the Worker.
import type { NewTest, TestStatus } from "../shared/email-test.ts";
import type { Report, TwinMessage } from "../shared/report.ts";

/** A message meant for the visitor. */
export class ApiError extends Error {}

async function ask(path: string, options: RequestInit): Promise<Response> {
  const response = await fetch(`/api/${path}`, options);
  if (response.ok) return response;
  const { error } = await response
    .json()
    .catch(() => ({ error: "Something went wrong. Try again." }));
  throw new ApiError(error);
}

export async function checkDomain(domain: string, signal: AbortSignal): Promise<Report> {
  return (await ask(`check?${new URLSearchParams({ domain })}`, { signal })).json();
}

/** Lookalikes, one by one as they're found. */
export async function* findTwins(domain: string, signal: AbortSignal): AsyncGenerator<TwinMessage> {
  const { body } = await ask(`twins?${new URLSearchParams({ domain })}`, { signal });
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

export async function startTest(): Promise<NewTest> {
  return (await ask("test", { method: "POST" })).json();
}

/** Answers when the email arrives, or after a while without one. */
export async function waitForTest(code: string): Promise<TestStatus> {
  return (await ask(`test?${new URLSearchParams({ code })}`, {})).json();
}
