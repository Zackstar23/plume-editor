import { $ } from '../dom';

let timer: ReturnType<typeof setTimeout> | undefined;

/** A short message at the bottom right that fades after a few seconds. */
export function toast(msg: string): void {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove('show'), 2800);
}
