// Which runtime the page is in: the Mac app (Tauri) or a plain browser.
import type { Desktop } from './types';

export type Runtime = 'tauri' | 'web';
export const RUNTIME: Runtime = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? 'tauri' : 'web';

/** The native layer, or null in the browser. */
export let desktop: Desktop | null = null;
/** True inside the Mac app. */
export let isApp = false;

export async function initPlatform(): Promise<void> {
  if (RUNTIME !== 'tauri') return;
  const { tauriDesktop } = await import('./tauri');   // kept out of the browser bundle's startup path
  desktop = tauriDesktop();
  isApp = true;
}
