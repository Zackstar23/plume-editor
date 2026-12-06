// Light, dark, or follow macOS. A chosen theme overrides the system setting through color-scheme.
import { monaco } from './editor/monaco';
import { O, type Theme } from './state';
import { refreshMenus } from './menu/menus';
import { persist } from './session';
import { toast } from './ui/toast';

const darkQuery = matchMedia('(prefers-color-scheme: dark)');

export function isDark(): boolean {
  if (O.theme === 'light' || O.theme === 'dark') return O.theme === 'dark';
  return darkQuery.matches;
}

/**
 * Sets the page's colours to the chosen theme. The build rewrites the CSS light-dark() colours into
 * variables that follow macOS's setting, so a chosen theme has to switch them through data-theme
 * (see :root[data-theme] in base.css); color-scheme alone isn't enough.
 */
function setPageTheme(): void {
  const root = document.documentElement, chosen = O.theme === 'light' || O.theme === 'dark' ? O.theme : null;
  if (chosen) root.dataset.theme = chosen; else delete root.dataset.theme;
  root.style.colorScheme = chosen || '';
}

export function applyTheme(): void {
  setPageTheme();
  monaco.editor.setTheme(isDark() ? 'plume-dark' : 'plume-light');
}

export function setTheme(v: Theme, announce = false): void {
  O.theme = v;
  applyTheme(); refreshMenus(); persist();
  if (announce) toast(`Theme: ${{ system: 'follows macOS', light: 'light', dark: 'dark' }[v]}`);
}

/** Next theme for the toolbar button: follow macOS → light → dark. */
export function nextTheme(): Theme {
  return ({ system: 'light', light: 'dark', dark: 'system' } as const)[O.theme] || 'system';
}

export function initTheme(): void {
  setPageTheme();   // before the editor loads, so the page doesn't flash the wrong colours
  darkQuery.addEventListener?.('change', applyTheme);
}
