// Stands in for the DNS resolver, so that tests never touch the network.

const TYPES = { A: 1, NS: 2, MX: 15, TXT: 16 };
type Zone = Record<string, Partial<Record<keyof typeof TYPES, string[]>>>;

/** Answers every lookup from `zone`. Names that aren't in it don't exist. */
export function useFakeDns(zone: Zone): void {
  globalThis.fetch = async (input) => {
    const query = new URL(String(input)).searchParams;
    const name = query.get("name") ?? "";
    const type = query.get("type") as keyof typeof TYPES;
    const records = zone[name];
    const Answer = (records?.[type] ?? []).map((data) => ({ type: TYPES[type], data }));
    return Response.json({ Status: records ? 0 : 3, Answer });
  };
}
