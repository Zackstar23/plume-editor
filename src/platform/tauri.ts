// Desktop backed by Plume's Rust commands (src-tauri/src/main.rs).
import { invoke, Channel } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { open, save } from '@tauri-apps/plugin-dialog';
import type { Desktop, ProcResult } from './types';

type Chunk = { k: 'o' | 'e'; d: string };

function b64(u8: Uint8Array): string {
  let x = '';
  for (let i = 0; i < u8.length; i += 8192) x += String.fromCharCode(...u8.subarray(i, i + 8192));
  return btoa(x);
}

/** Tauri rejects with a plain string; turn it into an Error so `err.message` works everywhere. */
async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw new Error(String((e as Error)?.message ?? e));
  }
}

export function tauriDesktop(): Desktop {
  return {
    readFile: async path => new Uint8Array(await call<ArrayBuffer>('fs_read', { path })),
    writeFile: (path, d) => call('fs_write', { path, data: b64(typeof d === 'string' ? new TextEncoder().encode(d) : d) }),
    exists: path => call('fs_exists', { path }),
    mkdir: path => call('fs_mkdir', { path }),
    readdir: path => call('fs_readdir', { path }),
    stat: path => call('fs_stat', { path }),
    realpath: path => call('fs_realpath', { path }),
    rename: (from, to) => call('fs_rename', { from, to }),
    tmpdir: () => call('tmpdir'),

    exec: (cmd, o = {}) => call<ProcResult>('exec_cmd', { cmd, cwd: o.cwd ?? null, env: o.env ?? null, timeoutMs: o.timeoutMs ?? 60000 }),
    run: ({ id, cmd, cwd, env, input, timeoutMs, onData }) => {
      const onOutput = new Channel<Chunk>();
      onOutput.onmessage = m => onData?.(m.k, m.d);
      return call<ProcResult>('run_proc', { id, cmd, cwd: cwd ?? null, env: env ?? null, input, timeoutMs, onOutput });
    },
    kill: id => call('kill_proc', { id }),

    setMenu: menus => call('set_menu', { menus }),
    onMenu: handler => { listen<string>('menu', e => handler(e.payload)); },
    setBadge: label => call('set_badge', { label: label || null }),

    openDialog: async ({ directory, multiple, defaultPath }) => {
      const r = await open({ directory, multiple, defaultPath });
      return r == null ? [] : Array.isArray(r) ? r : [r];
    },
    saveDialog: ({ defaultPath }) => save({ defaultPath }),

    onOpenFiles: handler => {
      // Paths wait in Rust until the page asks, so files opened while Plume starts aren't lost.
      const take = async () => { const paths = await call<string[]>('take_opened_files'); if (paths.length) handler(paths); };
      listen('files-opened', take);
      take();
    },
    onDragDrop: handler => {
      getCurrentWebview().onDragDropEvent(e => {
        const p = e.payload;
        if (p.type === 'drop') handler('drop', p.paths);
        else if (p.type === 'leave') handler('leave', []);
        else handler('over', []);
      });
    },
    installLocation: () => call('install_location'),
    revealApplications: () => call('reveal_applications'),
  };
}
