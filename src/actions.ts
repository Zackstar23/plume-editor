// Every menu item, toolbar button and shortcut ends up in run(action).
import { monaco } from './editor/monaco';
import { editor } from './editor/editor';
import { active, newTab, closeTab, closeAll } from './editor/tabs';
import { status } from './editor/status';
import { $, esc } from './dom';
import { O, type Options } from './state';
import { toast } from './ui/toast';
import { persist } from './session';
import { renderMenus, refreshMenus, nativeMenu } from './menu/menus';
import { setTheme, nextTheme } from './theme';
import { setLang } from './language/detect';
import { openAction, openFolder } from './files/open';
import { save, saveAs, saveAll, renameTab, copyAll } from './files/save';
import { listDir } from './files/sidebar';
import { toggleFind } from './search/find-all';
import { format, textOp, convOp, check } from './format/format';
import { jsonFormat, jsonMinify, jsonSort } from './format/json';
import { xmlPretty, xmlMinify } from './format/xml';
import { RS, setRun, addTest } from './runner/panel';
import { runCode, stopRun, editCommands } from './runner/run';
import { checkForUpdates } from './updater';
import { isApp } from './platform/runtime';

/** Actions Monaco already implements. */
const MONACO_ACTIONS: Record<string, string> = {
  undo: 'undo', redo: 'redo', selectAll: 'editor.action.selectAll', dup: 'editor.action.copyLinesDownAction', up: 'editor.action.moveLinesUpAction',
  down: 'editor.action.moveLinesDownAction', del: 'editor.action.deleteLines', join: 'editor.action.joinLines', comment: 'editor.action.commentLine',
  allOcc: 'editor.action.selectHighlights', curUp: 'editor.action.insertCursorAbove', curDown: 'editor.action.insertCursorBelow', find: 'actions.find',
  replace: 'editor.action.startFindReplaceAction', next: 'editor.action.nextMatchFindAction', prev: 'editor.action.previousMatchFindAction',
  goto: 'editor.action.gotoLine', sortA: 'editor.action.sortLinesAscending', sortD: 'editor.action.sortLinesDescending', dedupe: 'editor.action.removeDuplicateLines',
  trimT: 'editor.action.trimTrailingWhitespace', upper: 'editor.action.transformToUppercase', lower: 'editor.action.transformToLowercase',
  title: 'editor.action.transformToTitlecase', toSpaces: 'editor.action.indentationToSpaces', toTabs: 'editor.action.indentationToTabs',
  foldAll: 'editor.foldAll', unfoldAll: 'editor.unfoldAll',
  cut: 'editor.action.clipboardCutAction', copy: 'editor.action.clipboardCopyAction',
};

const b64encode = (s: string) => {
  const b = new TextEncoder().encode(s);
  let x = '';
  for (let i = 0; i < b.length; i += 8192) x += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(x);
};
const b64decode = (s: string) => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(s.replace(/\s+/g, '')), c => c.charCodeAt(0)));

const A: Record<string, () => unknown> = {
  new: () => newTab({}), open: openAction, folder: openFolder, save: () => save(active()), saveAs: () => saveAs(active()),
  saveAll, rename: () => renameTab(active()), close: () => closeTab(active()), closeAll, copyAll,
  sortI: () => lineOp(l => l.slice().sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))),
  rev: () => lineOp(l => l.slice().reverse()), empty: () => lineOp(l => l.filter(x => x.trim() !== '')),
  trimL: () => lineOp(l => l.map(x => x.replace(/^\s+/, ''))), trimB: () => lineOp(l => l.map(x => x.trim())),
  invert: () => caseOp(s => [...s].map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join('')),
  column: () => setOpt('column', !O.column), wrap: () => setOpt('wrap', !O.wrap), ws: () => setOpt('ws', !O.ws), minimap: () => setOpt('minimap', !O.minimap),
  explorer: () => setOpt('explorer', !O.explorer), findAll: toggleFind,
  fmt: () => format(false), fmtSel: () => format(true),
  run: () => runCode('run'), runTests: () => runCode('tests'), stop: stopRun, runPanel: () => setRun(!RS.open), addTest: () => { setRun(true); addTest(); }, runCmds: editCommands,
  jsonPretty: () => textOp((src, ind) => jsonFormat(src, ind), 'JSON'), jsonMin: () => textOp(src => jsonMinify(src), 'JSON'),
  jsonSort: () => textOp((src, ind) => jsonSort(src, ind), 'JSON'), jsonCheck: () => check('json'),
  xmlPretty: () => textOp((src, ind) => xmlPretty(src, ind), 'XML'), xmlMin: () => textOp(src => xmlMinify(src), 'XML'), xmlCheck: () => check('xml'),
  ind2: () => setIndent(2, true), ind4: () => setIndent(4, true), indTab: () => setIndent(editor.getModel().getOptions().tabSize, false),
  indDetect: () => {
    const m = editor.getModel();
    m.detectIndentation(true, 4);
    status(); refreshMenus(); persist();
    const o = m.getOptions();
    toast(`Detected: ${o.insertSpaces ? o.tabSize + ' spaces' : 'tabs'}`);
  },
  b64e: () => convOp(b64encode), b64d: () => convOp(b64decode),
  urle: () => convOp(encodeURIComponent), urld: () => convOp(s => decodeURIComponent(s.replace(/\+/g, ' '))),
  htmle: () => convOp(esc), htmld: () => convOp(s => new DOMParser().parseFromString(`<!doctype html><body>${s}`, 'text/html').body.textContent),
  jse: () => convOp(s => JSON.stringify(s).slice(1, -1)), jsd: () => convOp(s => JSON.parse(`"${s}"`)),
  zoomIn: () => setOpt('font', Math.min(32, O.font + 1)), zoomOut: () => setOpt('font', Math.max(9, O.font - 1)), zoom0: () => setOpt('font', 14),
  checkUpdates: () => checkForUpdates(true),
};

const lastRun: Record<string, number> = {};

export function run(a: string): void {
  // The Mac app's menu bar and the page can both see one key press; only act once.
  const now = performance.now();
  if (now - (lastRun[a] || 0) < 220) return;
  lastRun[a] = now;
  if (!editor) return;
  const f = document.activeElement as HTMLElement | null;
  if (['undo', 'redo', 'selectAll'].includes(a) && f && /INPUT|TEXTAREA/.test(f.tagName) && !f.classList.contains('inputarea')) { document.execCommand(a); return; }
  if (a.startsWith('lang:')) { setLang(a.slice(5)); return; }
  if (a.startsWith('theme:')) { setTheme(a.slice(6) as Options['theme']); return; }
  if (a === 'theme') { setTheme(nextTheme(), true); return; }
  if (MONACO_ACTIONS[a]) { editor.focus(); editor.trigger('menu', MONACO_ACTIONS[a], null); return; }
  if (A[a]) Promise.resolve().then(A[a]).catch(err => toast(err?.message || String(err)));
}

export function setOpt<K extends keyof Options>(k: K, v: Options[K]): void {
  O[k] = v;
  editor.updateOptions({ wordWrap: O.wrap ? 'on' : 'off', renderWhitespace: O.ws ? 'all' : 'selection', minimap: { enabled: O.minimap }, columnSelection: O.column, fontSize: O.font });
  document.body.classList.toggle('explorer', O.explorer && isApp);
  if (k === 'explorer' && O.explorer) listDir(O.dir);
  if (k === 'column') toast(O.column ? 'Column mode on: drag to select a block' : 'Column mode off');
  $('#zoom').textContent = O.font !== 14 ? Math.round(O.font / 14 * 100) + '%' : '';
  renderMenus(); nativeMenu(); persist();
}

export function setIndent(size: number, spaces: boolean): void {
  editor.getModel().updateOptions({ tabSize: size, insertSpaces: spaces });
  status(); refreshMenus(); persist();
  toast(`New indents use ${spaces ? size + ' spaces' : 'tabs'}. Format document or Indentation → Convert updates existing lines.`);
}

/** Runs fn on the selected lines, or on the whole file when nothing is selected. */
function lineOp(fn: (lines: string[]) => string[]): void {
  const m = editor.getModel(), s = editor.getSelection();
  let a = s.startLineNumber, b = s.endLineNumber;
  if (s.isEmpty()) { a = 1; b = m.getLineCount(); } else if (s.endColumn === 1 && b > a) b--;
  const lines: string[] = [];
  for (let i = a; i <= b; i++) lines.push(m.getLineContent(i));
  const out = fn(lines);
  const range = new monaco.Range(a, 1, b, m.getLineMaxColumn(b));
  editor.pushUndoStop(); editor.executeEdits('tools', [{ range, text: out.join(m.getEOL()) }]); editor.pushUndoStop();
  toast(`${s.isEmpty() ? 'Whole file' : 'Selected lines'}: ${lines.length} → ${out.length} lines`);
}

function caseOp(fn: (s: string) => string): void {
  const m = editor.getModel();
  const sels = editor.getSelections().filter(s => !s.isEmpty());
  if (!sels.length) { toast('Select some text first'); return; }
  editor.pushUndoStop(); editor.executeEdits('tools', sels.map(range => ({ range, text: fn(m.getValueInRange(range)) }))); editor.pushUndoStop();
}
