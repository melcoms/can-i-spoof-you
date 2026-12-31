import assert from "node:assert/strict";
import { test } from "node:test";
import { readDmarc } from "../worker/dmarc.ts";
import { suggestFixes } from "../worker/fixes.ts";
import { readSpf } from "../worker/spf.ts";
import { decide, type Findings } from "../worker/verdict.ts";
import { useFakeDns } from "./fake-dns.ts";

const STRICT_SPF = "v=spf1 ip4:192.0.2.1 -all";

async function read(
  records: { spf?: string; dmarc?: string },
  receivesEmail = true,
): Promise<Findings> {
  const domain = "example.com";
  useFakeDns({
    [domain]: { TXT: records.spf ? [`"${records.spf}"`] : [] },
    [`_dmarc.${domain}`]: { TXT: records.dmarc ? [`"${records.dmarc}"`] : [] },
  });
  return { domain, receivesEmail, spf: await readSpf(domain), dmarc: await readDmarc(domain) };
}

const cases: [name: string, records: { spf?: string; dmarc?: string }, answer: string][] = [
  ["nothing at all", {}, "yes"],
  ["a list of senders alone", { spf: STRICT_SPF }, "probably"],
  ["watching only", { spf: STRICT_SPF, dmarc: "v=DMARC1; p=none" }, "probably"],
  ["spam", { spf: STRICT_SPF, dmarc: "v=DMARC1; p=quarantine" }, "probably-not"],
  ["half to spam", { spf: STRICT_SPF, dmarc: "v=DMARC1; p=quarantine; pct=50" }, "probably"],
  ["turned away", { spf: STRICT_SPF, dmarc: "v=DMARC1; p=reject" }, "no"],
  ["turned away, but anyone may send", { spf: "v=spf1 +all", dmarc: "v=DMARC1; p=reject" }, "yes"],
  [
    "turned away, but every address is listed",
    { spf: "v=spf1 ip4:0.0.0.0/0 -all", dmarc: "v=DMARC1; p=reject" },
    "yes",
  ],
];
for (const [name, records, answer] of cases) {
  test(`${name}: ${answer}`, async () => assert.equal(decide(await read(records)).answer, answer));
}

test("a subdomain follows the policy for subdomains", async () => {
  useFakeDns({ "_dmarc.example.com": { TXT: ['"v=DMARC1; p=reject; sp=none"'] } });
  assert.equal((await readDmarc("example.com")).policy, "reject");
  assert.equal((await readDmarc("billing.example.com")).policy, "none");
});

test("a fully protected domain has nothing to fix", async () => {
  const dmarc = "v=DMARC1; p=reject; rua=mailto:dmarc@example.com";
  assert.deepEqual(suggestFixes(await read({ spf: STRICT_SPF, dmarc })), []);
});

test("names the entry that lets anyone in", async () => {
  const why = async (spf: string) => suggestFixes(await read({ spf }))[0]?.why ?? "";
  assert.match(await why("v=spf1 +all"), /"\+all".*Change it to "-all"/);
  assert.match(await why("v=spf1 ip4:0.0.0.0/0 -all"), /^"ip4:0\.0\.0\.0\/0" stands for/);
  assert.match(await why("v=spf1 ip4:0.0.0.0/1 ip4:128.0.0.0/1 -all"), /^Together/);
});

test("a domain without email can shut the door at once", async () => {
  const values = suggestFixes(await read({}, false)).map((fix) => fix.record?.value);
  assert.deepEqual(values, ["v=spf1 -all", "v=DMARC1; p=reject"]);
});
