// In-page menus (File, Edit, …) and the native macOS menu bar, both drawn from MENU.
import { MENU, LANGS, walk, keyLabel, isGroup, type Entry, type Item } from './menu-data';
import { renderTools } from './toolbar';
import { nativeAccelerator } from './accelerator';
import { $, esc } from '../dom';
import { O } from '../state';
import { editor } from '../editor/editor';
import { RS } from '../runner/panel';
import { run } from '../actions';
import { desktop, isApp } from '../platform/runtime';
import type { NativeMenuNode } from '../platform/types';

/** Whether a toggle item shows a check mark right now. */
export function toggleOn(a: string): boolean | undefined {
  const m = editor?.getModel(), mo = m?.getOptions();
  if (a.startsWith('lang:')) return m?.getLanguageId() === a.slice(5);
  if (a.startsWith('theme:')) return O.theme === a.slice(6);
  if (a === 'ind2' || a === 'ind4') return !!mo && mo.insertSpaces && mo.tabSize === +a[3];
  if (a === 'indTab') return !!mo && !mo.insertSpaces;
  if (a === 'runPanel') return !!RS.open;
  return ({ wrap: O.wrap, ws: O.ws, minimap: O.minimap, column: O.column, explorer: O.explorer } as Record<string, boolean>)[a];
}

/** In-page menus skip native roles and items for the other runtime. */
function shown(it: Entry): boolean {
  if (it === '-' || isGroup(it)) return true;
  const f = it[3];
  return !(/r/.test(f) || (/d/.test(f) && !isApp) || (/w/.test(f) && isApp));
}
function anyOn(items: Entry[]): boolean {
  return items.some(it => it !== '-' && (isGroup(it) ? anyOn(it.items) : /t/.test(it[3]) && it[1].startsWith('lang:') && toggleOn(it[1])));
}
function itemsHtml(items: Entry[]): string {
  return items.filter(shown).map(it => it === '-' ? '<hr>' : isGroup(it)
    ? `<div class="sub"><div class="sl${anyOn(it.items) ? ' on' : ''}">${esc(it.label)}<i>›</i></div><div class="dd dd2">${itemsHtml(it.items)}</div></div>`
    : `<button type="button" data-a="${esc(it[1])}" class="${toggleOn(it[1]) ? 'on' : ''}">${esc(it[0])}${it[2] ? `<kbd>${keyLabel(it[2])}</kbd>` : ''}</button>`,
  ).join('').replace(/^(<hr>)+|(<hr>)+$/g, '');
}

// ---------- the Language menu: a search box and an A–Z grid instead of a 90-item list
let langLetter: string | null = null;
let letterTimer: ReturnType<typeof setTimeout> | undefined;
const letterOf = (n: string) => /[a-z]/i.test(n[0]) ? n[0].toUpperCase() : '#';

function langPanel(): string {
  const curId = editor?.getModel()?.getLanguageId(), cur = LANGS.find(l => l[0] === curId);
  const letters = [...new Set(LANGS.map(l => letterOf(l[1])))].sort();
  if (!langLetter || !letters.includes(langLetter)) langLetter = cur ? letterOf(cur[1]) : letters[0];
  return `<input class="lq" placeholder="Search ${LANGS.length} languages" spellcheck="false" aria-label="Search languages">
    <div class="lrow"><button type="button" data-a="lang:auto">Auto-detect</button><button type="button" data-a="lang:plaintext" class="${curId === 'plaintext' ? 'on' : ''}">Plain Text</button></div>
    <div class="lgrid">${letters.map(L => `<button type="button" data-l="${L}" class="${L === langLetter ? 'sel' : ''}${cur && letterOf(cur[1]) === L ? ' cur' : ''}">${L}</button>`).join('')}</div>
    <div class="llist"></div>`;
}

function renderLangList(): void {
  const box = document.querySelector('.dd.lang');
  if (!box) return;
  const q = (box.querySelector('.lq') as HTMLInputElement).value.trim().toLowerCase(), curId = editor?.getModel()?.getLanguageId();
  const list = q
    ? LANGS.filter(([id, n]) => n.toLowerCase().includes(q) || id.includes(q)).sort((a, b) => a[1].toLowerCase().startsWith(q) ? -1 : b[1].toLowerCase().startsWith(q) ? 1 : 0)
    : LANGS.filter(l => letterOf(l[1]) === langLetter);
  box.querySelectorAll<HTMLElement>('.lgrid button').forEach(b => b.classList.toggle('sel', !q && b.dataset.l === langLetter));
  box.querySelector('.llist').innerHTML = list.length
    ? list.map(([id, n], i) => `<button type="button" data-a="lang:${esc(id)}" class="${id === curId ? 'on' : ''}${q && i === 0 ? ' kb' : ''}" title="${esc(n)}">${esc(n)}</button>`).join('')
    : '<div class="lempty">No language matches that.</div>';
}

// ---------- drawing and opening menus
export let menuOpen = false;

export function renderMenus(): void {
  $('#menus').innerHTML = MENU.map(([name, items], i) => `<div class="mb" data-i="${i}"><button type="button">${name}</button><div class="dd${name === 'Language' ? ' lang' : ''}">${name === 'Language' ? langPanel() : itemsHtml(items)}</div></div>`).join('');
  renderLangList();
  renderTools();
}

let nativeTimer: ReturnType<typeof setTimeout> | undefined;
/** Redraws check marks after a change, in the page now and in the native menu shortly after. */
export function refreshMenus(): void {
  if (!menuOpen) renderMenus(); else renderTools();
  clearTimeout(nativeTimer);
  nativeTimer = setTimeout(nativeMenu, 200);
}

export function closeMenus(): void {
  document.querySelectorAll('.mb.open').forEach(m => m.classList.remove('open'));
  menuOpen = false;
}

/** Submenus are fixed-position so a scrolling parent menu can't clip them. */
function placeSub(sub: Element): void {
  const dd = sub.querySelector<HTMLElement>(':scope>.dd2');
  if (!dd) return;
  const r = sub.getBoundingClientRect(), w = dd.offsetWidth, h = dd.offsetHeight;
  dd.style.left = (r.right + w > innerWidth - 4 ? Math.max(4, r.left - w) : r.right) + 'px';
  dd.style.top = Math.max(8, Math.min(r.top - 6, innerHeight - h - 8)) + 'px';
}

export function initMenus(): void {
  const menus = $('#menus');
  menus.addEventListener('mousedown', e => { if ((e.target as Element).closest('.lgrid button, .lrow button, .llist button')) e.preventDefault(); });
  menus.addEventListener('input', e => { if ((e.target as Element).matches('.lq')) renderLangList(); });
  menus.addEventListener('keydown', e => {
    if (!(e.target as Element).matches('.lq') || e.key !== 'Enter') return;
    const b = document.querySelector<HTMLElement>('.llist button.kb') || document.querySelector<HTMLElement>('.llist button');
    if (b) { e.preventDefault(); closeMenus(); run(b.dataset.a); }
  });
  menus.addEventListener('mouseover', e => {
    const target = e.target as Element;
    const sub = target.closest('.sub');
    if (sub) placeSub(sub);
    const letter = target.closest<HTMLElement>('.lgrid button');
    clearTimeout(letterTimer);
    if (letter && letter.dataset.l !== langLetter && !(document.querySelector('.lq') as HTMLInputElement).value) {
      letterTimer = setTimeout(() => { langLetter = letter.dataset.l; renderLangList(); }, 160);
    }
    // moving across the bar while a menu is open opens the next one, like a real menu bar
    const mb = target.closest('.mb');
    if (menuOpen && mb && !mb.classList.contains('open')) {
      closeMenus(); mb.classList.add('open'); menuOpen = true;
      (mb.querySelector('.lq') as HTMLElement | null)?.focus();
    }
  });
  menus.addEventListener('scroll', () => document.querySelectorAll('#menus .sub:hover').forEach(placeSub), true);
  menus.addEventListener('click', e => {
    const target = e.target as Element;
    const letter = target.closest<HTMLElement>('.lgrid button');
    if (letter) { langLetter = letter.dataset.l; (document.querySelector('.lq') as HTMLInputElement).value = ''; renderLangList(); return; }
    const item = target.closest<HTMLElement>('.dd button[data-a]');
    if (item) { closeMenus(); run(item.dataset.a); return; }
    if (target.closest('.sub') || target.closest('.dd.lang')) return;
    const mb = target.closest<HTMLElement>('.mb');
    if (!mb) return;
    const was = mb.classList.contains('open'), i = mb.dataset.i;
    closeMenus();
    if (!was) {
      langLetter = null; renderMenus();
      const open = $(`.mb[data-i="${i}"]`);
      open.classList.add('open'); menuOpen = true;
      (open.querySelector('.lq') as HTMLElement | null)?.focus();
    }
  });
  document.addEventListener('mousedown', e => { if (!(e.target as Element).closest('#menus')) closeMenus(); });
}

// ---------- the native macOS menu bar (Mac app)
function toNative(items: Entry[]): NativeMenuNode[] {
  return items.filter(it => it === '-' || isGroup(it) || !/w/.test(it[3])).map((it): NativeMenuNode => {
    if (it === '-') return { type: 'separator' };
    if (isGroup(it)) return { type: 'submenu', label: it.label, items: toNative(it.items) };
    const [label, action, accel, flags] = it as Item;
    if (/r/.test(flags)) return { type: 'role', role: action };
    return { type: 'item', id: action, label, accelerator: nativeAccelerator(accel), checked: /t/.test(flags) ? !!toggleOn(action) : undefined };
  });
}

export async function nativeMenu(): Promise<void> {
  if (!isApp) return;
  try {
    await desktop.setMenu(MENU.map(([label, items]) => ({ type: 'submenu', label, items: toNative(items) })));
  } catch (err) {
    console.error('Couldn’t set the menu bar', err);
  }
}

/** Every item's name and shortcut, for tooltips. */
export function menuTips(): Record<string, { name: string; key: string }> {
  const tips: Record<string, { name: string; key: string }> = {};
  for (const [, items] of MENU) walk(items, it => { tips[it[1]] = { name: it[0].replace('…', ''), key: it[2] ? keyLabel(it[2]) : '' }; });
  return tips;
}
