// Reading and writing text in the encodings Notepad++ users expect.

export type Encoding = 'UTF-8' | 'UTF-8 BOM' | 'UTF-16 LE' | 'UTF-16 BE' | 'Latin-1';

/**
 * Decodes file bytes. A BOM decides UTF-8 or UTF-16; otherwise strict UTF-8 is tried
 * before falling back to Windows-1252. Returns null for files that look binary.
 */
export function decode(b: Uint8Array): { text: string; enc: Encoding } | null {
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return { text: new TextDecoder().decode(b.subarray(3)), enc: 'UTF-8 BOM' };
  if (b[0] === 0xFF && b[1] === 0xFE) return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), enc: 'UTF-16 LE' };
  if (b[0] === 0xFE && b[1] === 0xFF) return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), enc: 'UTF-16 BE' };
  if (b.subarray(0, 8000).includes(0)) return null;
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), enc: 'UTF-8' };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(b), enc: 'Latin-1' };
  }
}

let latinMap: Map<string, number> | undefined;

/** Encodes text for saving. `lost` counts characters Latin-1 can't hold (written as "?"). */
export function encode(s: string, enc: Encoding): { bytes: Uint8Array<ArrayBuffer>; lost: number } {
  if (enc === 'UTF-8') return { bytes: new TextEncoder().encode(s), lost: 0 };
  if (enc === 'UTF-8 BOM') {
    const u = new TextEncoder().encode(s), o = new Uint8Array(u.length + 3);
    o.set([0xEF, 0xBB, 0xBF]); o.set(u, 3);
    return { bytes: o, lost: 0 };
  }
  if (enc.startsWith('UTF-16')) {
    const be = enc.endsWith('BE'), o = new Uint8Array(2 + s.length * 2);
    o[0] = be ? 0xFE : 0xFF; o[1] = be ? 0xFF : 0xFE;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      o[2 + 2 * i + (be ? 1 : 0)] = c & 255;
      o[2 + 2 * i + (be ? 0 : 1)] = c >> 8;
    }
    return { bytes: o, lost: 0 };
  }
  if (!latinMap) {
    latinMap = new Map();
    const d = new TextDecoder('windows-1252');
    for (let i = 0; i < 256; i++) latinMap.set(d.decode(new Uint8Array([i])), i);
  }
  const o = new Uint8Array(s.length);
  let lost = 0;
  for (let i = 0; i < s.length; i++) {
    const v = latinMap.get(s[i]);
    if (v === undefined) { o[i] = 63; lost++; } else o[i] = v;
  }
  return { bytes: o, lost };
}
