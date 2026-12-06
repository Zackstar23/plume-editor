// Format document / selection, JSON and XML tools, and text conversions, applied to the editor.
import { monaco } from '../editor/monaco';
import { editor, aliasOf, applyText } from '../editor/editor';
import { active } from '../editor/tabs';
import { toast } from '../ui/toast';
import { setLang } from '../language/detect';
import { PRETTIER, SQL, prettierFormat, sqlFormat, type Indent } from './prettier';
import { jsonFormat, jsonErrLine } from './json';
import { xmlPretty, xmlError } from './xml';

type ParseError = Error & { loc?: { start?: { line?: number } } };

export function indOf(m: monaco.editor.ITextModel): Indent {
  const o = m.getOptions();
  return { size: o.tabSize, tabs: !o.insertSpaces, str: o.insertSpaces ? ' '.repeat(o.tabSize) : '\t' };
}

/** Formats text in a language, or returns null if Plume has no formatter for it. */
async function formatText(src: string, lang: string, ind: Indent): Promise<string | null> {
  if (PRETTIER[lang] && lang !== 'json') {
    const busy = setTimeout(() => toast('Loading the formatter…'), 400);
    try { return await prettierFormat(src, lang, ind); } finally { clearTimeout(busy); }
  }
  if (SQL[lang]) return sqlFormat(src, lang, ind);
  if (lang === 'xml') return xmlPretty(src, ind);
  if (lang === 'json') return jsonFormat(src, ind);
  return null;
}

/** Turns a parser error into a line number in the file. */
function errLine(err: ParseError, m: monaco.editor.ITextModel, base: number): number | null {
  let line = err.loc?.start?.line;
  if (!line) { const mm = /line (\d+)/i.exec(err.message); if (mm) line = +mm[1]; }
  if (!line) {
    const mm = /position (\d+)/i.exec(err.message);
    if (mm) line = m.getPositionAt(m.getOffsetAt({ lineNumber: base, column: 1 }) + +mm[1]).lineNumber - base + 1;
  }
  return line ? base + line - 1 : null;
}

/** Shows a short error and jumps to the line it points at. */
function showError(err: ParseError, m: monaco.editor.ITextModel, base: number, what: string): void {
  const line = errLine(err, m, base);
  const msg = String(err.message || err).split('\n')[0].replace(/\s*\(\d+:\d+\)$/, '').replace(/,\s*".*$/, '').replace(/ in JSON at position \d+.*$/, '').slice(0, 140);
  toast(`${what}: ${msg}${line ? ` (line ${line})` : ''}`);
  if (line) { editor.revealLineInCenter(line); editor.setPosition({ lineNumber: line, column: 1 }); editor.focus(); }
}

export async function format(selOnly: boolean): Promise<void> {
  const t = active(), m = t.model, lang = m.getLanguageId(), s = editor.getSelection();
  if (selOnly && s.isEmpty()) return toast('Select some text first');
  const range = selOnly ? s : m.getFullModelRange(), src = m.getValueInRange(range);
  let out: string | null;
  try { out = await formatText(src, lang, indOf(m)); }
  catch (err) { return showError(err, m, range.startLineNumber, `Can’t format: the ${aliasOf(lang)} has an error`); }
  if (out == null) {
    const act = editor.getAction('editor.action.formatDocument');
    if (!selOnly && act?.isSupported()) { await act.run(); return toast('Formatted'); }
    return toast(`No formatter for ${aliasOf(lang)} yet. Plume formats JavaScript, TypeScript, JSON, HTML, CSS, SCSS, Less, Markdown, YAML, GraphQL, SQL and XML.`);
  }
  if (selOnly) out = out.replace(/\n$/, '');
  if (out === src) return toast('Already tidy');
  applyText(range, out, 'format');
  toast(`Formatted as ${aliasOf(lang)}`);
}

/** Applies fn to the whole file, or to the selection if there is one. */
export async function textOp(fn: (src: string, ind: Indent) => string | Promise<string>, what: 'JSON' | 'XML'): Promise<void> {
  const m = editor.getModel(), s = editor.getSelection(), range = s.isEmpty() ? m.getFullModelRange() : s, src = m.getValueInRange(range);
  try {
    const out = await fn(src, indOf(m));
    if (out === src) return toast('Nothing to change');
    applyText(range, out, 'format');
    if (m.getLanguageId() === 'plaintext' && s.isEmpty()) setLang(what.toLowerCase());
  } catch (err) { showError(err, m, range.startLineNumber, `Not valid ${what}`); }
}

/** Converts each selection (or the whole file) with fn, e.g. Base64 encode. */
export function convOp(fn: (s: string) => unknown): void {
  const m = editor.getModel();
  let sels: monaco.IRange[] = editor.getSelections().filter(x => !x.isEmpty());
  if (!sels.length) sels = [m.getFullModelRange()];
  try {
    const edits = sels.map(range => ({ range, text: String(fn(m.getValueInRange(range))) }));
    editor.pushUndoStop(); editor.executeEdits('convert', edits); editor.pushUndoStop();
  } catch (err) { toast(`Can’t convert this text: ${String(err.message || err).split('\n')[0]}`); }
}

export function check(kind: 'json' | 'xml'): void {
  const m = editor.getModel(), s = editor.getSelection(), range = s.isEmpty() ? m.getFullModelRange() : s, src = m.getValueInRange(range);
  if (!src.trim()) return toast('Nothing to check');
  if (kind === 'json') {
    try { JSON.parse(src); toast('Valid JSON ✓'); } catch (err) {
      if (!err.message.match(/line \d+|position \d+/)) { const ln = jsonErrLine(src); if (ln) err.loc = { start: { line: ln } }; }
      showError(err, m, range.startLineNumber, 'Not valid JSON');
    }
  } else {
    const err = xmlError(src);
    if (err) showError(err, m, range.startLineNumber, 'Not valid XML'); else toast('Valid XML ✓');
  }
}
