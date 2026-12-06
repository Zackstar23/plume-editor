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

export function applyTheme(): void {
  document.documentElement.style.colorScheme = O.theme === 'light' || O.theme === 'dark' ? O.theme : '';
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
  // before the editor loads, so the page doesn't flash the wrong colours
  if (O.theme === 'light' || O.theme === 'dark') document.documentElement.style.colorScheme = O.theme;
  darkQuery.addEventListener?.('change', applyTheme);
}
