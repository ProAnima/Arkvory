export function element<T extends HTMLElement>(id: string, constructor: { new (): T }): T {
  const value = document.getElementById(id);
  if (!(value instanceof constructor)) throw new Error(`Missing element ${id}`);
  return value;
}

/** Copies a text; without HTTPS the browser has no clipboard at all, and that is a refusal too. */
export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}
