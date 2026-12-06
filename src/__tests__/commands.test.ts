import { describe, it, expect } from 'vitest';
import { fill, parseLoc, endLine, missingTool, norm, RUN_DEFAULT, bitsStdcpp } from '../runner/commands';
import { nativeAccelerator } from '../menu/accelerator';

const P = { file: '/w/a b.cpp', dir: '/w', name: 'a b', out: '/t/bin/1-a_b', inc: '/t/include' };

describe('run commands', () => {
  it('fills placeholders', () => {
    expect(fill(RUN_DEFAULT.cpp.compile, P)).toBe('clang++ -std=c++20 -O2 -Wall -Wextra -I"/t/include" -o "/t/bin/1-a_b" "/w/a b.cpp"');
  });
  it('provides bits/stdc++.h with guarded includes', () => {
    expect(bitsStdcpp()).toContain('#if __has_include(<vector>)\n#include <vector>\n#endif');
  });
});

describe('compiler output', () => {
  it.each([
    ['/w/a.cpp:12:5: error: use of undeclared identifier \'x\'', '/w/a.cpp', { line: 12, col: 5, sev: 'error' }],
    ['/w/a.cpp:3:1: warning: unused variable', '/w/a.cpp', { line: 3, col: 1, sev: 'warning' }],
    ['Main.java:7: error: \';\' expected', '/w/Main.java', { line: 7, col: 1, sev: 'error' }],
    ['/w/p.cs(4,9): error CS1002: ; expected [/w/p.csproj]', '/w/p.cs', { line: 4, col: 9, sev: 'error' }],
    ['  File "/w/s.py", line 8, in <module>', '/w/s.py', { line: 8, col: 1, sev: 'error' }],
    ['  --> /w/m.rs:2:9', '/w/m.rs', { line: 2, col: 9, sev: 'error' }],
    ['/w/m.go:5:2: undefined: x', '/w/m.go', { line: 5, col: 2, sev: 'error' }],
  ])('%s', (line, file, want) => {
    expect(parseLoc(line, file)).toMatchObject(want);
  });
  it('ignores errors in other files', () => {
    expect(parseLoc('/usr/include/x.h:1:1: error: boom', '/w/a.cpp')).toBeNull();
  });
});

describe('run results', () => {
  const base = { out: '', err: '', code: 0, signal: null, error: null, killed: null, ms: 12 };
  it('describes how a run ended', () => {
    expect(endLine(base, 10)).toEqual(['\n✓ Exited normally in 12 ms', 'ok']);
    expect(endLine({ ...base, killed: 'time' }, 10)[0]).toContain('10 s');
    expect(endLine({ ...base, code: null, signal: 'SIGSEGV' }, 10)[0]).toContain('segmentation fault');
    expect(endLine({ ...base, code: 3 }, 10)).toEqual(['\n■ Exited with code 3 after 12 ms', 'bad']);
  });
  it('spots a missing compiler', () => {
    expect(missingTool({ code: 127, err: '' })).toBe(true);
    expect(missingTool({ code: 1, err: 'xcrun: error: invalid active developer path' })).toBe(true);
    expect(missingTool({ code: 1, err: 'a.cpp:1:1: error' })).toBe(false);
  });
  it('compares output like a judge', () => {
    expect(norm('1 2 \r\n3\n\n')).toBe(norm('1 2\n3'));
  });
});

describe('native menu shortcuts', () => {
  it('names punctuation keys and leaves Alt-only shortcuts to the page', () => {
    expect(nativeAccelerator('CmdOrCtrl+=')).toBe('CmdOrCtrl+Equal');
    expect(nativeAccelerator('CmdOrCtrl+.')).toBe('CmdOrCtrl+Period');
    expect(nativeAccelerator('CmdOrCtrl+Shift+F')).toBe('CmdOrCtrl+Shift+F');
    expect(nativeAccelerator('Shift+Alt+F')).toBeUndefined();
    expect(nativeAccelerator('')).toBeUndefined();
  });
});
