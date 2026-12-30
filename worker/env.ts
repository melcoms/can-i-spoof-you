// What Cloudflare gives the Worker. Only the parts it uses.
import type { TestSession } from "./test-session.ts";

interface RateLimit {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  CHECK_LIMIT: RateLimit;
  TWIN_LIMIT: RateLimit;
  TESTS: { getByName(name: string): TestSession };
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export interface IncomingEmail {
  readonly raw: ReadableStream<Uint8Array>;
  /** Refuses the email. The sender gets the reason. */
  setReject(reason: string): void;
}
