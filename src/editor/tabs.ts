// Tabs: one Monaco model per open file, plus its path, encoding and saved state.
import { monaco } from './monaco';
import { editor } from './editor';
import type { Encoding } from './encoding';
import { $, esc, tildify } from '../dom';
import { status } from './status';
import { refreshMenus } from '../menu/menus';
import { runPanelSync } from '../runner/panel';
import { persist } from '../session';
import { ask } from '../ui/dialog';
import { save } from '../files/save';
import { run } from '../actions';
import { desktop, isApp } from '../platform/runtime';

export interface Tab {
  id: number;
  name: string;
  /** Real path on disk (Mac app), or null for a tab that has never been saved there. */
  path: string | null;
  enc: Encoding;
  model: monaco.editor.ITextModel;
  view: monaco.editor.ICodeEditorViewState | null;
  /** Model version at the last save. */
  saved: number;
  /** Dirty even if the text matches (changed encoding or line endings). */
  force: boolean;
  wasDirty: boolean;
  /** A language picked by hand is never replaced by detection. */
  langLocked?: boolean;
  /** Browser File System Access handle (Chrome and Edge). */
  handle?: FileSystemFileHandle;
}

export const tabs: Tab[] = [];
export let cur: number | null = null;
let seq = 0;

export function active(): Tab | undefined { return tabs.find(t => t.id === cur); }
export function isDirty(t: Tab): boolean { return t.force || t.model.getAlternativeVersionId() !== t.saved; }
export function isUntitled(t: Tab): boolean { return !t.path && /^new \d+$/.test(t.name); }
/** Key for per-file data such as run input and test cases. */
export function fileKey(t: Tab): string { return t.path || 'untitled:' + t.name; }

/** Monaco language for a file name, from its exact name (Dockerfile) or extension. */
export function langFor(name: string): string {
  const n = (name || '').toLowerCase(), ext = n.includes('.') ? n.slice(n.lastIndexOf('.')) : '';
  const L = monaco.languages.getLanguages();
  const hit = L.find(l => (l.filenames || []).some(f => f.toLowerCase() === n)) || (ext && L.find(l => (l.extensions || []).includes(ext)));
  return hit ? hit.id : 'plaintext';
}

function untitled(): string {
  let n = 1;
  while (tabs.some(t => t.name === 'new ' + n)) n++;
  return 'new ' + n;
}

export interface NewTab {
  name?: string; path?: string | null; text?: string; enc?: Encoding; lang?: string;
  eol?: 'LF' | 'CRLF'; ind?: [number, boolean]; dirty?: boolean; activate?: boolean;
}

export function newTab({ name, path = null, text = '', enc = 'UTF-8', lang, eol, ind, dirty = false, activate = true }: NewTab): Tab {
  name = name || untitled();
  const id = ++seq;
  const model = monaco.editor.createModel(text, lang || langFor(name), monaco.Uri.parse(`inmemory://plume/${id}/${encodeURIComponent(name)}`));
  if (eol) model.setEOL(eol === 'CRLF' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
  if (Array.isArray(ind)) model.updateOptions({ tabSize: ind[0], insertSpaces: ind[1] });
  const t: Tab = { id, name, path, enc, model, view: null, saved: model.getAlternativeVersionId(), force: dirty, wasDirty: dirty };
  model.onDidChangeContent(() => {
    const d = isDirty(t);
    if (d !== t.wasDirty) { t.wasDirty = d; renderTabs(); badge(); }
    if (t.id === cur) status();
    persist();
  });
  tabs.push(t);
  if (activate) select(id); else renderTabs();
  return t;
}

export function select(id: number): void {
  const prev = active();
  if (prev && editor.getModel() === prev.model) prev.view = editor.saveViewState();
  cur = id;
  const t = active();
  if (!t) return;
  editor.setModel(t.model);
  if (t.view) editor.restoreViewState(t.view);
  editor.focus();
  renderTabs(); status(); refreshMenus(); runPanelSync(); persist();
  document.querySelector('.tab.act')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function renderTabs(): void {
  $('#tabs').innerHTML = tabs.map(t => `<div class="tab${t.id === cur ? ' act' : ''}${isDirty(t) ? ' dirty' : ''}" role="tab" draggable="true" data-id="${t.id}" title="${esc(t.path || t.name)}"><span>${esc(t.name)}</span><button class="x" type="button" aria-label="Close ${esc(t.name)}"></button></div>`).join('')
    + '<button id="addtab" type="button" title="New tab">+</button>';
  const t = active();
  $('#title').textContent = t ? (isDirty(t) ? '● ' : '') + (t.path ? tildify(t.path) : t.name) : '';
}

/** Gives a tab a new name and, if it was plain text, the language that name implies. */
export function retitle(t: Tab, name: string): void {
  const lang = t.model.getLanguageId() === 'plaintext' ? langFor(name) : t.model.getLanguageId();
  t.name = name;
  monaco.editor.setModelLanguage(t.model, lang);
  renderTabs(); status(); refreshMenus();
}

export function markSaved(t: Tab): void {
  t.saved = t.model.getAlternativeVersionId(); t.force = false; t.wasDirty = false;
  renderTabs(); badge(); persist();
}

/** Number of unsaved files on the Dock icon. */
export function badge(): void {
  if (!isApp) return;
  const n = tabs.filter(isDirty).length;
  desktop.setBadge(n ? String(n) : '').catch(() => {});
}

export async function closeTab(t: Tab | undefined, keepOne = true): Promise<boolean> {
  if (!t) return false;
  if (isDirty(t)) {
    if (t.id !== cur) select(t.id);
    const r = await ask({ title: `Save changes to “${t.name}”?`, text: 'Your changes will be lost if you close without saving.', buttons: [['cancel', 'Cancel'], ['discard', 'Don’t save'], ['save', 'Save', 1]] });
    if (r.v === 'cancel') return false;
    if (r.v === 'save' && !(await save(t))) return false;
  }
  const i = tabs.indexOf(t);
  tabs.splice(i, 1);
  t.model.dispose();
  if (!tabs.length && keepOne) newTab({});
  else if (t.id === cur && tabs.length) select(tabs[Math.min(i, tabs.length - 1)].id);
  else renderTabs();
  badge(); persist();
  return true;
}

export async function closeAll(): Promise<void> {
  for (const t of tabs.slice()) if (!(await closeTab(t, false))) { renderTabs(); return; }
  newTab({});
}

/** Replaces an empty, untouched "new 1" tab instead of adding next to it. */
export function place(o: NewTab): Tab {
  const t = active();
  const blank = t && isUntitled(t) && !isDirty(t) && t.model.getValueLength() === 0;
  const nt = newTab(o);
  if (blank) closeTab(t);
  return nt;
}

// tab strip: click, middle-click to close, double-click the empty area for a new tab, drag to reorder
export function initTabStrip(): void {
  const el = $('#tabs');
  el.addEventListener('mousedown', e => {
    const tab = (e.target as Element).closest<HTMLElement>('.tab');
    if (tab && e.button === 1) { e.preventDefault(); closeTab(tabs.find(t => t.id === +tab.dataset.id)); }
  });
  el.addEventListener('click', e => {
    const target = e.target as HTMLElement;
    if (target.id === 'addtab') return run('new');
    const tab = target.closest<HTMLElement>('.tab');
    if (!tab) return;
    const t = tabs.find(x => x.id === +tab.dataset.id);
    if (target.closest('.x')) closeTab(t); else select(t.id);
  });
  el.addEventListener('dblclick', e => { if (e.target === el) run('new'); });
  let dragId: number | null = null;
  el.addEventListener('dragstart', e => {
    const tab = (e.target as Element).closest<HTMLElement>('.tab');
    if (tab) { dragId = +tab.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', tab.textContent); }
  });
  el.addEventListener('dragover', e => {
    if (dragId == null) return;
    e.preventDefault();
    document.querySelectorAll('.tab.drop').forEach(x => x.classList.remove('drop'));
    (e.target as Element).closest('.tab')?.classList.add('drop');
  });
  el.addEventListener('drop', e => {
    if (dragId == null) return;
    e.preventDefault();
    const over = (e.target as Element).closest<HTMLElement>('.tab'), from = tabs.findIndex(t => t.id === dragId);
    const [t] = tabs.splice(from, 1);
    let to = over ? tabs.findIndex(x => x.id === +over.dataset.id) : tabs.length;
    if (to < 0) to = tabs.length;
    tabs.splice(to, 0, t);
    dragId = null; renderTabs(); persist();
  });
  el.addEventListener('dragend', () => { dragId = null; renderTabs(); });
}
