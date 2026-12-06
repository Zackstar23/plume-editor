// Small DOM and string helpers shared by every module.

export function $<T extends HTMLElement = HTMLElement>(sel: string): T {
  return document.querySelector(sel) as T;
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, c => ESC[c]);
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** Last path segment: "/a/b/c.cpp" → "c.cpp". */
export function basename(p: string): string {
  return p.replace(/\/+$/, '').split('/').pop() || p;
}

/** Shows a home-relative path: "/Users/me/x" → "~/x". */
export function tildify(p: string): string {
  return p.replace(/^\/Users\/[^/]+/, '~');
}

export const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
