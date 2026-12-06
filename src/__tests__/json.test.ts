import { describe, it, expect } from 'vitest';
import { jsonPretty, jsonMinify, jsonSort, jsonErrLine, jsonFormat } from '../format/json';

const two = { size: 2, tabs: false, str: '  ' };

describe('JSON tools', () => {
  it('pretty-prints without losing big numbers or key order', () => {
    expect(jsonPretty('{"b":1,"a":[1,{"n":12345678901234567890}],"e":{},"f":[]}', two)).toBe(
      '{\n  "b": 1,\n  "a": [\n    1,\n    {\n      "n": 12345678901234567890\n    }\n  ],\n  "e": {},\n  "f": []\n}\n');
  });
  it('keeps strings, escapes and spaces inside strings', () => {
    expect(jsonMinify('{ "a b" : "x \\" , y" }')).toBe('{"a b":"x \\" , y"}');
  });
  it('rejects invalid JSON', () => {
    expect(() => jsonPretty('{"a":}', two)).toThrow();
  });
  it('sorts keys at every level', () => {
    expect(jsonSort('{"b":{"d":1,"c":2},"a":0}', two)).toBe('{\n  "a": 0,\n  "b": {\n    "c": 2,\n    "d": 1\n  }\n}');
  });
  it('refuses to sort numbers that would lose digits', () => {
    expect(() => jsonSort('{"a":12345678901234567890}', two)).toThrow(/too long/);
  });
  it('finds the line of a syntax error', () => {
    expect(jsonErrLine('{\n  "a": 1,\n  "b": ,\n  "c": 3\n}')).toBe(3);
  });
  it('formats JSON with comments through Prettier', async () => {
    const out = await jsonFormat('{\n// note\n"a":1}', two);
    expect(out).toContain('// note');
    expect(out).toContain('"a": 1');
  });
});
