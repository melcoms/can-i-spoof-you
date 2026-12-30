import assert from "node:assert/strict";
import { test } from "node:test";
import { readDomain, withParents } from "../worker/domain.ts";
import { imagineLookalikes } from "../worker/lookalikes.ts";

test("finds the domain in whatever people type", () => {
  assert.equal(readDomain(" https://www.Example.com/about "), "example.com");
  assert.equal(readDomain("ceo@example.co.uk"), "example.co.uk");
  assert.equal(readDomain("m\u00fcnchen.de"), "xn--mnchen-3ya.de");
});

test("turns down what isn't a domain", () => {
  for (const text of ["", "hello", "localhost", "10.0.0.1", "co.uk", "a b.com"]) {
    assert.equal(readDomain(text), null, text);
  }
});

test("climbs from a subdomain to the registered domain, and no further", () => {
  assert.deepEqual(withParents("a.b.example.co.uk"), [
    "a.b.example.co.uk",
    "b.example.co.uk",
    "example.co.uk",
  ]);
});

test("puts the most convincing lookalikes first", () => {
  const domains = imagineLookalikes("example.com").map((l) => l.domain);
  assert.equal(domains[0], "exarnple.com");
  assert.ok(domains.includes("example.co"));
  assert.ok(!domains.includes("example.com"));
  assert.equal(new Set(domains).size, domains.length);
  assert.ok(domains.length <= 240);
});
