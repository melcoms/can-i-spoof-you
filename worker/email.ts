// Receives test emails.
import { readEmailTest } from "./authentication.ts";
import type { Env, IncomingEmail } from "./env.ts";
import { findHeader, parseHeaders, readHeaderText } from "./headers.ts";
import { findCode } from "./test-code.ts";

const NO_TEST = "Start a test at https://spoof.melcom.dev first, and keep its code in the subject.";

export async function receiveEmail(email: IncomingEmail, env: Env): Promise<void> {
  const headers = parseHeaders(await readHeaderText(email.raw));
  const code = findCode(findHeader(headers, "subject") ?? "");
  const session = code && env.TESTS.getByName(code);
  if (!session || !(await session.isOpen())) return email.setReject(NO_TEST);
  await session.deliver(readEmailTest(headers));
}
