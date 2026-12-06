// XML pretty-print, minify and validation, without a dependency.
import type { Indent } from './prettier';

export interface XmlToken { k: 'text' | 'open' | 'close' | 'self' | 'other'; s: string }

/** The browser's XML parser error, with its line number, or null if the XML is well-formed. */
export function xmlError(src: string): (Error & { loc?: { start: { line: number } } }) | null {
  const doc = new DOMParser().parseFromString(src, 'application/xml'), e = doc.querySelector('parsererror');
  if (!e) return null;
  const txt = e.textContent.replace(/\s+/g, ' ').trim(), mm = /line (\d+)/i.exec(txt);
  const err: Error & { loc?: { start: { line: number } } } = new Error((/error on line \d+ at column \d+: (.*?)(Below is|$)/i.exec(txt)?.[1] || txt).trim());
  if (mm) err.loc = { start: { line: +mm[1] } };
  return err;
}

export function xmlTokens(src: string): XmlToken[] {
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>|<\/?[A-Za-z_:][^>]*>/g, out: XmlToken[] = [];
  let last = 0;
  for (const m of src.matchAll(re)) {
    const txt = src.slice(last, m.index).trim();
    if (txt) out.push({ k: 'text', s: txt });
    const s = m[0];
    out.push({ k: s.startsWith('</') ? 'close' : /^<[!?]/.test(s) ? 'other' : s.endsWith('/>') ? 'self' : 'open', s });
    last = m.index + s.length;
  }
  const tail = src.slice(last).trim();
  if (tail) out.push({ k: 'text', s: tail });
  return out;
}

export function xmlPretty(src: string, ind: Indent): string {
  const err = xmlError(src);
  if (err) throw err;
  const it = xmlTokens(src), out: string[] = [];
  let d = 0;
  const pad = (n: number) => ind.str.repeat(n);
  for (let i = 0; i < it.length; i++) {
    const x = it[i], a = it[i + 1], b = it[i + 2];
    if (x.k === 'close') { d = Math.max(0, d - 1); out.push(pad(d) + x.s); continue; }
    if (x.k === 'open') {
      if (a?.k === 'close') { out.push(pad(d) + x.s + a.s); i++; continue; }                       // <a></a>
      if (a?.k === 'text' && b?.k === 'close' && !a.s.includes('\n')) { out.push(pad(d) + x.s + a.s + b.s); i += 2; continue; }   // <a>text</a>
      out.push(pad(d) + x.s); d++; continue;
    }
    out.push(pad(d) + x.s);
  }
  return out.join('\n') + '\n';
}

export function xmlMinify(src: string): string {
  return xmlTokens(src).map(x => x.s).join('');
}
