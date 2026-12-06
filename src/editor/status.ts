// Status bar: cursor position, selection, size, and the line ending / encoding / indent / language pickers.
import { monaco } from './monaco';
import { editor } from './editor';
import { active, renderTabs } from './tabs';
import type { Encoding } from './encoding';
import { $ } from '../dom';
import { persist } from '../session';
import { toast } from '../ui/toast';
import { run, setIndent } from '../actions';
import { setLang } from '../language/detect';

export function status(): void {
  const t = active();
  if (!t || !editor) return;
  const m = t.model, p = editor.getPosition() || { lineNumber: 1, column: 1 };
  $('#pos').textContent = `Ln ${p.lineNumber}, Col ${p.column}`;
  const sels = editor.getSelections() || [], chars = sels.reduce((n, x) => n + m.getValueLengthInRange(x), 0);
  $('#sel').textContent = chars ? `${chars.toLocaleString()} selected${sels.length > 1 ? ` in ${sels.length} cursors` : ''}` : (sels.length > 1 ? `${sels.length} cursors` : '');
  $('#len').textContent = `${m.getLineCount().toLocaleString()} lines · ${m.getValueLength().toLocaleString()} chars`;
  $<HTMLSelectElement>('#seol').value = m.getEOL() === '\r\n' ? 'CRLF' : 'LF';
  $<HTMLSelectElement>('#senc').value = t.enc;
  $<HTMLSelectElement>('#slang').value = m.getLanguageId();
  const o = m.getOptions();
  $<HTMLSelectElement>('#sind').value = !o.insertSpaces ? 'tab' : ['s2', 's4', 's8'].includes('s' + o.tabSize) ? 's' + o.tabSize : 's4';
}

export function initStatusBar(): void {
  $<HTMLSelectElement>('#seol').onchange = e => {
    const t = active();
    t.model.pushEOL((e.target as HTMLSelectElement).value === 'CRLF' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
    t.force = true; t.wasDirty = true;
    renderTabs(); persist(); editor.focus();
  };
  $<HTMLSelectElement>('#senc').onchange = e => {
    const t = active();
    t.enc = (e.target as HTMLSelectElement).value as Encoding;
    t.force = true; t.wasDirty = true;
    renderTabs(); persist(); toast(`Will save as ${t.enc}`); editor.focus();
  };
  $<HTMLSelectElement>('#slang').onchange = e => { setLang((e.target as HTMLSelectElement).value); editor.focus(); };
  $<HTMLSelectElement>('#sind').onchange = e => {
    const v = (e.target as HTMLSelectElement).value;
    if (v === 'tab') run('indTab'); else setIndent(+v.slice(1), true);
    editor.focus();
  };
}
