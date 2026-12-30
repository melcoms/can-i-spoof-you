// Answers two questions about a domain: can it be spoofed, and which lookalikes exist?
// Everything else is a static file.
import type { Report, TwinMessage } from "../shared/report.ts";
import { readDmarc } from "./dmarc.ts";
import { lookUpMailServers, lookUpNameServers } from "./dns.ts";
import { readDomain, registeredDomain } from "./domain.ts";
import { suggestFixes } from "./fixes.ts";
import { readSpf } from "./spf.ts";
import { findTwins } from "./twins.ts";
import { decide } from "./verdict.ts";
import { visitorKey } from "./visitor.ts";

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
interface Env {
  CHECK_LIMIT: RateLimit;
  TWIN_LIMIT: RateLimit;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
};

/** Something the visitor should be told, instead of an answer. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function check(domain: string): Promise<Report> {
  const { exists } = await lookUpNameServers(registeredDomain(domain));
  if (!exists) throw new Refusal(404, `${domain} doesn't seem to exist.`);
  const [mailServers, spf, dmarc] = await Promise.all([
    lookUpMailServers(domain),
    readSpf(domain),
    readDmarc(domain),
  ]);
  const findings = { domain, receivesEmail: mailServers.length > 0, spf, dmarc };
  return { ...findings, verdict: decide(findings), fixes: suggestFixes(findings) };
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

async function answer(request: Request, env: Env, url: URL): Promise<Response> {
  const isTwins = url.pathname === "/api/twins";
  if (request.method !== "GET" || !(isTwins || url.pathname === "/api/check"))
    throw new Refusal(404, "Not found.");

  const { success } = await (isTwins ? env.TWIN_LIMIT : env.CHECK_LIMIT).limit({
    key: visitorKey(request),
  });
  if (!success) throw new Refusal(429, "That's a lot of checks in a row. Try again in a minute.");

  const domain = readDomain(url.searchParams.get("domain") ?? "");
  if (!domain)
    throw new Refusal(400, "That doesn't look like a domain. Try something like example.com.");
  return isTwins ? streamTwins(domain) : Response.json(await check(domain));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    let response: Response;
    try {
      response = await answer(request, env, url);
    } catch (error) {
      const known = error instanceof Refusal;
      if (!known) console.error(error);
      const message = known
        ? error.message
        : "Something went wrong while looking that up. Try again.";
      response = Response.json({ error: message }, { status: known ? error.status : 502 });
    }
    for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
    return response;
  },
};
