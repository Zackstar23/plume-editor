// Find and replace across every open tab.
import { monaco } from '../editor/monaco';
import { editor } from '../editor/editor';
import { tabs, select, type Tab } from '../editor/tabs';
import { $, esc } from '../dom';
import { O } from '../state';
import { persist } from '../session';

interface Hit { id: number; r: monaco.IRange }
let hits: Hit[] = [];

const query = () => $<HTMLInputElement>('#fq').value;

export function toggleFind(): void {
  const on = !document.body.classList.contains('findall');
  document.body.classList.toggle('findall', on);
  if (!on) { editor.focus(); return; }
  const s = editor.getSelection(), m = editor.getModel();
  const fq = $<HTMLInputElement>('#fq');
  if (s && !s.isEmpty() && s.startLineNumber === s.endLineNumber) fq.value = m.getValueInRange(s);
  fq.focus(); fq.select();
}

function matchesIn(t: Tab): monaco.editor.FindMatch[] {
  const q = query();
  if (!q) return [];
  const sep = O.fword ? editor.getOption(monaco.editor.EditorOption.wordSeparators) : null;
  return t.model.findMatches(q, false, O.frx, O.fcase, sep, O.frx, 5000);
}

function checkQuery(): boolean {
  if (!O.frx) return true;
  try { new RegExp(query()); return true; } catch (err) { $('#fsum').textContent = 'Invalid pattern: ' + err.message; return false; }
}

function findAll(): void {
  if (!checkQuery()) return;
  hits = [];
  let html = '', total = 0, files = 0;
  for (const t of tabs) {
    const ms = matchesIn(t);
    if (!ms.length) continue;
    files++; total += ms.length;
    html += `<h4>${esc(t.path || t.name)} · ${ms.length}</h4>`;
    for (const m of ms.slice(0, 1000)) {
      const r = m.range, line = t.model.getLineContent(r.startLineNumber), from = Math.max(0, r.startColumn - 41);
      const endC = r.endLineNumber === r.startLineNumber ? r.endColumn - 1 : line.length;
      html += `<button type="button" data-h="${hits.length}"><u>Ln ${r.startLineNumber}</u>${from ? '…' : ''}${esc(line.slice(from, r.startColumn - 1))}<mark>${esc(line.slice(r.startColumn - 1, endC))}</mark>${esc(line.slice(endC, endC + 160))}</button>`;
      hits.push({ id: t.id, r });
    }
  }
  $('#fres').innerHTML = html || '<div class="side-msg">No matches in any open tab.</div>';
  $('#fsum').textContent = query() ? `${total.toLocaleString()} match${total === 1 ? '' : 'es'} in ${files} tab${files === 1 ? '' : 's'}` : '';
}

function replaceAll(): void {
  if (!query() || !checkQuery()) return;
  const rep = $<HTMLInputElement>('#fr').value;
  let n = 0, files = 0;
  for (const t of tabs) {
    const ms = matchesIn(t);
    if (!ms.length) continue;
    const edits = ms.map(m => ({ range: m.range, text: O.frx ? t.model.getValueInRange(m.range).replace(new RegExp(query(), O.fcase ? '' : 'i'), rep) : rep }));
    t.model.pushStackElement();
    t.model.pushEditOperations([], edits, () => null);
    t.model.pushStackElement();
    n += ms.length; files++;
  }
  findAll();
  $('#fsum').textContent = `Replaced ${n.toLocaleString()} in ${files} tab${files === 1 ? '' : 's'} · ⌘Z undoes it per tab`;
}

export function initFindAll(): void {
  for (const k of ['fcase', 'fword', 'frx'] as const) {
    const b = $('#' + k);
    b.classList.toggle('on', !!O[k]);
    b.onclick = () => { O[k] = !O[k]; b.classList.toggle('on', O[k]); persist(); if (query()) findAll(); };
  }
  $('#fclose').onclick = toggleFind;
  $('#fgo').onclick = () => findAll();
  $('#fq').onkeydown = e => { if (e.key === 'Enter') findAll(); };
  $('#fr').onkeydown = e => { if (e.key === 'Enter') replaceAll(); };
  $('#frep').onclick = () => replaceAll();
  $('#fres').onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-h]');
    if (!b) return;
    const h = hits[+b.dataset.h];
    if (!tabs.some(t => t.id === h.id)) return;
    select(h.id);
    editor.setSelection(h.r);
    editor.revealRangeInCenterIfOutsideViewport(h.r);
    editor.focus();
  };
}
