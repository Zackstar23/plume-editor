// Saving: straight to disk in the Mac app, to a real file in Chrome and Edge, or as a download elsewhere.
import { monaco } from '../editor/monaco';
import { tabs, select, isDirty, markSaved, retitle, langFor, fileKey, active, renderTabs, isUntitled, type Tab } from '../editor/tabs';
import { encode } from '../editor/encoding';
import { status } from '../editor/status';
import { basename, tildify } from '../dom';
import { O } from '../state';
import { toast } from '../ui/toast';
import { ask } from '../ui/dialog';
import { persist } from '../session';
import { refreshMenus } from '../menu/menus';
import { moveRunData } from '../runner/panel';
import { listDir } from './sidebar';
import { desktop, isApp } from '../platform/runtime';

function bytesFor(t: Tab): Uint8Array<ArrayBuffer> {
  const { bytes, lost } = encode(t.model.getValue(), t.enc);
  if (lost) toast(`${lost} character${lost > 1 ? 's' : ''} can’t be stored in Latin-1 and became “?”`);
  return bytes;
}

export async function save(t: Tab | undefined): Promise<boolean> {
  if (!t) return false;
  if (isApp && t.path) {
    try {
      await desktop.writeFile(t.path, bytesFor(t));
      markSaved(t); toast(`Saved ${t.name}`);
      return true;
    } catch (err) { toast(`Couldn’t save: ${err.message}`); return false; }
  }
  if (t.handle) return writeHandle(t, t.handle);
  return saveAs(t);
}

/** The usual extension for a language, e.g. cpp → .cpp, python → .py. */
function extFor(lang: string): string {
  const own: Record<string, string> = {
    cpp: 'cpp', c: 'c', python: 'py', java: 'java', javascript: 'js', typescript: 'ts', csharp: 'cs', go: 'go', rust: 'rs', shell: 'sh', ruby: 'rb', php: 'php',
    swift: 'swift', kotlin: 'kt', markdown: 'md', json: 'json', html: 'html', css: 'css', scss: 'scss', less: 'less', xml: 'xml', yaml: 'yml', sql: 'sql',
    mysql: 'sql', pgsql: 'sql', redshift: 'sql', pug: 'pug', plaintext: 'txt',
  };
  if (own[lang]) return '.' + own[lang];
  if (lang.startsWith('freemarker2')) return '.ftl';
  const l = monaco.languages.getLanguages().find(x => x.id === lang);
  return l?.extensions?.[0] || '.txt';
}

/** "new 3" + C++ → untitled-3.cpp. Java uses the public class name, so the file compiles. */
function suggestName(t: Tab): string {
  const lang = t.model.getLanguageId(), n = (/^new (\d+)$/.exec(t.name) || [])[1];
  if (lang === 'dockerfile') return 'Dockerfile';
  if (lang === 'java') {
    const cls = /public\s+(?:final\s+|abstract\s+)?(?:class|interface|enum|record)\s+(\w+)/.exec(t.model.getValue())?.[1];
    if (cls) return cls + '.java';
  }
  return (n ? 'untitled-' + n : t.name.replace(/\.[^.]*$/, '')) + extFor(lang);
}

export async function saveAs(t: Tab | undefined): Promise<boolean> {
  if (!t) return false;
  if (isApp) {
    // The system Save panel asks before replacing a file, and a file chosen there needs no extra permission prompt.
    const folder = t.path ? t.path.slice(0, t.path.lastIndexOf('/')) : O.dir !== '~' ? O.dir : undefined;
    const name = t.path ? t.name : suggestName(t);
    const p = await desktop.saveDialog({ defaultPath: folder ? `${folder}/${name}` : name });
    if (!p) return false;
    try {
      await desktop.writeFile(p, bytesFor(t));
      const oldKey = fileKey(t);
      t.path = await desktop.realpath(p);
      retitle(t, basename(t.path));
      moveRunData(oldKey, t);
      markSaved(t); toast(`Saved to ${tildify(t.path)}`);
      if (O.explorer) listDir(O.dir);
      return true;
    } catch (err) { toast(`Couldn’t save: ${err.message}`); return false; }
  }
  const name = isUntitled(t) ? suggestName(t) : t.name;
  if ('showSaveFilePicker' in window) {
    let h: FileSystemFileHandle;
    try { h = await window.showSaveFilePicker({ suggestedName: name }); } catch { return false; }
    return writeHandle(t, h);
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytesFor(t)])), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  markSaved(t); toast(`Downloaded ${name}`);
  return true;
}

async function writeHandle(t: Tab, h: FileSystemFileHandle): Promise<boolean> {
  try {
    if ((await h.queryPermission?.({ mode: 'readwrite' })) !== 'granted' && (await h.requestPermission?.({ mode: 'readwrite' })) === 'denied') {
      toast('Plume wasn’t allowed to save that file');
      return false;
    }
    const w = await h.createWritable();
    await w.write(bytesFor(t));
    await w.close();
    t.handle = h;
    if (h.name !== t.name) retitle(t, h.name);
    markSaved(t); toast(`Saved ${h.name}`);
    return true;
  } catch (err) { toast(`Couldn’t save: ${err.message}`); return false; }
}

/** Renames the tab, and the file on disk too (in the same folder). */
export async function renameTab(t: Tab | undefined): Promise<void> {
  if (!t) return;
  const dir = t.path ? t.path.slice(0, t.path.lastIndexOf('/')) : '';
  const r = await ask({
    title: `Rename “${t.name}”`, text: t.path ? `In ${tildify(dir)}` : 'This tab isn’t saved yet. The new name is used when you save it.',
    input: t.path || !/^new \d+$/.test(t.name) ? t.name : suggestName(t), buttons: [['cancel', 'Cancel'], ['ok', 'Rename', 1]],
  });
  const nn = r.val.trim();
  if (r.v !== 'ok' || !nn || nn === t.name) return;
  if (/[/:]/.test(nn) || nn === '.' || nn === '..') return toast('A file name can’t contain / or :');
  const oldKey = fileKey(t);
  if (t.handle && !t.path) return toast('The browser can’t rename files on disk. Use Save as with the new name, or the Mac app.');
  if (t.path) {
    if (!isApp) return toast('Renaming files on disk works in the Mac app.');
    const np = dir + '/' + nn;
    try {
      if (nn.toLowerCase() !== t.name.toLowerCase() && await desktop.exists(np)) return toast(`“${nn}” already exists in that folder`);
      await desktop.rename(t.path, np);
    } catch (err) { return toast(`Couldn’t rename: ${err.message}`); }
    t.path = np;
  }
  t.name = nn;
  const lang = langFor(nn);
  if (!t.langLocked && lang !== 'plaintext') monaco.editor.setModelLanguage(t.model, lang);
  moveRunData(oldKey, t);
  renderTabs(); status(); refreshMenus(); persist();
  if (O.explorer && t.path) listDir(O.dir);
  toast(`Renamed to ${nn}`);
}

export async function saveAll(): Promise<void> {
  let n = 0;
  for (const t of tabs.slice()) {
    if (!isDirty(t)) continue;
    select(t.id);
    if (await save(t)) n++; else break;
  }
  toast(n ? `Saved ${n} file${n > 1 ? 's' : ''}` : 'Nothing to save');
}

export async function copyAll(): Promise<void> {
  try {
    await navigator.clipboard.writeText(active().model.getValue());
    toast('Copied the whole file');
  } catch { toast('The clipboard is blocked here'); }
}
