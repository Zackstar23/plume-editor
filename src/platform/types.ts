// The native layer Plume talks to when it runs as the Mac app.
// The browser build has no Desktop; every feature that needs one checks `isApp` first.

export interface DirEntry { name: string; isFile: boolean; isDirectory: boolean; isSymbolicLink: boolean }
export interface Stat { size: number; isFile: boolean; isDirectory: boolean; mtimeMs: number }

export interface ProcResult {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: string | null;
  timedOut: boolean;
  truncated: boolean;
  ms: number;
}

export interface RunOptions {
  id: string;
  cmd: string;
  cwd?: string;
  env?: Record<string, string>;
  input: string;
  timeoutMs: number;
  /** Called with output as it arrives; stdout is 'o', stderr is 'e'. */
  onData?: (stream: 'o' | 'e', text: string) => void;
}

/** One entry of the native menu bar. */
export type NativeMenuNode =
  | { type: 'item'; id: string; label: string; accelerator?: string; checked?: boolean }
  | { type: 'separator' }
  | { type: 'role'; role: string }
  | { type: 'submenu'; label: string; items: NativeMenuNode[] };

export type InstallLocation = 'ok' | 'translocated' | 'dmg';

export interface Desktop {
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, data: Uint8Array | string): Promise<void>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  readdir(path: string): Promise<DirEntry[]>;
  stat(path: string): Promise<Stat>;
  realpath(path: string): Promise<string>;
  rename(from: string, to: string): Promise<void>;
  tmpdir(): Promise<string>;

  /** Runs a shell command and returns its output when it ends. */
  exec(cmd: string, opts?: { cwd?: string; env?: Record<string, string>; timeoutMs?: number }): Promise<ProcResult>;
  /** Runs a program, streaming its output through `onData`. */
  run(opts: RunOptions): Promise<ProcResult>;
  kill(id: string): Promise<void>;

  setMenu(menus: NativeMenuNode[]): Promise<void>;
  onMenu(handler: (action: string) => void): void;
  setBadge(label: string): Promise<void>;

  openDialog(opts: { directory?: boolean; multiple?: boolean; defaultPath?: string }): Promise<string[]>;
  saveDialog(opts: { defaultPath?: string }): Promise<string | null>;

  /** Files opened from Finder ("Open With", double-click, drop on the Dock icon). */
  onOpenFiles(handler: (paths: string[]) => void): void;
  /** Files dragged onto the window. The app's webview doesn't see these as DOM drop events. */
  onDragDrop(handler: (state: 'over' | 'drop' | 'leave', paths: string[]) => void): void;
  installLocation(): Promise<InstallLocation>;
  revealApplications(): Promise<void>;
}
