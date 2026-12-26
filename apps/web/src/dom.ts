export const $ = (id: string): HTMLElement => document.getElementById(id)!;

// Всё пишется через textContent: имена и код когда-нибудь будут чужими.
export function el(tag: string, text = '', className = ''): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}
export function put(e: HTMLElement, text: string): void { if (e.textContent !== text) e.textContent = text; }
