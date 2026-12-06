// Tabs, unsaved text and settings survive a restart. They're kept in this browser's
// (or the app's) localStorage, up to about 4 MB of text.
import { O, SESSION_KEY } from './state';
import { tabs, cur, newTab, select, isDirty, markSaved } from './editor/tabs';
import { decode } from './editor/encoding';
import { status } from './editor/status';
import { desktop } from './platform/runtime';

let timer: ReturnType<typeof setTimeout> | undefined;
export function persist(): void {
  clearTimeout(timer);
  timer = setTimeout(saveSession, 700);
}

export function saveSession(): void {
  try {
    let budget = 4e6;
    const data = {
      O, active: tabs.findIndex(t => t.id === cur), tabs: tabs.map(t => {
        const text = t.model.getValue();
        budget -= text.length;
        const o = t.model.getOptions();
        return {
          name: t.name, path: t.path, enc: t.enc, lang: t.model.getLanguageId(), eol: t.model.getEOL() === '\r\n' ? 'CRLF' : 'LF',
          ind: [o.tabSize, o.insertSpaces], locked: !!t.langLocked, dirty: isDirty(t), text: budget > 0 ? text : null,
        };
      }),
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  } catch { /* storage full or blocked: the session just isn't saved */ }
}

/** Options only: read before the editor exists, so the theme doesn't flash. */
export function loadOptions(): void {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY));
    if (s?.O) Object.assign(O, s.O);
  } catch { /* first run */ }
}

/** Reopens the saved tabs. Returns false if there were none. */
export function loadSession(): boolean {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { /* first run */ }
  const list = (s?.tabs || []).filter(t => t.text != null || t.path);
  if (!list.length) return false;
  for (const t of list) {
    newTab({ name: t.name, path: t.path, text: t.text || '', enc: t.enc || 'UTF-8', lang: t.lang, eol: t.eol, ind: t.ind, dirty: !!t.dirty, activate: false }).langLocked = !!t.locked;
  }
  select(tabs[Math.max(0, Math.min(s.active, tabs.length - 1))].id);
  return true;
}

/** Picks up changes made to open files while Plume was closed. Unsaved tabs are left alone. */
export async function refreshFromDisk(): Promise<void> {
  for (const t of tabs) {
    if (!t.path || isDirty(t)) continue;
    try {
      const r = decode(await desktop.readFile(t.path));
      if (r && r.text !== t.model.getValue()) { t.model.setValue(r.text); t.enc = r.enc; markSaved(t); }
    } catch { /* moved or deleted: keep the text we have */ }
  }
  status();
}
