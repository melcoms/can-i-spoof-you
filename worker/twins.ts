// Finds out which lookalikes of a domain are registered.
import type { Twin, TwinMessage } from "../shared/report.ts";
import { lookUpMailServers, lookUpNameServers } from "./dns.ts";
import { registeredDomain } from "./domain.ts";
import { imagineLookalikes, type Lookalike } from "./lookalikes.ts";

/** Lookups at the same time. A Worker can't have more connections open than this. */
const AT_ONCE = 6;
/** Says how far it is after this many. */
const REPORT_EVERY = 12;

/** The servers a domain uses. Two domains that share them all probably have the same owner. */
interface Setup {
  nameServers: string[];
  mailServers: string[];
}

const isSameList = (a: string[], b: string[]): boolean =>
  a.length > 0 && a.length === b.length && a.every((item) => b.includes(item));

const isSameSetup = (a: Setup, b: Setup): boolean =>
  isSameList(a.nameServers, b.nameServers) && isSameList(a.mailServers, b.mailServers);

/** Null if the domain isn't registered. */
async function readSetup(domain: string): Promise<Setup | null> {
  const { values: nameServers } = await lookUpNameServers(domain);
  if (nameServers.length === 0) return null;
  return { nameServers, mailServers: await lookUpMailServers(domain) };
}

async function inspect({ domain, trick }: Lookalike, real: Setup | null): Promise<Twin | null> {
  const setup = await readSetup(domain);
  if (!setup) return null;
  const sameOwner = real !== null && isSameSetup(setup, real);
  return { domain, trick, receivesEmail: setup.mailServers.length > 0, sameOwner };
}

/** Checks every lookalike, and passes each registered one on as soon as it's found. */
export async function findTwins(
  domain: string,
  send: (message: TwinMessage) => Promise<void>,
): Promise<void> {
  const queue = imagineLookalikes(domain);
  await send({ type: "start", total: queue.length });
  const real = await readSetup(registeredDomain(domain));

  let checked = 0;
  const takeTurns = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      // One failed lookup shouldn't end the search.
      const twin = await inspect(next, real).catch(() => null);
      if (twin) await send({ type: "twin", twin });
      checked++;
      if (checked % REPORT_EVERY === 0) await send({ type: "progress", checked });
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, takeTurns));
  await send({ type: "progress", checked });
}
