// Automatic updates (Mac app). Plume checks GitHub Releases on launch; updates are signed,
// and the app refuses any download whose signature doesn't match the key built into it.
import { ask } from './ui/dialog';
import { toast } from './ui/toast';
import { tabs, isDirty } from './editor/tabs';
import { saveSession } from './session';
import { isApp } from './platform/runtime';

let checking = false;

/** `manual` is true when the user picked Check for Updates…, so "no update" is worth saying. */
export async function checkForUpdates(manual = false): Promise<void> {
  if (!isApp || checking) return;
  checking = true;
  try {
    const { check } = await import('@tauri-apps/plugin-updater');
    const update = await check();
    if (!update) { if (manual) toast('Plume is up to date'); return; }
    const unsaved = tabs.filter(isDirty).length;
    const r = await ask({
      title: `Plume ${update.version} is available`,
      text: `You have ${update.currentVersion}. ${update.body ? firstLine(update.body) + ' ' : ''}Plume restarts to finish; your tabs${unsaved ? ', including unsaved text,' : ''} come back.`,
      buttons: [['later', 'Later'], ['update', 'Update and restart', 1]],
    });
    if (r.v !== 'update') return;
    let total = 0, got = 0;
    await update.downloadAndInstall(e => {
      if (e.event === 'Started') total = e.data.contentLength || 0;
      if (e.event === 'Progress') { got += e.data.chunkLength; if (total) toast(`Downloading the update… ${Math.round(got / total * 100)}%`); }
      if (e.event === 'Finished') toast('Installing the update…');
    });
    saveSession();   // the session (with unsaved text) must be on disk before the restart
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  } catch (err) {
    if (manual) toast(`Couldn’t check for updates: ${String(err?.message || err).split('\n')[0]}`);
    else console.warn('Update check failed', err);
  } finally {
    checking = false;
  }
}

/** First sentence of the release notes, without Markdown headings. */
function firstLine(body: string): string {
  const line = body.split('\n').map(l => l.replace(/^#+\s*/, '').trim()).find(l => l && !/^(what'?s changed|full changelog)/i.test(l)) || '';
  return line.length > 140 ? line.slice(0, 137) + '…' : line.replace(/^[-*]\s*/, '');
}
