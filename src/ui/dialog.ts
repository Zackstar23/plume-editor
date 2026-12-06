import { $, esc } from '../dom';
import { editor } from '../editor/editor';

export type Button = [value: string, label: string, primary?: 1];
export interface AskOptions { title: string; text?: string; input?: string; buttons: Button[] }
export interface AskResult { v: string; val: string }

/** A modal dialog with optional text input. Resolves with the button pressed and the input's value. */
export function ask({ title, text, input, buttons }: AskOptions): Promise<AskResult> {
  const d = $<HTMLDialogElement>('#dlg');
  const pri = (buttons.find(b => b[2]) || buttons[buttons.length - 1])[0];
  d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${input != null ? `<input id="dlgin" spellcheck="false" value="${esc(input)}">` : ''}<div class="row">${buttons.map(([v, l, p]) => `<button class="btn${p ? ' pri' : ''}" value="${v}" type="submit">${esc(l)}</button>`).join('')}</div></form>`;
  d.returnValue = '';
  return new Promise(res => {
    d.onclose = () => {
      const val = (d.querySelector('#dlgin') as HTMLInputElement | null)?.value || '';
      d.onclose = null;
      res({ v: d.returnValue || 'cancel', val });
      editor?.focus();
    };
    d.showModal();
    const inp = d.querySelector('#dlgin') as HTMLInputElement | null;
    if (inp) {
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); d.close(pri); } };
      inp.focus();
      // select the file name without its folder or extension
      const dot = inp.value.lastIndexOf('.'), sl = inp.value.lastIndexOf('/');
      inp.setSelectionRange(sl + 1, dot > sl ? dot : inp.value.length);
    } else (d.querySelector('.btn.pri') as HTMLElement | null)?.focus();
  });
}
