import { describe, it, expect } from 'vitest';
import { decode, encode } from '../editor/encoding';

describe('encodings', () => {
  it('round-trips every encoding', () => {
    for (const enc of ['UTF-8', 'UTF-8 BOM', 'UTF-16 LE', 'UTF-16 BE'] as const) {
      const { bytes } = encode('héllo → 世界', enc);
      expect(decode(bytes)).toEqual({ text: 'héllo → 世界', enc });
    }
  });
  it('falls back to Latin-1 for bytes that are not UTF-8', () => {
    expect(decode(new Uint8Array([0x63, 0x61, 0x66, 0xE9]))).toEqual({ text: 'café', enc: 'Latin-1' });
  });
  it('counts characters Latin-1 cannot hold', () => {
    const { bytes, lost } = encode('café 世', 'Latin-1');
    expect(lost).toBe(1);
    expect([...bytes]).toEqual([0x63, 0x61, 0x66, 0xE9, 0x20, 0x3F]);
  });
  it('refuses binary files', () => {
    expect(decode(new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0, 0, 0]))).toBeNull();
  });
});
