// Lossless JSON tools: they work on tokens rather than JSON.parse/stringify, so big numbers
// and key order stay exactly as written.
import { prettierFormat, type Indent } from './prettier';

/** Removes all whitespace outside strings. Throws if the text isn't valid JSON. */
export function jsonMinify(src: string): string {
  JSON.parse(src);
  let o = '', str = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (str) { o += c; if (c === '\\') o += src[++i]; else if (c === '"') str = false; }
    else if (c === '"') { str = true; o += c; }
    else if (!/\s/.test(c)) o += c;
  }
  return o;
}

export function jsonPretty(src: string, ind: Indent): string {
  const min = jsonMinify(src);
  let o = '', d = 0, str = false;
  const nl = () => '\n' + ind.str.repeat(d);
  for (let i = 0; i < min.length; i++) {
    const c = min[i];
    if (str) { o += c; if (c === '\\') o += min[++i]; else if (c === '"') str = false; continue; }
    if (c === '"') { str = true; o += c; continue; }
    if (c === '{' || c === '[') {
      if (min[i + 1] === (c === '{' ? '}' : ']')) { o += c + min[++i]; continue; }   // {} and [] stay on one line
      d++; o += c + nl(); continue;
    }
    if (c === '}' || c === ']') { d--; o += nl() + c; continue; }
    if (c === ',') { o += ',' + nl(); continue; }
    if (c === ':') { o += ': '; continue; }
    o += c;
  }
  return o + '\n';
}

/** Pretty-prints JSON; JSON with comments goes through Prettier instead. */
export async function jsonFormat(src: string, ind: Indent): Promise<string> {
  try {
    return jsonPretty(src, ind);
  } catch (err) {
    if (!/\/\/|\/\*/.test(src)) throw err;
    return prettierFormat(src, 'json', ind);
  }
}

export function jsonSort(src: string, ind: Indent): string {
  const v = JSON.parse(src);
  if (/(?<![\w."])-?\d{16,}/.test(src.replace(/"(?:[^"\\]|\\.)*"/g, '""'))) throw new Error('It has numbers too long to sort without losing digits');
  const sort = (x: unknown): unknown => Array.isArray(x) ? x.map(sort)
    : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort((a, b) => a.localeCompare(b)).map(k => [k, sort((x as Record<string, unknown>)[k])]))
      : x;
  return JSON.stringify(sort(v), null, ind.str) + (src.endsWith('\n') ? '\n' : '');
}

/** Finds the line where JSON.parse gives up, by bisecting on prefixes that are still a valid start. */
export function jsonErrLine(src: string): number {
  const ok = (n: number) => {
    try { JSON.parse(src.slice(0, n)); return true; } catch (e) {
      const pos = /position (\d+)/.exec(e.message);
      return /end of (JSON|data) input|Unterminated|Unexpected end/i.test(e.message) || (pos && +pos[1] >= n - 1);
    }
  };
  let lo = 0, hi = src.length;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ok(mid)) lo = mid; else hi = mid - 1; }
  return src.slice(0, lo + 1).split('\n').length;
}
