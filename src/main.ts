// Plume's entry point: wires the modules together and opens the editor.
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles/base.css';
import './styles/toolbar.css';
import './styles/tabs.css';
import './styles/layout.css';
import './styles/find.css';
import './styles/run.css';
import './styles/status.css';

import { monaco } from './editor/monaco';
import { createEditor } from './editor/editor';
import { active, isUntitled, newTab, initTabStrip, badge } from './editor/tabs';
import { status, initStatusBar } from './editor/status';
import { $, esc } from './dom';
import { O } from './state';
import { loadOptions, loadSession, saveSession, persist, refreshFromDisk } from './session';
import { isDark, applyTheme, initTheme } from './theme';
import { addLanguageMenu } from './menu/menu-data';
import { initMenus, renderMenus } from './menu/menus';
import { initToolbar } from './menu/toolbar';
import { initKeys } from './menu/keys';
import { run, setOpt } from './actions';
import { initOpen } from './files/open';
import { initSidebar, listDir } from './files/sidebar';
import { initFindAll } from './search/find-all';
import { autoDetect, loadDetector } from './language/detect';
import { initRunPanel } from './runner/panel';
import { checkForUpdates } from './updater';
import { ask } from './ui/dialog';
import { WELCOME } from './welcome';
import { initPlatform, desktop, isApp } from './platform/runtime';

async function start(): Promise<void> {
  loadOptions();
  initTheme();
  initRunPanel();
  await initPlatform();

  initMenus(); initToolbar(); initKeys(); initTabStrip(); initStatusBar(); initFindAll(); initSidebar(); initOpen();

  const langs = addLanguageMenu();
  const editor = createEditor(isDark());
  $('#slang').innerHTML = langs.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
  if (!loadSession()) newTab({ name: 'Welcome.md', text: WELCOME });
  $('#hid').classList.toggle('on', O.hidden);
  setOpt('font', O.font);   // applies every editor option and draws the menus
  applyTheme();

  editor.onDidChangeCursorSelection(status);
  editor.onDidPaste(() => { const t = active(); if (t && isUntitled(t)) autoDetect(t); });
  editor.onDidChangeConfiguration(e => {   // ⌘-scroll zoom changes the font size outside setOpt
    if (!e.hasChanged(monaco.editor.EditorOption.fontInfo)) return;
    const f = editor.getOption(monaco.editor.EditorOption.fontSize);
    if (f !== O.font) { O.font = f; $('#zoom').textContent = f !== 14 ? Math.round(f / 14 * 100) + '%' : ''; persist(); }
  });
  document.fonts?.ready.then(() => monaco.editor.remeasureFonts());
  window.addEventListener('pagehide', saveSession);
  setTimeout(() => loadDetector().catch(() => {}), 4000);   // so a paste is detected at once

  if (isApp) await startApp();
  else $('#getmac').hidden = false;
}

async function startApp(): Promise<void> {
  document.body.classList.add('app');
  desktop.onMenu(run);
  renderMenus();
  badge();
  document.body.classList.toggle('explorer', O.explorer);
  refreshFromDisk();
  if (O.explorer) listDir(O.dir);

  const where = await desktop.installLocation().catch(() => 'ok');
  if (where !== 'ok') {
    const r = await ask({
      title: 'Move Plume to your Applications folder',
      text: where === 'dmg'
        ? 'Plume is running from the disk image. Drag it into Applications and open it from there, so macOS remembers the folders you allow it to use and updates can install.'
        : 'macOS is running Plume from a temporary location because it hasn’t been moved since it was downloaded. Drag Plume from Downloads into Applications and open it from there, so macOS remembers the folders you allow it to use and updates can install.',
      buttons: [['later', 'Not now'], ['show', 'Show Applications', 1]],
    });
    if (r.v === 'show') desktop.revealApplications().catch(() => {});
    return;   // no update check: an update can't replace an app that isn't installed
  }
  setTimeout(() => checkForUpdates(false), 5000);
}

start().catch(err => {
  console.error(err);
  const wait = document.getElementById('wait');
  if (wait) wait.textContent = 'The editor couldn’t start: ' + (err?.message || err);
});
