// The run panel: stdin box, test cases and output. Input and tests are saved per file.
import { monaco } from '../editor/monaco';
import { editor, aliasOf } from '../editor/editor';
import { active, tabs, select, cur, fileKey, type Tab } from '../editor/tabs';
import { $, esc } from '../dom';
import { RUN_KEY } from '../state';
import { refreshMenus } from '../menu/menus';
import { run } from '../actions';
import { RUN_DEFAULT, parseLoc, type RunCommand } from './commands';
import { stopRun, editCommands } from './run';
import { isApp } from '../platform/runtime';

export interface TestCase { in: string; out: string; res?: 'pass' | 'fail' | 'err' | 'ran'; ms?: number }
interface FileRunData { input: string; tests: TestCase[] }

/** Saved run state: per-file input and tests, custom commands, and the panel's layout. */
export const RS: { files: Record<string, FileRunData>; cmds: Record<string, RunCommand>; open: boolean; h: number; view: 'in' | 'tests' } =
  { files: {}, cmds: {}, open: false, h: 300, view: 'in' };

let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function saveRS(): void {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(RUN_KEY, JSON.stringify(RS)); } catch { /* storage full */ } }, 300);
}

export function cmdFor(lang: string): RunCommand | undefined { return RS.cmds[lang] || RUN_DEFAULT[lang]; }
export function fdata(t: Tab): FileRunData { return (RS.files[fileKey(t)] ||= { input: '', tests: [] }); }

/** Keeps a file's input and tests when it's renamed or saved under a new name. */
export function moveRunData(oldKey: string, t: Tab): void {
  const k = fileKey(t);
  if (oldKey !== k && RS.files[oldKey] && !RS.files[k]) { RS.files[k] = RS.files[oldKey]; delete RS.files[oldKey]; saveRS(); }
}

/** The tab whose program is (or was last) running, so error links jump to the right file. */
export let runTab: number | null = null;
export function setRunTab(id: number): void { runTab = id; }

export function setRun(open: boolean): void {
  RS.open = open;
  document.body.classList.toggle('runopen', open);
  saveRS(); refreshMenus();
  if (open) runPanelSync(); else editor?.focus();
}

export function setRunView(v: 'in' | 'tests'): void {
  RS.view = v; saveRS();
  document.querySelectorAll<HTMLElement>('.rtabs button').forEach(b => b.classList.toggle('sel', b.dataset.v === v));
  $('#rvin').hidden = v !== 'in';
  $('#rvtests').hidden = v !== 'tests';
}

/** Shows the current tab's input, tests and run command. */
export function runPanelSync(): void {
  const t = active();
  if (!t || !editor) return;
  const d = fdata(t), lang = t.model.getLanguageId(), c = cmdFor(lang);
  const rin = $<HTMLTextAreaElement>('#rin');
  if (document.activeElement !== rin) rin.value = d.input;
  $('.rtabs [data-v=tests]').textContent = d.tests.length ? `Tests (${d.tests.length})` : 'Tests';
  setRunView(RS.view);
  $('#rstat').textContent = `${aliasOf(lang)} · ${c ? (c.compile || c.run).split(' ')[0].replace(/"/g, '') : 'no run command yet'}`;
  if (!document.querySelector('#rtl .tc textarea:focus')) renderTests();
  const R = $('#rout');
  if (!R.childNodes.length) {
    R.innerHTML = `<span class="empty">${isApp
      ? 'Press ⌘R to run this file. Put its input in the Input box, or add test cases with expected output and press ⇧⌘R.'
      : 'Running code needs the Plume Mac app, because it uses the compilers installed on your Mac. Get it with Download for Mac at the top right.'}</span>`;
  }
}

export function renderTests(): void {
  const t = active();
  if (!t) return;
  const d = fdata(t);
  const label = { pass: 'Passed', fail: 'Failed', err: 'Error', ran: 'Ran' };
  $('#rtl').innerHTML = d.tests.map((x, i) => `<div class="tc" data-i="${i}"><div class="tch">Test ${i + 1}${x.res ? `<span class="badge ${x.res}">${label[x.res]}</span>` : ''}<span class="tms">${x.ms != null ? x.ms + ' ms' : ''}</span><button type="button" class="tdel" title="Delete this test" aria-label="Delete test ${i + 1}">×</button></div><div class="tcl"><span>Input</span><span>Expected output</span></div><div class="tcb"><textarea data-f="in" spellcheck="false" placeholder="Input">${esc(x.in)}</textarea><textarea data-f="out" spellcheck="false" placeholder="Expected output">${esc(x.out)}</textarea></div></div>`).join('')
    + '<button type="button" id="radd">+ Add test case</button>';
}

export function addTest(): void {
  const t = active();
  if (!t) return;
  const d = fdata(t);
  d.tests.push({ in: d.tests.length ? '' : d.input, out: '' });   // the first test starts from the Input box
  saveRS(); setRunView('tests'); runPanelSync(); renderTests();
  const tas = document.querySelectorAll<HTMLTextAreaElement>('#rtl .tc:last-of-type textarea');
  tas[tas[0].value ? 1 : 0]?.focus();
}

// ---------- output
const out = () => $('#rout');
export function rclear(): void { out().innerHTML = ''; }
export function rput(text: string, cls?: string): void {
  if (!text) return;
  const el = document.createElement('span');
  if (cls) el.className = cls;
  el.textContent = text;
  const R = out();
  R.appendChild(el);
  R.scrollTop = R.scrollHeight;
}
export function rblock(text: string, cls?: string): void {
  const el = document.createElement('span');
  el.className = 'blk' + (cls ? ' ' + cls : '');
  el.textContent = text === '' ? '(nothing)' : text;
  out().appendChild(el);
}

/** Prints stderr with file:line links that jump into the editor, and collects editor markers. */
export function rerr(text: string, file: string, markers?: monaco.editor.IMarkerData[]): void {
  let pending: string | null = null;
  const R = out();
  for (const raw of text.split(/(?<=\n)/)) {
    const line = raw.replace(/\n$/, ''), loc = parseLoc(line, file);
    if (loc) {
      const a = document.createElement('a');
      a.textContent = raw; a.dataset.l = String(loc.line); a.dataset.c = String(loc.col);
      R.appendChild(a);
      if (markers && loc.sev !== 'note') {
        const msg = loc.msg && !/^\d+$/.test(loc.msg) ? loc.msg : (pending || line);
        markers.push({ severity: loc.sev === 'warning' ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error, message: msg, startLineNumber: loc.line, startColumn: loc.col, endLineNumber: loc.line, endColumn: loc.col + 1 });
      }
    } else {
      rput(raw, 'e');
      if (/error|Error|exception|Exception/.test(line)) pending = line.trim();
    }
  }
  R.scrollTop = R.scrollHeight;
}

export function initRunPanel(): void {
  try { Object.assign(RS, JSON.parse(localStorage.getItem(RUN_KEY)) || {}); } catch { /* first run */ }
  $('#rin').addEventListener('input', e => { const t = active(); if (t) { fdata(t).input = (e.target as HTMLTextAreaElement).value; saveRS(); } });
  $('#rtl').addEventListener('input', e => {
    const ta = (e.target as Element).closest<HTMLTextAreaElement>('textarea'), tc = (e.target as Element).closest<HTMLElement>('.tc');
    if (!ta || !tc) return;
    const x = fdata(active()).tests[+tc.dataset.i];
    x[ta.dataset.f as 'in' | 'out'] = ta.value;
    delete x.res; delete x.ms;
    saveRS();
  });
  $('#rtl').addEventListener('click', e => {
    if ((e.target as Element).id === 'radd') return addTest();
    const del = (e.target as Element).closest('.tdel');
    if (!del) return;
    fdata(active()).tests.splice(+(del.closest('.tc') as HTMLElement).dataset.i, 1);
    saveRS(); runPanelSync(); renderTests();
  });
  document.querySelector('.rtabs').addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-v]');
    if (b) setRunView(b.dataset.v as 'in' | 'tests');
  });
  $('#rrun').onclick = () => run('run');
  $('#rtests').onclick = () => run('runTests');
  $('#rstop').onclick = stopRun;
  $('#rclose').onclick = () => setRun(false);
  $('#rcmd').onclick = editCommands;
  $('#rgrip').addEventListener('mousedown', e => {
    e.preventDefault();
    const sb = $('#status').offsetHeight;
    const mv = (ev: MouseEvent) => { RS.h = Math.max(150, Math.min(innerHeight - 220, innerHeight - ev.clientY - sb)); document.body.style.setProperty('--rh', RS.h + 'px'); };
    const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); saveRS(); };
    addEventListener('mousemove', mv);
    addEventListener('mouseup', up);
  });
  out().addEventListener('click', e => {
    const a = (e.target as Element).closest<HTMLElement>('a[data-l]');
    if (!a) return;
    if (runTab && tabs.some(t => t.id === runTab) && cur !== runTab) select(runTab);
    const pos = { lineNumber: +a.dataset.l, column: +a.dataset.c };
    editor.setPosition(pos); editor.revealPositionInCenter(pos); editor.focus();
  });
  document.body.style.setProperty('--rh', RS.h + 'px');
  document.body.classList.toggle('runopen', !!RS.open);
}
