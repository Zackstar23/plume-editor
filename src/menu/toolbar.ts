// The icon toolbar. Icons that don't fit fold into a » menu; hovering one shows what it does.
import { $, esc } from '../dom';
import { O } from '../state';
import { toggleOn, menuTips } from './menus';
import { run } from '../actions';
import { isApp } from '../platform/runtime';

const ICON: Record<string, string> = {
  new: '<path d="M6 3h7l4 4v14H6z"/><path d="M13 3v4h4"/><path d="M11.5 11v6M8.5 14h6"/>',
  open: '<path d="M3 7V5h6l2 2h9v3"/><path d="M3 19 5.5 10H22l-2.5 9z"/><path d="M3 7v12"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M8 20v-6h8v6"/>',
  saveAll: '<path d="M8 2h10l3 3v12"/><path d="M4 6h10l3 3v12H4z"/><path d="M7 21v-5h7v5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>',
  find: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 6 6"/>',
  replace: '<path d="M4 7h12l-3-3M20 17H8l3 3"/>',
  findAll: '<path d="M3 5h8M3 10h5M3 15h4"/><circle cx="15" cy="13" r="4.5"/><path d="m18.5 16.5 3 3"/>',
  sortA: '<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5"/><path d="M13 6h8M13 12h6M13 18h4"/>',
  comment: '<path d="m9 4-4 16M15 4l-4 16"/>',
  wrap: '<path d="M3 6h18M3 12h14a3 3 0 0 1 0 6h-5"/><path d="m14 15-3 3 3 3"/><path d="M3 18h5"/>',
  ws: '<path d="M5 18h14"/><circle cx="7" cy="9" r="1.2"/><circle cx="12" cy="9" r="1.2"/><path d="M15 6h4M17 6v7"/>',
  column: '<path d="M5 4v16M19 4v16"/><rect x="8" y="7" width="8" height="10" rx="1"/>',
  explorer: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  minimap: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M16 4v16M18 8h1M18 11h1M18 14h1"/>',
  run: '<path d="M7 4.5v15l12.5-7.5z"/>',
  fmt: '<path d="M4 6h16M8 10h12M8 14h12M4 18h16"/><path d="m3 9 2.5 1.5L3 12"/>',
  theme: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" stroke="none"/>',
  zoomIn: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 6 6M8 10.5h5M10.5 8v5"/>',
  zoomOut: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 6 6M8 10.5h5"/>',
};
const TOOLS = ['new', 'open', 'save', 'saveAll', 'close', '|', 'undo', 'redo', '|', 'find', 'replace', 'findAll', '|', 'run', 'fmt', 'sortA', 'comment', 'column', '|', 'theme', 'wrap', 'ws', 'minimap', 'explorer', '|', 'zoomIn', 'zoomOut'];
const HELP: Record<string, string> = {
  new: 'Opens a blank tab for a new file.', open: 'Opens files from your Mac.',
  save: 'Saves this tab. A new file asks where to save it.', saveAll: 'Saves every tab that has unsaved changes.',
  close: 'Closes this tab and asks first if it has unsaved changes.', undo: 'Takes back your last change.', redo: 'Puts back a change you undid.',
  find: 'Searches this file. The box has match case, whole word and regex options.', replace: 'Finds text in this file and replaces it, one match or all at once.',
  findAll: 'Searches every open tab at once. Click a result to jump to that line.',
  sortA: 'Sorts the selected lines A→Z, or the whole file if nothing is selected.', comment: 'Comments out the current lines, or uncomments them.',
  column: 'While on, dragging selects a rectangular block, so you can type on many lines at once.',
  wrap: 'Wraps long lines to fit the window instead of scrolling sideways.', ws: 'Shows spaces and tabs as faint dots and arrows.',
  minimap: 'Shows a small map of the whole file on the right. Click it to jump.', explorer: 'Shows your folders on the left so you can open files.',
  zoomIn: 'Makes the editor text bigger.', theme: 'Click to switch: follow macOS → light → dark. Also in View → Theme.',
  run: 'Compiles and runs this file with the compilers on your Mac. Input and test cases are in the run panel (⌘J).',
  fmt: 'Tidies the whole file: indents, spacing and line breaks. Works for JS, TS, JSON, HTML, CSS, Markdown, YAML, SQL and XML.',
  zoomOut: 'Makes the editor text smaller. ⌘0 resets it.',
};

let tips: Record<string, { name: string; key: string }> | null = null;
function tipFor(a: string): { name: string; key: string } {
  if (a === 'theme') return { name: `Theme: ${{ system: 'follow system', light: 'light', dark: 'dark' }[O.theme]}`, key: '' };
  tips ||= menuTips();
  return tips[a] || { name: a, key: '' };
}

let hidden: string[] = [];

export function renderTools(): void {
  $('#tools').innerHTML = TOOLS.filter(a => a !== 'explorer' || isApp).map(a => a === '|' ? '<span class="sep"></span>'
    : `<button type="button" data-a="${a}" aria-label="${esc(tipFor(a).name)}" class="${toggleOn(a) ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICON[a]}</svg></button>`).join('')
    + '<button type="button" class="more" data-more="1" aria-label="More tools" aria-haspopup="menu">»</button>';
  fitTools();
}

/** Icons that don't fit move into the » menu, from the right end. */
function fitTools(): void {
  const box = $('#tools'), more = box.querySelector<HTMLElement>('.more');
  if (!more) return;
  const items = [...box.children].filter(x => x !== more) as HTMLElement[];
  items.forEach(x => x.style.display = '');
  more.style.display = 'none';
  const avail = box.clientWidth - 8, w = (x: HTMLElement) => x.offsetWidth + (x.classList.contains('sep') ? 10 : 1);
  let total = items.reduce((n, x) => n + w(x), 0);
  hidden = [];
  if (total <= avail) { if ($('#tmore').classList.contains('open')) closeMore(); return; }
  more.style.display = '';
  const room = avail - more.offsetWidth - 2;
  for (let i = items.length - 1; i >= 0 && total > room; i--) {
    total -= w(items[i]); items[i].style.display = 'none';
    if (items[i].dataset.a) hidden.unshift(items[i].dataset.a);
  }
  // don't leave a separator dangling at the end
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].style.display === 'none') continue;
    if (items[i].classList.contains('sep')) items[i].style.display = 'none';
    break;
  }
  if ($('#tmore').classList.contains('open')) openMore();
}

function openMore(): void {
  const m = $('#tmore'), btn = $('#tools .more');
  const groups: string[][] = [];
  let g: string[] = [];
  for (const a of TOOLS) {
    if (a === '|') { if (g.length) groups.push(g); g = []; } else if (hidden.includes(a)) g.push(a);
  }
  if (g.length) groups.push(g);
  m.innerHTML = groups.map(g => g.map(a => {
    const t = tipFor(a);
    return `<button type="button" role="menuitem" data-a="${a}" class="${toggleOn(a) ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICON[a]}</svg>${esc(t.name)}${t.key ? `<kbd>${esc(t.key)}</kbd>` : ''}</button>`;
  }).join('')).join('<hr>');
  m.classList.add('open'); btn.classList.add('open');
  const r = btn.getBoundingClientRect();
  m.style.top = (r.bottom + 4) + 'px';
  m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px';
}

function closeMore(): void {
  $('#tmore').classList.remove('open');
  document.querySelector('#tools .more')?.classList.remove('open');
}

// ---------- tooltips: name, shortcut, on/off state and a sentence on what the button does
let tipTimer: ReturnType<typeof setTimeout> | undefined;
function showTip(b: HTMLElement): void {
  const isMore = !!b.dataset.more;
  if (isMore && $('#tmore').classList.contains('open')) return;
  const a = b.dataset.a, t = isMore ? { name: 'More tools', key: '' } : tipFor(a), tip = $('#tip'), on = isMore ? undefined : toggleOn(a);
  const help = isMore ? 'Toolbar icons that don’t fit in this window. Widen the window to see them all.' : HELP[a] || '';
  tip.innerHTML = `<b>${esc(t.name)}</b>${t.key ? `<kbd>${esc(t.key)}</kbd>` : ''}${on !== undefined ? `<em>${on ? 'On' : 'Off'}</em>` : ''}<span>${esc(help)}</span>`;
  tip.classList.add('show');
  const r = b.getBoundingClientRect(), w = tip.offsetWidth;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tip.style.top = (r.bottom + 8) + 'px';
}
function hideTip(): void { clearTimeout(tipTimer); $('#tip').classList.remove('show'); }

export function initToolbar(): void {
  const tools = $('#tools'), more = $('#tmore');
  more.addEventListener('mousedown', e => e.preventDefault());
  more.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLElement>('button[data-a]'); if (b) { closeMore(); run(b.dataset.a); } });
  document.addEventListener('mousedown', e => { if (!(e.target as Element).closest('#tmore, #tools .more')) closeMore(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMore(); });
  new ResizeObserver(() => fitTools()).observe(tools);

  tools.addEventListener('mouseover', e => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => showTip(b), $('#tip').classList.contains('show') ? 0 : 350);
  });
  tools.addEventListener('mouseleave', hideTip);
  tools.addEventListener('mouseout', e => { if (!(e.relatedTarget as Element | null)?.closest?.('#tools button')) hideTip(); });
  tools.addEventListener('focusin', e => { const b = (e.target as Element).closest<HTMLElement>('button'); if (b) showTip(b); });
  tools.addEventListener('focusout', hideTip);
  tools.addEventListener('mousedown', e => { if ((e.target as Element).closest('button')) e.preventDefault(); });
  tools.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    hideTip();
    if (b.dataset.more) { if (more.classList.contains('open')) closeMore(); else openMore(); return; }
    run(b.dataset.a);
  });
  // a click, a key, a dialog or leaving the window always clears the tooltip (a modal dialog swallows the mouseout that would)
  document.addEventListener('mousemove', e => { if ($('#tip').classList.contains('show') && !(e.target as Element).closest?.('#tools button')) hideTip(); });
  for (const t of ['keydown', 'wheel']) document.addEventListener(t, hideTip, true);
  window.addEventListener('blur', hideTip);
  new MutationObserver(() => { if (document.querySelector('dialog[open]')) hideTip(); }).observe($('#dlg'), { attributes: true, attributeFilter: ['open'] });
}
