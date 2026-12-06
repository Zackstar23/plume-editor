// How each language is compiled and run, and how to read the compiler's output. Pure, unit-tested.

export interface RunCommand { compile: string; run: string }

/** Placeholders: {file} the file, {dir} its folder, {name} its name, {out} a temporary program path, {inc} Plume's include folder. */
export const RUN_DEFAULT: Record<string, RunCommand> = {
  cpp: { compile: 'clang++ -std=c++20 -O2 -Wall -Wextra -I"{inc}" -o "{out}" "{file}"', run: '"{out}"' },
  c: { compile: 'clang -std=c17 -O2 -Wall -o "{out}" "{file}" -lm', run: '"{out}"' },
  python: { compile: '', run: 'python3 "{file}"' },
  java: { compile: '', run: 'java "{file}"' },
  javascript: { compile: '', run: 'node "{file}"' },
  typescript: { compile: '', run: 'npx --yes tsx "{file}"' },
  csharp: { compile: '', run: 'dotnet run "{file}"' },
  go: { compile: '', run: 'go run "{file}"' },
  rust: { compile: 'rustc -O -o "{out}" "{file}"', run: '"{out}"' },
  shell: { compile: '', run: 'bash "{file}"' },
  ruby: { compile: '', run: 'ruby "{file}"' },
  php: { compile: '', run: 'php "{file}"' },
  swift: { compile: 'swiftc -O -o "{out}" "{file}"', run: '"{out}"' },
  kotlin: { compile: 'kotlinc "{file}" -include-runtime -d "{out}.jar"', run: 'java -jar "{out}.jar"' },
};

/** File extension for an unsaved tab written to a temporary file. */
export const EXT: Record<string, string> = {
  cpp: 'cpp', c: 'c', python: 'py', java: 'java', javascript: 'js', typescript: 'ts', csharp: 'cs', go: 'go', rust: 'rs', shell: 'sh', ruby: 'rb', php: 'php', swift: 'swift', kotlin: 'kt',
};

export const INSTALL: Record<string, string> = {
  cpp: 'C and C++ need Apple’s command-line tools. Open Terminal and run: xcode-select --install',
  c: 'C and C++ need Apple’s command-line tools. Open Terminal and run: xcode-select --install',
  python: 'Python 3 comes with Apple’s command-line tools (xcode-select --install), or get it from python.org.',
  java: 'Install a JDK 11 or newer, for example: brew install openjdk',
  javascript: 'Install Node.js from nodejs.org, or: brew install node',
  typescript: 'Needs Node.js (brew install node). tsx is downloaded by npx on the first run.',
  csharp: 'Needs the .NET 10 SDK, which can run a single .cs file. Get it from dotnet.microsoft.com.',
  go: 'Install Go: brew install go', rust: 'Install Rust from rustup.rs',
  swift: 'Needs Xcode or Apple’s command-line tools.', ruby: 'Ruby: brew install ruby', php: 'PHP: brew install php', kotlin: 'Kotlin: brew install kotlin',
};

/** Headers for Plume's <bits/stdc++.h>, which Apple's clang doesn't ship. */
export const STDCPP = ['algorithm', 'array', 'bitset', 'cassert', 'cctype', 'cfloat', 'chrono', 'climits', 'cmath', 'complex', 'cstdint', 'cstdio', 'cstdlib', 'cstring', 'ctime', 'deque', 'functional', 'iomanip', 'iostream', 'iterator', 'limits', 'list', 'map', 'memory', 'numeric', 'optional', 'queue', 'random', 'set', 'sstream', 'stack', 'string', 'string_view', 'tuple', 'type_traits', 'unordered_map', 'unordered_set', 'utility', 'valarray', 'variant', 'vector', 'bit', 'numbers', 'compare', 'concepts', 'span', 'ranges', 'fstream', 'cinttypes', 'regex', 'atomic', 'thread', 'mutex'];

export function bitsStdcpp(): string {
  return '// Added by Plume: the usual standard headers\n#pragma once\n' + STDCPP.map(h => `#if __has_include(<${h}>)\n#include <${h}>\n#endif`).join('\n') + '\n';
}

export interface RunPaths { file: string; dir: string; name: string; out: string; inc: string }

export function fill(cmd: string, P: RunPaths): string {
  return cmd.replace(/\{(file|dir|name|out|inc)\}/g, (_m, k: keyof RunPaths) => P[k]);
}

export interface Loc { line: number; col: number; sev: 'error' | 'warning' | 'note'; msg: string }

/** clang/gcc, javac, dotnet, Python tracebacks, rustc, go and Node stack frames. */
const LOC = [
  /^(.+?):(\d+):(\d+): (fatal error|error|warning|note): (.*)$/,
  /^(.+?\.java):(\d+): (error|warning): (.*)$/,
  /^(.+?\.cs)\((\d+),(\d+)\): (error|warning) \w+: (.*?)(?: \[.*\])?$/,
  /^\s*File "(.+?)", line (\d+)/,
  /^\s*--> (.+?):(\d+):(\d+)$/,
  /^(.+?\.go):(\d+):(\d+): (.*)$/,
  /^\s+at .*\((.+?):(\d+):(\d+)\)$/,
];

const base = (p: string) => p.split('/').pop();

/** Reads "file:line:col: error: …" style lines that point into `file`. */
export function parseLoc(line: string, file: string): Loc | null {
  for (const re of LOC) {
    const m = re.exec(line);
    if (!m) continue;
    const f = m[1];
    if (!(f === file || f.endsWith('/' + base(file)) || f === base(file))) return null;
    const ln = +m[2], col = /^\d+$/.test(m[3] || '') ? +m[3] : 1;
    const sev = /warning/.test(line) ? 'warning' : /note/.test(m[4] || '') ? 'note' : 'error';
    return { line: ln, col, sev, msg: (m[5] || m[4] || m[3] || '').toString() };
  }
  return null;
}

export const SIG: Record<string, string> = {
  SIGSEGV: 'segmentation fault: often an index out of range, a null pointer or very deep recursion',
  SIGABRT: 'aborted: an assert failed or an exception wasn’t caught',
  SIGFPE: 'arithmetic error, such as dividing by zero',
  SIGBUS: 'bus error: bad memory access',
  SIGILL: 'illegal instruction',
};

export interface Outcome {
  out: string; err: string; code: number | null; signal: string | null; error: Error | null;
  killed: 'time' | 'output' | 'stop' | null; ms: number;
}

/** The last line of a run, and its style: ok, bad or i (info). */
export function endLine(r: Outcome, limitS: number): [string, 'ok' | 'bad' | 'i'] {
  if (r.killed === 'time') return [`\n■ Stopped: still running after ${limitS} s (time limit). An endless loop, or the program waiting for more input?`, 'bad'];
  if (r.killed === 'output') return ['\n■ Stopped: printed more than 2 MB of output.', 'bad'];
  if (r.killed === 'stop') return [`\n■ Stopped by you after ${r.ms} ms.`, 'i'];
  if (r.error) return [`\n■ Couldn’t start it: ${r.error.message}`, 'bad'];
  if (r.signal) return [`\n■ Crashed after ${r.ms} ms: ${r.signal}${SIG[r.signal] ? ' (' + SIG[r.signal] + ')' : ''}`, 'bad'];
  return r.code === 0 ? [`\n✓ Exited normally in ${r.ms} ms`, 'ok'] : [`\n■ Exited with code ${r.code} after ${r.ms} ms`, 'bad'];
}

/** The compiler or interpreter isn't installed. */
export function missingTool(r: Pick<Outcome, 'code' | 'err'>): boolean {
  return r.code === 127 || /command not found|No such file or directory.*(clang|java|python|node|dotnet)|xcrun: error|invalid active developer path|No developer tools|Unable to locate a Java Runtime/i.test(r.err);
}

/** Output comparison ignores CRLF, trailing spaces and trailing blank lines, like most judges. */
export function norm(s: string): string {
  return s.replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');
}
