// Small helpers for building the page. Everything goes in as text, so nothing from a DNS record can run.
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

type Child = Node | string | false | undefined;

/** Makes an element: `el("p.note", "Hello")`. The part after the dot is its class. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K | `${K}.${string}`,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const [name, ...classes] = tag.split(".");
  const node = document.createElement(name as K);
  node.classList.add(...classes);
  node.append(...children.filter((c) => c !== false && c !== undefined));
  return node;
}

export const number = (n: number): string => n.toLocaleString("en-US");
/** "1 company", "2 companies". */
export const plural = (n: number, one: string, many: string): string =>
  `${number(n)} ${n === 1 ? one : many}`;
