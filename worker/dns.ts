// Looks up DNS records with a public resolver over HTTPS.

const RESOLVER = "https://cloudflare-dns.com/dns-query";
const CACHE_SECONDS = 300;

const TYPES = { A: 1, NS: 2, MX: 15, TXT: 16 } as const;
type RecordType = keyof typeof TYPES;

const NAME_NOT_FOUND = 3;

interface Reply {
  Status: number;
  Answer?: { type: number; data: string }[];
}
export interface Records {
  /** False if nothing at all exists under this name. */
  exists: boolean;
  values: string[];
}

export async function lookUp(name: string, type: RecordType): Promise<Records> {
  const url = `${RESOLVER}?name=${encodeURIComponent(name)}&type=${type}`;
  const cf = { cacheEverything: true, cacheTtl: CACHE_SECONDS };
  const response = await fetch(url, {
    headers: { Accept: "application/dns-json" },
    cf,
  } as RequestInit);
  if (!response.ok) throw new Error(`Looking up ${type} for ${name}: HTTP ${response.status}`);
  const reply: Reply = await response.json();
  const values = (reply.Answer ?? []).filter((a) => a.type === TYPES[type]).map((a) => a.data);
  return { exists: reply.Status !== NAME_NOT_FOUND, values };
}

/** Text records, with the pieces that long ones are split into joined up again. */
export async function lookUpText(name: string): Promise<Records> {
  const { exists, values } = await lookUp(name, "TXT");
  const joined = values.map((v) =>
    v.startsWith('"') ? [...v.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]).join("") : v,
  );
  return { exists, values: joined };
}

/** Servers that accept email for a domain. A lone "." means that it doesn't want any. */
export async function lookUpMailServers(name: string): Promise<string[]> {
  const { values } = await lookUp(name, "MX");
  return values.map((v) => withoutDot(v.split(/\s+/)[1] ?? "")).filter((host) => host !== "");
}

export async function lookUpNameServers(name: string): Promise<Records> {
  const { exists, values } = await lookUp(name, "NS");
  return { exists, values: values.map(withoutDot) };
}

const withoutDot = (host: string) => host.toLowerCase().replace(/\.$/, "");
