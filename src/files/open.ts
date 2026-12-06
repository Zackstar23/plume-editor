// Opening files: the native Open panel (Mac app), the File System Access picker (Chrome, Edge),
// a plain file input elsewhere, drag and drop, and files sent from Finder.
import { $, basename } from '../dom';
import { O } from '../state';
import { tabs, select, place, type Tab } from '../editor/tabs';
import { decode } from '../editor/encoding';
import { toast } from '../ui/toast';
import { autoDetect } from '../language/detect';
import { setOpt } from '../actions';
import { listDir, markOpen } from './sidebar';
import { desktop, isApp } from '../platform/runtime';

const MAX = 20e6;
/** Files whose name says nothing about the language get detected from their content. */
const maybeDetect = (t: Tab, name: string) => { if (!/\.(txt|text|log)$/i.test(name)) autoDetect(t); };

export async function openAction(): Promise<void> {
  if (isApp) {
    const paths = await desktop.openDialog({ multiple: true, defaultPath: O.dir !== '~' ? O.dir : undefined });
    await openPaths(paths);
  } else if ('showOpenFilePicker' in window) await openWithPicker();
  else $<HTMLInputElement>('#pick').click();
}

/** Opens files by path (Mac app). Folders show in the sidebar. */
export async function openPaths(paths: string[]): Promise<void> {
  for (const p of paths) await openPath(p).catch(err => toast(err.message));
}

export async function openPath(p: string): Promise<void> {
  const st = await desktop.stat(p);
  if (st.isDirectory) {
    if (!O.explorer) setOpt('explorer', true);
    return listDir(p);
  }
  const real = await desktop.realpath(p);
  const have = tabs.find(t => t.path === real);
  if (have) return select(have.id);
  if (st.size > MAX) return toast(`${basename(real)} is over 20 MB`);
  const r = decode(await desktop.readFile(real));
  if (!r) return toast(`${basename(real)} looks like a binary file`);
  const nt = place({ name: basename(real), path: real, text: r.text, enc: r.enc });
  maybeDetect(nt, real);
  if (O.explorer) markOpen();
}

export async function openFolder(): Promise<void> {
  const [dir] = await desktop.openDialog({ directory: true, defaultPath: O.dir !== '~' ? O.dir : undefined });
  if (!dir) return;
  if (!O.explorer) setOpt('explorer', true);
  await listDir(dir);
}

/** Chrome and Edge: real files, so ⌘S writes back to them. */
async function openWithPicker(): Promise<void> {
  let handles: FileSystemFileHandle[];
  try { handles = await window.showOpenFilePicker({ multiple: true }); } catch { return; }
  for (const h of handles) {
    const f = await h.getFile();
    if (f.size > MAX) { toast(`${f.name} is over 20 MB`); continue; }
    const r = decode(new Uint8Array(await f.arrayBuffer()));
    if (!r) { toast(`${f.name} looks like a binary file`); continue; }
    const have = tabs.find(t => t.handle && t.name === f.name);
    if (have && await have.handle.isSameEntry?.(h)) { select(have.id); continue; }
    const nt = place({ name: f.name, text: r.text, enc: r.enc });
    nt.handle = h;
    maybeDetect(nt, f.name);
  }
}

/** Files from the file input or dropped onto the window. */
async function readPicked(files: File[]): Promise<void> {
  for (const f of files) {
    if (f.size > MAX) { toast(`${f.name} is over 20 MB`); continue; }
    const r = decode(new Uint8Array(await f.arrayBuffer()));
    if (!r) { toast(`${f.name} looks like a binary file`); continue; }
    maybeDetect(place({ name: f.name, text: r.text, enc: r.enc }), f.name);
  }
}

export function initOpen(): void {
  if (isApp) {
    desktop.onOpenFiles(paths => openPaths(paths));
    desktop.onDragDrop((state, paths) => {
      document.body.classList.toggle('dragging', state === 'over');
      if (state === 'drop') openPaths(paths);
    });
  }
  $<HTMLInputElement>('#pick').onchange = e => {
    const input = e.target as HTMLInputElement;
    readPicked([...input.files]);
    input.value = '';
  };
  // drag and drop files from Finder onto the window
  let depth = 0;
  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; document.body.classList.add('dragging'); } });
  window.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('dragging'); } });
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', e => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault(); e.stopPropagation();
    depth = 0; document.body.classList.remove('dragging');
    readPicked([...e.dataTransfer.files]);
  }, true);
}
