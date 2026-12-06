// The menu bar, defined once and drawn twice: as in-page menus and as the native macOS menu bar.
import { monaco } from '../editor/monaco';
import { isMac } from '../dom';

/**
 * [label, action, accelerator, flags]
 * flags: p = the page handles the shortcut itself, d = Mac app only, w = browser only,
 *        t = toggle (shows a check mark), r = native role (Cut/Copy/Paste, native menu only)
 */
export type Item = [label: string, action: string, accel: string, flags: string];
export type Group = { label: string; items: Entry[] };
export type Entry = Item | Group | '-';
export type Menu = [name: string, items: Entry[]];

export const isGroup = (e: Entry): e is Group => typeof e === 'object' && !Array.isArray(e);

export const MENU: Menu[] = [
  ['File', [
    ['New', 'new', 'CmdOrCtrl+N', 'p'], ['Open…', 'open', 'CmdOrCtrl+O', 'p'], ['Open folder…', 'folder', 'CmdOrCtrl+Shift+O', 'pd'], '-',
    ['Save', 'save', 'CmdOrCtrl+S', 'p'], ['Save as…', 'saveAs', 'CmdOrCtrl+Shift+S', 'p'], ['Save all', 'saveAll', 'CmdOrCtrl+Alt+S', 'p'], ['Rename…', 'rename', '', ''], '-',
    ['Copy whole file', 'copyAll', '', 'w'], ['Close tab', 'close', 'CmdOrCtrl+W', 'p'], ['Close all tabs', 'closeAll', '', '']]],
  ['Edit', [
    ['Undo', 'undo', 'CmdOrCtrl+Z', ''], ['Redo', 'redo', 'CmdOrCtrl+Shift+Z', ''], '-',
    ['Cut', 'cut', '', 'r'], ['Copy', 'copy', '', 'r'], ['Paste', 'paste', '', 'r'], ['Select all', 'selectAll', 'CmdOrCtrl+A', ''], '-',
    ['Duplicate line', 'dup', 'Shift+Alt+Down', ''], ['Move line up', 'up', 'Alt+Up', ''], ['Move line down', 'down', 'Alt+Down', ''],
    ['Delete line', 'del', 'CmdOrCtrl+Shift+K', ''], ['Join lines', 'join', 'Ctrl+J', ''], ['Toggle comment', 'comment', 'CmdOrCtrl+/', ''], '-',
    ['Column selection mode', 'column', '', 't'], ['Select all occurrences', 'allOcc', 'CmdOrCtrl+Shift+L', ''],
    ['Add cursor above', 'curUp', 'Alt+CmdOrCtrl+Up', ''], ['Add cursor below', 'curDown', 'Alt+CmdOrCtrl+Down', '']]],
  ['Search', [
    ['Find…', 'find', 'CmdOrCtrl+F', ''], ['Replace…', 'replace', 'Alt+CmdOrCtrl+F', ''], ['Find next', 'next', 'CmdOrCtrl+G', ''], ['Find previous', 'prev', 'CmdOrCtrl+Shift+G', ''], '-',
    ['Find in all tabs…', 'findAll', 'CmdOrCtrl+Shift+F', 'p'], ['Go to line…', 'goto', 'Ctrl+G', '']]],
  ['Tools', [
    ['Sort lines A→Z', 'sortA', '', ''], ['Sort lines Z→A', 'sortD', '', ''], ['Sort lines, ignore case', 'sortI', '', ''], ['Reverse lines', 'rev', '', ''], '-',
    ['Remove duplicate lines', 'dedupe', '', ''], ['Remove empty lines', 'empty', '', ''], ['Trim trailing spaces', 'trimT', '', ''], ['Trim leading spaces', 'trimL', '', ''], ['Trim both', 'trimB', '', ''], '-',
    ['UPPERCASE', 'upper', '', ''], ['lowercase', 'lower', '', ''], ['Title Case', 'title', '', ''], ['iNVERT cASE', 'invert', '', '']]],
  ['View', [
    ['Word wrap', 'wrap', 'Alt+Z', 'pt'], ['Show whitespace', 'ws', '', 't'], ['Document map', 'minimap', '', 't'], ['Folder sidebar', 'explorer', 'CmdOrCtrl+B', 'ptd'], '-',
    { label: 'Theme', items: [['Follow system', 'theme:system', '', 't'], ['Light', 'theme:light', '', 't'], ['Dark', 'theme:dark', '', 't']] }, '-',
    ['Fold all', 'foldAll', '', ''], ['Unfold all', 'unfoldAll', '', ''], '-',
    ['Zoom in', 'zoomIn', 'CmdOrCtrl+=', 'p'], ['Zoom out', 'zoomOut', 'CmdOrCtrl+-', 'p'], ['Actual size', 'zoom0', 'CmdOrCtrl+0', 'p']]],
  ['Format', [
    ['Format document', 'fmt', 'Shift+Alt+F', 'p'], ['Format selection', 'fmtSel', '', ''], '-',
    ['Pretty-print JSON', 'jsonPretty', '', ''], ['Minify JSON', 'jsonMin', '', ''], ['Sort JSON keys', 'jsonSort', '', ''], ['Validate JSON', 'jsonCheck', '', ''], '-',
    ['Pretty-print XML', 'xmlPretty', '', ''], ['Minify XML', 'xmlMin', '', ''], ['Validate XML', 'xmlCheck', '', ''], '-',
    { label: 'Indentation', items: [['Indent with 2 spaces', 'ind2', '', 't'], ['Indent with 4 spaces', 'ind4', '', 't'], ['Indent with tabs', 'indTab', '', 't'], '-',
      ['Convert indents to spaces', 'toSpaces', '', ''], ['Convert indents to tabs', 'toTabs', '', ''], ['Detect from file', 'indDetect', '', '']] },
    { label: 'Convert selection', items: [['Base64 encode', 'b64e', '', ''], ['Base64 decode', 'b64d', '', ''], '-', ['URL encode', 'urle', '', ''], ['URL decode', 'urld', '', ''], '-',
      ['HTML escape', 'htmle', '', ''], ['HTML unescape', 'htmld', '', ''], '-', ['JSON string escape', 'jse', '', ''], ['JSON string unescape', 'jsd', '', '']] }]],
  // Language is inserted here once Monaco's languages are known (addLanguageMenu)
  ['Run', [
    ['Run', 'run', 'CmdOrCtrl+R', 'p'], ['Run all tests', 'runTests', 'CmdOrCtrl+Shift+R', 'p'], ['Stop', 'stop', 'CmdOrCtrl+.', 'p'], '-',
    ['Run panel', 'runPanel', 'CmdOrCtrl+J', 'pt'], ['Add test case', 'addTest', '', ''], ['Run commands…', 'runCmds', '', '']]],
];

/** Calls fn for every item, including those inside submenus. */
export function walk(items: Entry[], fn: (it: Item) => void): void {
  for (const it of items) {
    if (it === '-') continue;
    if (isGroup(it)) walk(it.items, fn); else fn(it);
  }
}

/** "CmdOrCtrl+Shift+F" → "⇧⌘F" on a Mac. */
export function keyLabel(a: string): string {
  return a.replace(/CmdOrCtrl/g, isMac ? '⌘' : 'Ctrl').replace(/Ctrl/g, isMac ? '⌃' : 'Ctrl').replace(/Shift/g, '⇧').replace(/Alt/g, isMac ? '⌥' : 'Alt')
    .replace(/Up/g, '↑').replace(/Down/g, '↓').replace(/\+(?!$)/g, isMac ? '' : '+');
}

/** [id, display name] of every language except plain text, A→Z. */
export let LANGS: [string, string][] = [];

/** Adds the Language menu (A–Z submenus) between Format and Run. */
export function addLanguageMenu(): [string, string][] {
  const all = monaco.languages.getLanguages().map(l => [l.id, (l.aliases && l.aliases[0]) || l.id] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
  LANGS = all.filter(l => l[0] !== 'plaintext');
  const groups: Record<string, Item[]> = {};
  for (const [id, n] of LANGS) {
    const k = /[a-z]/i.test(n[0]) ? n[0].toUpperCase() : '#';
    (groups[k] ||= []).push([n, 'lang:' + id, '', 't']);
  }
  MENU.splice(MENU.findIndex(m => m[0] === 'Run'), 0, ['Language', [
    ['Auto-detect', 'lang:auto', '', ''], ['Plain Text', 'lang:plaintext', '', 't'], '-',
    ...Object.keys(groups).sort().map(k => ({ label: k, items: groups[k] })),
  ]]);
  return all;
}
