// The single Monaco editor instance. Each tab swaps its own model into it.
import { monaco } from './monaco';
import { $ } from '../dom';
import { O } from '../state';

export let editor: monaco.editor.IStandaloneCodeEditor | null = null;

export function defineThemes(): void {
  monaco.editor.defineTheme('plume-light', {
    base: 'vs', inherit: true, rules: [], colors: {
      'editor.background': '#ffffff', 'editorLineNumber.foreground': '#b0aea8', 'editorLineNumber.activeForeground': '#d4441a',
      'editor.lineHighlightBackground': '#f7f5f1', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': '#fbcfbd',
      'editorCursor.foreground': '#d4441a', 'minimap.background': '#fbfaf8',
    },
  });
  monaco.editor.defineTheme('plume-dark', {
    base: 'vs-dark', inherit: true, rules: [], colors: {
      'editor.background': '#1b1b1d', 'editorLineNumber.foreground': '#5a5a60', 'editorLineNumber.activeForeground': '#ff7a4d',
      'editor.lineHighlightBackground': '#232326', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': '#5a3326',
      'editorCursor.foreground': '#ff7a4d', 'minimap.background': '#19191b',
    },
  });
}

export function createEditor(dark: boolean): monaco.editor.IStandaloneCodeEditor {
  defineThemes();
  $('#wait').remove();
  editor = monaco.editor.create($('#ed'), {
    model: null, theme: dark ? 'plume-dark' : 'plume-light', automaticLayout: true,
    fontFamily: "'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace", fontSize: O.font, lineHeight: 1.55, fontLigatures: false,
    folding: true, showFoldingControls: 'always', bracketPairColorization: { enabled: true }, renderLineHighlight: 'all', smoothScrolling: true,
    scrollBeyondLastLine: false, padding: { top: 8 }, fixedOverflowWidgets: true, unicodeHighlight: { ambiguousCharacters: false },
    mouseWheelZoom: true, find: { addExtraSpaceOnTop: false, seedSearchStringFromSelection: 'selection' },
  });
  return editor;
}

/** Monaco's display name for a language id, e.g. "cpp" → "C++". */
export function aliasOf(id: string): string {
  const l = monaco.languages.getLanguages().find(x => x.id === id);
  return (l?.aliases && l.aliases[0]) || id;
}

/** Applies one edit as its own undo step. */
export function applyText(range: monaco.IRange, text: string, source = 'plume'): void {
  editor.pushUndoStop();
  editor.executeEdits(source, [{ range, text }]);
  editor.pushUndoStop();
}
