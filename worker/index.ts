// Answers questions about a domain, and receives test emails. Everything else is a static file.
import type { NewTest } from "../shared/email-test.ts";
import type { Report, TwinMessage } from "../shared/report.ts";
import { readDmarc } from "./dmarc.ts";
import { lookUpMailServers, lookUpNameServers } from "./dns.ts";
import { readDomain, registeredDomain } from "./domain.ts";
import { receiveEmail } from "./email.ts";
import type { Env, IncomingEmail } from "./env.ts";
import { suggestFixes } from "./fixes.ts";
import { Refusal } from "./refusal.ts";
import { readSpf } from "./spf.ts";
import { findCode, newCode } from "./test-code.ts";
import { LIFETIME_MINUTES } from "./test-session.ts";
import { findTwins } from "./twins.ts";
import { decide } from "./verdict.ts";
import { visitorKey } from "./visitor.ts";

export { TestSession } from "./test-session.ts";

/** Also set in wrangler.jsonc, which tells Cloudflare to send its email here. */
const TEST_ADDRESS = "test@melcom.dev";

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
};

async function check(domain: string): Promise<Response> {
  const { exists } = await lookUpNameServers(registeredDomain(domain));
  if (!exists) throw new Refusal(404, `${domain} doesn't seem to exist.`);
  const [mailServers, spf, dmarc] = await Promise.all([
    lookUpMailServers(domain),
    readSpf(domain),
    readDmarc(domain),
  ]);
  const findings = { domain, receivesEmail: mailServers.length > 0, spf, dmarc };
  const report: Report = {
    ...findings,
    verdict: decide(findings),
    fixes: suggestFixes(findings),
  };
  return Response.json(report);
}

/** Sends lookalikes as they're found, one JSON object per line. */
function streamTwins(domain: string): Response {
  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  const send = (message: TwinMessage) =>
    writer.write(encoder.encode(`${JSON.stringify(message)}\n`));
  // If the visitor leaves, writing fails and the search ends.
  findTwins(domain, send).then(
    () => writer.close(),
    (error) => writer.abort(error).catch(() => {}),
  );
  return new Response(readable, { headers: { "Content-Type": "application/x-ndjson" } });
}

async function startTest(env: Env): Promise<Response> {
  const code = newCode();
  await env.TESTS.getByName(code).open();
  const test: NewTest = { code, address: TEST_ADDRESS, minutes: LIFETIME_MINUTES };
  return Response.json(test);
}

async function waitForTest(env: Env, text: string): Promise<Response> {
  const code = findCode(text);
  const session = code && env.TESTS.getByName(code);
  if (!session || !(await session.isOpen())) {
    throw new Refusal(404, "This test has run out of time. Start a new one.");
  }
  return Response.json(await session.wait());
}

function domainFrom(url: URL): string {
  const domain = readDomain(url.searchParams.get("domain") ?? "");
  if (domain) return domain;
  throw new Refusal(400, "That doesn't look like a domain. Try something like example.com.");
}

async function answer(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const limit = url.pathname === "/api/twins" ? env.TWIN_LIMIT : env.CHECK_LIMIT;
  const { success } = await limit.limit({ key: visitorKey(request) });
  if (!success) throw new Refusal(429, "That's a lot of checks in a row. Try again in a minute.");

  switch (`${request.method} ${url.pathname}`) {
    case "GET /api/check":
      return check(domainFrom(url));
    case "GET /api/twins":
      return streamTwins(domainFrom(url));
    case "POST /api/test":
      return startTest(env);
    case "GET /api/test":
      return waitForTest(env, url.searchParams.get("code") ?? "");
    default:
      throw new Refusal(404, "Not found.");
  }
}

function explain(error: unknown): Response {
  if (error instanceof Refusal) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error(error);
  return Response.json({ error: "Something went wrong. Try again." }, { status: 502 });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!new URL(request.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    const response = await answer(request, env).catch(explain);
    for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
    return response;
  },
  async email(email: IncomingEmail, env: Env): Promise<void> {
    await receiveEmail(email, env);
  },
};
