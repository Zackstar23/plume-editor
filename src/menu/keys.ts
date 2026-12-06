// Keyboard shortcuts the editor itself doesn't own (⌘N, ⌘S, ⌘R, …), handled before Monaco sees them.
import { MENU, walk } from './menu-data';
import { menuOpen, closeMenus } from './menus';
import { isMac } from '../dom';
import { run } from '../actions';

interface PageKey { a: string; code: string; cmd: boolean; ctrl: boolean; shift: boolean; alt: boolean }

const CODE: Record<string, string> = { '=': 'Equal', '-': 'Minus', '/': 'Slash', '.': 'Period', Up: 'ArrowUp', Down: 'ArrowDown' };

function pageKeys(): PageKey[] {
  const keys: PageKey[] = [];
  for (const [, items] of MENU) walk(items, it => {
    if (!(/p/.test(it[3]) && it[2])) return;
    const parts = it[2].split('+'), k = parts.pop() || '+';
    keys.push({
      a: it[1], code: CODE[k] || (/^\d$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase()),
      cmd: parts.includes('CmdOrCtrl'), ctrl: parts.includes('Ctrl'), shift: parts.includes('Shift'), alt: parts.includes('Alt'),
    });
  });
  return keys;
}

export function initKeys(): void {
  const keys = pageKeys();
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (menuOpen) { closeMenus(); return; }
      if (document.body.classList.contains('findall') && (e.target as Element).closest?.('#find')) { run('findAll'); return; }
    }
    const cmd = isMac ? e.metaKey : e.ctrlKey, ctrl = isMac ? e.ctrlKey : false;
    const hit = keys.find(k => k.code === e.code && k.cmd === cmd && k.ctrl === ctrl && k.shift === e.shiftKey && k.alt === e.altKey);
    if (hit && !document.querySelector('dialog[open]')) { e.preventDefault(); e.stopPropagation(); run(hit.a); }
  }, true);
}
