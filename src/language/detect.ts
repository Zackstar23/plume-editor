// Picking a tab's language: from the file name, from telltale lines, then by highlight.js scoring.
import { monaco } from '../editor/monaco';
import { aliasOf } from '../editor/editor';
import { active, langFor, cur, type Tab } from '../editor/tabs';
import { status } from '../editor/status';
import { toast } from '../ui/toast';
import { refreshMenus } from '../menu/menus';
import { persist } from '../session';
import { sniff, clues } from './clues';

/** highlight.js language → Monaco language. Only these are loaded and scored. */
const HL2MONACO: Record<string, string> = {
  bash: 'shell', shell: 'shell', c: 'c', cpp: 'cpp', csharp: 'csharp', java: 'java', javascript: 'javascript', typescript: 'typescript',
  python: 'python', ruby: 'ruby', go: 'go', rust: 'rust', kotlin: 'kotlin', swift: 'swift', php: 'php', sql: 'sql', json: 'json', xml: 'xml', yaml: 'yaml',
  markdown: 'markdown', css: 'css', scss: 'scss', less: 'less', lua: 'lua', perl: 'perl', r: 'r', objectivec: 'objective-c', vbnet: 'vb', ini: 'ini', graphql: 'graphql',
};

// static imports so the bundler can split each language into its own small file
const HL_LANGS: Record<string, () => Promise<{ default: unknown }>> = {
  bash: () => import('highlight.js/lib/languages/bash'), shell: () => import('highlight.js/lib/languages/shell'),
  c: () => import('highlight.js/lib/languages/c'), cpp: () => import('highlight.js/lib/languages/cpp'),
  csharp: () => import('highlight.js/lib/languages/csharp'), java: () => import('highlight.js/lib/languages/java'),
  javascript: () => import('highlight.js/lib/languages/javascript'), typescript: () => import('highlight.js/lib/languages/typescript'),
  python: () => import('highlight.js/lib/languages/python'), ruby: () => import('highlight.js/lib/languages/ruby'),
  go: () => import('highlight.js/lib/languages/go'), rust: () => import('highlight.js/lib/languages/rust'),
  kotlin: () => import('highlight.js/lib/languages/kotlin'), swift: () => import('highlight.js/lib/languages/swift'),
  php: () => import('highlight.js/lib/languages/php'), sql: () => import('highlight.js/lib/languages/sql'),
  json: () => import('highlight.js/lib/languages/json'), xml: () => import('highlight.js/lib/languages/xml'),
  yaml: () => import('highlight.js/lib/languages/yaml'), markdown: () => import('highlight.js/lib/languages/markdown'),
  css: () => import('highlight.js/lib/languages/css'), scss: () => import('highlight.js/lib/languages/scss'),
  less: () => import('highlight.js/lib/languages/less'), lua: () => import('highlight.js/lib/languages/lua'),
  perl: () => import('highlight.js/lib/languages/perl'), r: () => import('highlight.js/lib/languages/r'),
  objectivec: () => import('highlight.js/lib/languages/objectivec'), vbnet: () => import('highlight.js/lib/languages/vbnet'),
  ini: () => import('highlight.js/lib/languages/ini'), graphql: () => import('highlight.js/lib/languages/graphql'),
};

type HLJS = typeof import('highlight.js/lib/core').default;
let hljsP: Promise<HLJS> | null = null;
/** Loads highlight.js and the languages above, once. */
export function loadDetector(): Promise<HLJS> {
  return hljsP ||= (async () => {
    const hljs = (await import('highlight.js/lib/core')).default;
    const mods = await Promise.all(Object.entries(HL_LANGS).map(async ([name, load]) => [name, (await load()).default] as const));
    for (const [name, lang] of mods) hljs.registerLanguage(name, lang as Parameters<HLJS['registerLanguage']>[1]);
    return hljs;
  })();
}

const has = (id: string) => monaco.languages.getLanguages().some(l => l.id === id);

export async function detectContent(text: string): Promise<{ id: string; sure: boolean }> {
  const strong = sniff(text) || clues(text);
  if (strong && has(strong)) return { id: strong, sure: true };
  if (text.trim().length < 12) return { id: 'plaintext', sure: false };
  let hljs: HLJS;
  try { hljs = await loadDetector(); } catch { return { id: 'plaintext', sure: false }; }
  const sample = text.length > 12000 ? text.slice(0, 12000) : text;
  const r = hljs.highlightAuto(sample, Object.keys(HL2MONACO));
  let id = HL2MONACO[r.language] || 'plaintext';
  if (id === 'xml' && /<(html|head|body|div|span|p|a|script|style|!doctype)[\s>]/i.test(sample)) id = 'html';
  if (id === 'c' && /\b(std::|class|namespace|template|cout|#include\s*<(iostream|vector|string)>)/.test(sample)) id = 'cpp';
  if (!has(id) || r.relevance < 4) return { id: 'plaintext', sure: false };
  return { id, sure: r.relevance >= 10 };
}

export async function setLang(id: string): Promise<void> {
  const t = active();
  if (!t) return;
  if (id === 'auto') {
    t.langLocked = false;
    id = langFor(t.name);
    if (id === 'plaintext') {
      const r = await detectContent(t.model.getValue());
      id = r.id;
      toast(r.id === 'plaintext' ? 'Couldn’t tell the language from this text. Pick one from the Language menu.' : `Detected ${aliasOf(id)}${r.sure ? '' : ' (best guess)'}`);
    } else toast(`Language: ${aliasOf(id)} (from the file name)`);
  } else t.langLocked = true;   // a language picked by hand is never overridden
  monaco.editor.setModelLanguage(t.model, id);
  status(); refreshMenus(); persist();
}

/** Used on paste into a new tab, and for opened files whose name says nothing. */
export async function autoDetect(t: Tab, quiet = false): Promise<void> {
  if (!t || t.langLocked || t.model.isDisposed() || t.model.getLanguageId() !== 'plaintext') return;
  const r = await detectContent(t.model.getValue());
  if (r.id === 'plaintext' || t.langLocked || t.model.isDisposed() || t.model.getLanguageId() !== 'plaintext') return;
  monaco.editor.setModelLanguage(t.model, r.id);
  if (t.id === cur) { status(); refreshMenus(); }
  persist();
  if (!quiet) toast(`Detected ${aliasOf(r.id)}. Change it in the Language menu if that’s wrong.`);
}
