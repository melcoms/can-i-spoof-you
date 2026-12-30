/**
 * What to count a visitor's requests by. One IPv6 connection has a whole /64 of addresses to use, so
 * those count as one. It's only used for the limit, and never stored.
 */
export function visitorKey(request: Request): string {
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [left = [], right] = ip.split("::").map((half) => (half ? half.split(":") : []));
  const missing = right ? 8 - left.length - right.length : 0;
  const groups = [...left, ...Array<string>(missing).fill("0"), ...(right ?? [])];
  return groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(":");
}
