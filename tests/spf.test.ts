import assert from "node:assert/strict";
import { test } from "node:test";
import { readSpf } from "../worker/spf.ts";
import { useFakeDns } from "./fake-dns.ts";

test("counts an address once, however many lists it's on", async () => {
  useFakeDns({
    "example.com": { TXT: ['"v=spf1 ip4:192.0.2.0/24 include:mail.test ~all"'] },
    "mail.test": { TXT: ['"v=spf1 ip4:192.0.2.128/25 ip4:198.51.100.7 -all"'] },
  });
  const spf = await readSpf("example.com");
  assert.equal(spf.addresses, 257);
  assert.equal(spf.lookups, 1);
});

test("joins long records that are split into pieces", async () => {
  useFakeDns({ "example.com": { TXT: ['"v=spf1 ip4:192.0." "2.1 -all"'] } });
  assert.equal((await readSpf("example.com")).addresses, 1);
});

test("follows mail servers to their addresses", async () => {
  useFakeDns({
    "example.com": { TXT: ['"v=spf1 mx/30 -all"'], MX: ["10 mx.example.com."] },
    "mx.example.com": { A: ["192.0.2.5"] },
  });
  assert.equal((await readSpf("example.com")).addresses, 4);
});

test("notices a trusted domain that nobody owns", async () => {
  useFakeDns({ "example.com": { TXT: ['"v=spf1 include:_spf.gone.test ~all"'] } });
  const spf = await readSpf("example.com");
  assert.deepEqual(spf.unowned, ["gone.test"]);
  assert.equal(spf.root?.senders[0]?.problem, "unowned");
});

test("tells a missing name from a missing owner", async () => {
  useFakeDns({
    "example.com": { TXT: ['"v=spf1 include:old.mail.test ~all"'] },
    "mail.test": { NS: ["ns.mail.test."] },
  });
  const spf = await readSpf("example.com");
  assert.deepEqual(spf.unowned, []);
  assert.equal(spf.root?.senders[0]?.problem, "missing");
});

test("stops when a record leads back to itself", async () => {
  useFakeDns({
    "example.com": { TXT: ['"v=spf1 include:mail.test -all"'] },
    "mail.test": { TXT: ['"v=spf1 include:example.com -all"'] },
  });
  const spf = await readSpf("example.com");
  assert.equal(spf.root?.senders[0]?.senders[0]?.problem, "loop");
});

test("only +all lets anyone send", async () => {
  for (const [ending, expected] of [
    ["+all", true],
    ["all", true],
    ["~all", false],
    ["-all", false],
  ] as const) {
    useFakeDns({ "example.com": { TXT: [`"v=spf1 ${ending}"`] } });
    assert.equal((await readSpf("example.com")).allowsAnyone, expected, ending);
  }
});

test("flags records that email providers ignore", async () => {
  useFakeDns({ "example.com": { TXT: ['"v=spf1 -all"', '"v=spf1 mx -all"'] } });
  assert.equal((await readSpf("example.com")).problem, "several");

  const includes = Array.from({ length: 11 }, (_, i) => `include:s${i}.test`);
  const lists = includes.map((_, i) => [`s${i}.test`, { TXT: ['"v=spf1 -all"'] }]);
  useFakeDns({
    "example.com": { TXT: [`"v=spf1 ${includes.join(" ")} -all"`] },
    ...Object.fromEntries(lists),
  });
  assert.equal((await readSpf("example.com")).problem, "too-many-lookups");
});
