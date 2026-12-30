import assert from "node:assert/strict";
import { test } from "node:test";
import { readEmailTest } from "../worker/authentication.ts";
import { parseHeaders, readHeaderText } from "../worker/headers.ts";
import { findCode, newCode } from "../worker/test-code.ts";

const read = (...lines: string[]) => readEmailTest(parseHeaders(lines.join("\r\n")));

test("reads a good email", () => {
  const result = read(
    "Authentication-Results: mx.cloudflare.net;",
    " dkim=pass header.d=example.com header.s=one header.b=abc;",
    " dmarc=pass header.from=example.com policy.dmarc=reject;",
    " spf=none (mx.cloudflare.net: no SPF records; found for postmaster) smtp.helo=out.mail.test;",
    " spf=pass (mx.cloudflare.net: allowed) smtp.mailfrom=bounce@mail.example.com",
    "From: The Boss <boss@Example.com>",
  );
  assert.deepEqual(result, {
    from: "example.com",
    spf: { outcome: "pass", domain: "mail.example.com", matches: true },
    dkim: { outcome: "pass", domain: "example.com", matches: true },
    dmarc: "pass",
  });
});

test("notices when a check passes for someone else's domain", () => {
  const result = read(
    "Authentication-Results: mx.cloudflare.net; dkim=pass header.d=mail.test;",
    " spf=pass smtp.mailfrom=bounce@mail.test; dmarc=fail header.from=example.com",
    "From: boss@example.com",
  );
  assert.deepEqual(result.spf, { outcome: "pass", domain: "mail.test", matches: false });
  assert.equal(result.dkim.matches, false);
  assert.equal(result.dmarc, "fail");
});

test("prefers the signature that counts", () => {
  const result = read(
    "Authentication-Results: mx.cloudflare.net; dkim=pass header.d=mail.test; dkim=pass header.d=example.com",
    "From: boss@example.com",
  );
  assert.equal(result.dkim.domain, "example.com");
});

test("doesn't believe results that the sender wrote", () => {
  const result = read(
    "Authentication-Results: mx.example.com; spf=pass smtp.mailfrom=example.com; dmarc=pass",
    "From: boss@example.com",
  );
  assert.equal(result.dmarc, "none");
  assert.equal(result.spf.outcome, "none");
});

test("stops reading at the message itself", async () => {
  const email = new Blob(["Subject: Hi\r\nFrom: a@b.test\r\n\r\nSecret: body\r\n"]);
  assert.equal(await readHeaderText(email.stream()), "Subject: Hi\r\nFrom: a@b.test");
});

test("finds a code again in a subject", () => {
  const code = newCode();
  assert.equal(findCode(`Re: Spoof test ${code.toLowerCase()} please`), code);
  assert.equal(findCode("Lunch on Friday?"), undefined);
});
