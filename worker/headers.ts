// Reads the headers of an email, and nothing after them.

/** Far more than any real email needs. */
const MOST_BYTES = 128 * 1024;

export type Header = [name: string, value: string];

/** The text before the first empty line. The message itself is never read. */
export async function readHeaderText(raw: ReadableStream<Uint8Array>): Promise<string> {
  const reader = raw.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (bytes < MOST_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
    if (/\r?\n\r?\n/.test(text)) break;
  }
  await reader.cancel();
  return text.split(/\r?\n\r?\n/, 1)[0] ?? "";
}

/** Splits headers into names and values, with values that run over several lines joined up again. */
export function parseHeaders(text: string): Header[] {
  return text
    .replace(/\r?\n[ \t]+/g, " ")
    .split(/\r?\n/)
    .flatMap((line): Header[] => {
      const colon = line.indexOf(":");
      if (colon < 1) return [];
      return [[line.slice(0, colon).trim().toLowerCase(), line.slice(colon + 1).trim()]];
    });
}

/** The first header with this name. Servers add theirs at the top, so it's also the latest. */
export const findHeader = (headers: Header[], name: string): string | undefined =>
  headers.find(([n]) => n === name)?.[1];
