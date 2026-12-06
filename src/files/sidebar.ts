// The folder sidebar (Mac app): a simple file list with an editable path box.
import { $, esc, tildify } from '../dom';
import { O } from '../state';
import { tabs } from '../editor/tabs';
import { toast } from '../ui/toast';
import { persist } from '../session';
import { openPath } from './open';
import { desktop } from '../platform/runtime';

export async function listDir(p: string): Promise<void> {
  const box = $('#files');
  try {
    const real = await desktop.realpath(p || '~');
    const list = (await desktop.readdir(real))
      .filter(d => O.hidden || !d.name.startsWith('.'))
      .sort((a, b) => (Number(b.isDirectory) - Number(a.isDirectory)) || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    O.dir = real;
    $<HTMLInputElement>('#dir').value = tildify(real);
    box.innerHTML = list.length
      ? list.map(d => `<button type="button" data-n="${esc(d.name)}" data-d="${d.isDirectory ? 1 : ''}"><i>${d.isDirectory ? '▸' : '·'}</i><b>${esc(d.name)}</b></button>`).join('')
      : '<div class="side-msg">This folder is empty.</div>';
    markOpen(); persist();
  } catch (err) {
    box.innerHTML = /EPERM|not permitted/i.test(err.message)
      ? '<div class="side-msg">macOS didn’t give Plume access to this folder. Use File → Open folder… to choose it, or allow Plume in System Settings → Privacy &amp; Security → Files and Folders.</div>'
      : `<div class="side-msg">Can’t open this folder: ${esc(err.message)}</div>`;
  }
}

/** Highlights files that are open in a tab. */
export function markOpen(): void {
  for (const b of document.querySelectorAll<HTMLElement>('#files button')) b.classList.toggle('open', tabs.some(t => t.path === O.dir + '/' + b.dataset.n));
}

export function initSidebar(): void {
  $('#files').onclick = e => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    const p = (O.dir === '/' ? '' : O.dir) + '/' + b.dataset.n;
    (b.dataset.d ? listDir(p) : openPath(p)).catch(err => toast(err.message));
  };
  $('#up').onclick = () => listDir(O.dir.replace(/\/[^/]+\/?$/, '') || '/');
  $('#hid').onclick = e => {
    O.hidden = !O.hidden;
    (e.currentTarget as HTMLElement).classList.toggle('on', O.hidden);
    listDir(O.dir);
  };
  $<HTMLInputElement>('#dir').onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); openPath((e.target as HTMLInputElement).value.trim() || '~').catch(err => toast(err.message)); }
  };
}
