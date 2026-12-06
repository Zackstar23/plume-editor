// Strong signals that settle a file's language before any statistical guess. Pure functions, unit-tested.

/** Shebangs, XML/HTML preambles, JSON, SQL and Markdown headings at the top of the text. */
export function sniff(text: string): string | null {
  const h = text.slice(0, 600).trimStart();
  if (/^<\?xml/.test(h)) return 'xml';
  if (/^<!doctype html|^<html/i.test(h)) return 'html';
  if (/^#!.*\b(bash|sh|zsh)\b/.test(h)) return 'shell';
  if (/^#!.*python/.test(h)) return 'python';
  if (/^#!.*node/.test(h)) return 'javascript';
  if (/^[{[]/.test(h)) { try { JSON.parse(text); return 'json'; } catch { /* not JSON after all */ } }
  if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|WITH)\s/i.test(h)) return 'sql';
  if (/^#{1,6} /.test(h)) return 'markdown';
  return null;
}

/** Telltale lines that settle the common cases highlight.js mixes up (C vs C++, Java vs C#, …). */
export function clues(t: string): string | null {
  const x = t.slice(0, 12000);
  if (/^<\?php/.test(x.trimStart())) return 'php';
  if (/^\s*#include\s*[<"]/m.test(x)) return /\b(std::|class\s+\w+|namespace|template\s*<|cout|cin|vector<)/.test(x) ? 'cpp' : 'c';
  if (/^\s*using\s+System(\.[\w.]+)?;/m.test(x) || /\bConsole\.Write(Line)?\(/.test(x) || /\{\s*get;\s*(private\s+)?set;\s*\}/.test(x)) return 'csharp';
  if (/^\s*package\s+[\w.]+;\s*$/m.test(x) || /^\s*import\s+java(x)?\./m.test(x) || /\bSystem\.out\.print/.test(x) || /\bpublic\s+static\s+void\s+main\s*\(\s*String/.test(x)) return 'java';
  if (/^package\s+\w+\s*$/m.test(x) && /\bfunc\s/.test(x)) return 'go';
  if (/\bfn\s+\w+\s*(<[^>]*>)?\s*\(/.test(x) && /\b(let\s+mut|println!|impl\s|use\s+std::|->)/.test(x)) return 'rust';
  if (/^\s*(def|class)\s+\w+[^\n{;]*:\s*$/m.test(x) && !/[{};]\s*$/m.test(x)) return 'python';
  if (/^\s*(from\s+[\w.]+\s+)?import\s+[\w., ]+$/m.test(x) && /^\s*(def|print\(|if __name__)/m.test(x)) return 'python';
  if (/\b(interface|type)\s+\w+\s*(=|\{)/.test(x) && /:\s*(string|number|boolean|void)\b/.test(x)) return 'typescript';
  return null;
}
