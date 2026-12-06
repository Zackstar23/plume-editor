/** muda, Tauri's menu library, wants key names rather than punctuation. */
const KEY_NAMES: Record<string, string> = { '=': 'Equal', '-': 'Minus', '/': 'Slash', '.': 'Period' };

/** The native menu shortcut for a menu item, or undefined if the page should handle it (Alt-only shortcuts). */
export function nativeAccelerator(a: string): string | undefined {
  if (!a || !/Cmd|Ctrl/.test(a)) return undefined;
  const parts = a.split('+'), k = parts.pop() || '+';
  return [...parts, KEY_NAMES[k] || k].join('+');
}
