// Compile and run code with the compilers installed on this Mac, and check it against test cases.
import { monaco } from '../editor/monaco';
import { editor, aliasOf } from '../editor/editor';
import { active, isDirty, type Tab } from '../editor/tabs';
import { $, esc, basename } from '../dom';
import { toast } from '../ui/toast';
import { save } from '../files/save';
import {
  RUN_DEFAULT, EXT, INSTALL, bitsStdcpp, fill, parseLoc, endLine, missingTool, norm,
  type RunPaths, type Outcome,
} from './commands';
import { RS, saveRS, cmdFor, fdata, setRun, setRunView, runPanelSync, renderTests, addTest, setRunTab, rclear, rput, rblock, rerr } from './panel';
import { desktop, isApp } from '../platform/runtime';

const OUTPUT_LIMIT = 2e6;
let currentId: string | null = null, stopReq = false, busy = false;

// ---------- environment: the user's login shell PATH, so Homebrew, .NET, Cargo and nvm toolchains are found
let envP: Promise<Record<string, string>> | null = null;
function getEnv(): Promise<Record<string, string>> {
  return envP ||= (async () => {
    const r = await desktop.exec(`/bin/zsh -lc 'env; echo __PLUME__; ls -d "$HOME"/.nvm/versions/node/*/bin 2>/dev/null | tail -1'`, { timeoutMs: 15000 });
    const [envTxt, nvm = ''] = r.stdout.split('__PLUME__'), env: Record<string, string> = {};
    for (const line of envTxt.split('\n')) {
      const i = line.indexOf('=');
      if (i > 0 && /^[A-Za-z_]\w*$/.test(line.slice(0, i))) env[line.slice(0, i)] = line.slice(i + 1);
    }
    const home = env.HOME || '';
    const extra = ['/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', '/usr/local/share/dotnet', home + '/.dotnet', home + '/.dotnet/tools', home + '/.cargo/bin', nvm.trim()].filter(Boolean);
    env.PATH = [...extra, ...(env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin').split(':')].filter((v, i, a) => v && a.indexOf(v) === i).join(':');
    env.DOTNET_CLI_TELEMETRY_OPTOUT = '1';
    env.DOTNET_NOLOGO = '1';
    return env;
  })().catch(err => { envP = null; throw err; });
}

type Paths = RunPaths & { cwd: string; env: Record<string, string> };

/** Runs one command with a time limit, streaming output to `live` as it arrives. */
async function spawnRun(cmd: string, P: Paths, input: string, limit: number, live?: (k: 'o' | 'e', text: string) => void): Promise<Outcome> {
  const id = 'run-' + Math.random().toString(36).slice(2);
  const c = /[;&|<>`$(]/.test(cmd) ? cmd : 'exec ' + cmd;   // exec, so Stop reaches the program itself
  const t0 = performance.now();
  let out = '', err = '', size = 0, killed: Outcome['killed'] = null;
  currentId = id;
  const kill = (why: 'time' | 'output') => { if (!killed) { killed = why; desktop.kill(id).catch(() => {}); } };
  const timer = setTimeout(() => kill('time'), limit);
  const onData = (k: 'o' | 'e', ch: string) => {
    size += ch.length;
    if (size > OUTPUT_LIMIT) { kill('output'); return; }
    if (k === 'o') out += ch; else err += ch;
    live?.(k, ch);
  };
  try {
    const r = await desktop.run({ id, cmd: c, cwd: P.cwd, env: P.env, input: input && !input.endsWith('\n') ? input + '\n' : input, timeoutMs: limit + 5000, onData });
    return { out, err, code: r.code, signal: r.signal, error: null, killed: killed || (stopReq ? 'stop' : null), ms: r.ms };
  } catch (e) {
    return { out, err, code: null, signal: null, error: e as Error, killed, ms: Math.round(performance.now() - t0) };
  } finally {
    clearTimeout(timer);
    currentId = null;
  }
}

export function stopRun(): void {
  if (!busy) return;
  stopReq = true;
  if (currentId) desktop.kill(currentId).catch(() => {});
}

/** Saves the file (or writes an unsaved tab to a temporary file) and works out the paths for the commands. */
async function prepare(t: Tab, lang: string): Promise<Paths | null> {
  const tmp = (await desktop.tmpdir()).replace(/\/$/, '') + '/plume-run', inc = tmp + '/include';
  if (lang === 'cpp' && !(await desktop.exists(inc + '/bits/stdc++.h'))) {   // Apple's clang has no <bits/stdc++.h>; competitive code expects it
    await desktop.mkdir(inc + '/bits');
    await desktop.writeFile(inc + '/bits/stdc++.h', bitsStdcpp());
  }
  let file: string;
  if (t.path) {
    if (isDirty(t) && !(await save(t))) return null;
    file = t.path;
  } else {
    if (!EXT[lang]) return null;
    const dir = `${tmp}/tab-${t.id}`;
    await desktop.mkdir(dir);
    const cls = lang === 'java' && (/public\s+(?:final\s+)?class\s+(\w+)/.exec(t.model.getValue())?.[1] || 'Main');
    file = `${dir}/${cls || 'main'}.${EXT[lang]}`;
    await desktop.writeFile(file, t.model.getValue());
  }
  await desktop.mkdir(tmp + '/bin');
  const dir = file.slice(0, file.lastIndexOf('/')), name = basename(file).replace(/\.[^.]+$/, '');
  return { file, dir, cwd: dir, name, out: `${tmp}/bin/${t.id}-${name.replace(/[^\w.-]/g, '_')}`, inc, env: await getEnv() };
}

const setBusy = (b: boolean) => {
  busy = b;
  $<HTMLButtonElement>('#rstop').disabled = !b;
  $<HTMLButtonElement>('#rrun').disabled = $<HTMLButtonElement>('#rtests').disabled = b;
};

export async function runCode(mode: 'run' | 'tests'): Promise<void> {
  setRun(true);
  if (!isApp) {
    rclear();
    rput('Running code needs the Plume Mac app, because it uses the compilers installed on your Mac. Get it from Download for Mac at the top right.', 'i');
    return;
  }
  if (busy) return toast('Already running. Press ⌘. to stop it.');
  const t = active(), lang = t.model.getLanguageId(), c = cmdFor(lang);
  if (!c) {
    rclear();
    rput(`Plume doesn’t know how to run ${aliasOf(lang)} files yet. Click Commands… to set the command, or pick the right language in the Language menu.`, 'i');
    return;
  }
  const d = fdata(t);
  if (mode === 'tests' && !d.tests.length) { setRunView('tests'); toast('Add a test case first: an input and the output you expect.'); addTest(); return; }
  stopReq = false; setRunTab(t.id); setBusy(true);
  monaco.editor.setModelMarkers(t.model, 'plume-run', []);
  rclear();
  try {
    const P = await prepare(t, lang);
    if (!P) { rput(t.path ? 'Run cancelled: the file wasn’t saved.' : 'Save this file first, so Plume knows what kind of file it is.', 'i'); return; }
    if (c.compile) {
      rput(`Compiling ${basename(P.file)}…\n`, 'i');
      const r = await spawnRun(fill(c.compile, P), P, '', 120000);
      if (r.killed === 'stop') { rput('■ Stopped.', 'i'); return; }
      const markers: monaco.editor.IMarkerData[] = [];
      if (r.err) rerr(r.err, P.file, markers);
      if (r.out) rput(r.out);
      monaco.editor.setModelMarkers(t.model, 'plume-run', markers);
      if (r.code !== 0 || r.signal || r.error) {
        const errors = markers.filter(m => m.severity === monaco.MarkerSeverity.Error).length;
        rput(`\n■ Compile failed${markers.length ? `: ${errors} error(s). Click a line above to jump to it.` : '.'}`, 'bad');
        if (missingTool(r) || r.error) rput(`\n${INSTALL[lang] || 'The compiler for this language wasn’t found on your Mac.'}`, 'i');
        return;
      }
      rput(`Compiled in ${(r.ms / 1000).toFixed(1)} s${markers.length ? ` with ${markers.length} warning(s)` : ''}.\n`, 'i');
    }
    if (mode === 'run') {
      rput(d.input ? `Running with ${d.input.split('\n').length} line(s) of input…\n\n` : 'Running…\n\n', 'i');
      const r = await spawnRun(fill(c.run, P), P, d.input, 10000, (k, ch) => rput(ch, k === 'e' ? 'e' : undefined));
      if (r.err && !c.compile) {   // interpreted languages: point at the line in the traceback
        const m: monaco.editor.IMarkerData[] = [];
        for (const l of r.err.split('\n')) {
          const loc = parseLoc(l, P.file);
          if (loc) m.push({ severity: monaco.MarkerSeverity.Error, message: r.err.trim().split('\n').pop(), startLineNumber: loc.line, startColumn: 1, endLineNumber: loc.line, endColumn: 1000 });
        }
        if (m.length) monaco.editor.setModelMarkers(t.model, 'plume-run', m.slice(-1));
      }
      const [txt, cls] = endLine(r, 10);
      rput(txt, cls);
      if ((missingTool(r) || r.error) && !c.compile) rput(`\n${INSTALL[lang] || ''}`, 'i');
      if (r.killed === 'time' && !d.input) rput('\nTip: if the program reads input, put it in the Input box on the left.', 'i');
    } else {
      let pass = 0;
      for (const [i, x] of d.tests.entries()) {
        if (stopReq) break;
        const r = await spawnRun(fill(c.run, P), P, x.in, 5000);
        const ok = !r.killed && !r.signal && !r.error && r.code === 0;
        x.ms = r.ms;
        x.res = !ok ? 'err' : !x.out.trim() ? 'ran' : norm(r.out) === norm(x.out) ? 'pass' : 'fail';
        if (x.res === 'pass') pass++;
        rput(`${x.res === 'pass' ? '✓' : x.res === 'ran' ? '•' : '✗'} Test ${i + 1}`, x.res === 'pass' ? 'ok' : x.res === 'ran' ? '' : 'bad');
        rput(`  ${r.ms} ms\n`, 'i');
        if (x.res === 'fail') {
          const a = norm(x.out).split('\n'), b = norm(r.out).split('\n');
          let k = 0;
          while (k < a.length && a[k] === b[k]) k++;
          rput(`  First difference on output line ${k + 1}.\n  Expected:\n`, 'i'); rblock(norm(x.out).slice(0, 3000));
          rput('  Got:\n', 'i'); rblock(norm(r.out).slice(0, 3000));
        } else if (x.res === 'ran') {
          rput('  Output (no expected output to compare with):\n', 'i'); rblock(norm(r.out).slice(0, 3000));
        } else if (x.res === 'err') {
          const [txt] = endLine(r, 5);
          rput('  ' + txt.trim() + '\n', 'e');
          if (r.err) rblock(r.err.slice(0, 3000), 'e');
        }
        renderTests();
      }
      const total = d.tests.filter(x => x.res === 'pass' || x.res === 'fail' || x.res === 'err').length;
      rput(`\n${stopReq ? '■ Stopped. ' : ''}${pass} of ${total} test${total === 1 ? '' : 's'} passed`, pass === total && total ? 'ok' : 'bad');
      saveRS();
    }
  } catch (err) {
    rput(`\n■ ${err.message}`, 'bad');
  } finally {
    setBusy(false);
    $('#rout').scrollTop = $('#rout').scrollHeight;
  }
}

export function editCommands(): void {
  const t = active(), cl = t?.model.getLanguageId();
  const langs = [...new Set([...(RUN_DEFAULT[cl] || RS.cmds[cl] ? [] : [cl]), ...Object.keys(RUN_DEFAULT), ...Object.keys(RS.cmds)])].filter(Boolean);
  const d = $<HTMLDialogElement>('#dlg');
  d.returnValue = '';
  d.innerHTML = `<form method="dialog"><h3>Run commands</h3><p>Placeholders: {file} the file, {dir} its folder, {name} its name, {out} a temporary program path, {inc} Plume’s include folder. Leave Compile empty for languages that run directly.</p>
    <label for="cl">Language</label><select id="cl">${langs.map(l => `<option value="${esc(l)}">${esc(aliasOf(l))}</option>`).join('')}</select>
    <label for="cc">Compile</label><input id="cc" spellcheck="false" placeholder="none">
    <label for="cr">Run</label><input id="cr" spellcheck="false">
    <div class="row"><button class="btn grow" value="reset" type="submit">Reset to default</button><button class="btn" value="cancel" type="submit">Cancel</button><button class="btn pri" value="save" type="submit">Save</button></div></form>`;
  const sel = d.querySelector<HTMLSelectElement>('#cl'), cc = d.querySelector<HTMLInputElement>('#cc'), cr = d.querySelector<HTMLInputElement>('#cr');
  const fillIn = () => { const c = cmdFor(sel.value) || { compile: '', run: '' }; cc.value = c.compile; cr.value = c.run; };
  sel.value = cl && langs.includes(cl) ? cl : 'cpp';
  fillIn();
  sel.onchange = fillIn;
  d.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); d.close('save'); } });
  d.onclose = () => {
    d.onclose = null;
    const l = sel.value, v = d.returnValue;
    if (v === 'save') { RS.cmds[l] = { compile: cc.value.trim(), run: cr.value.trim() }; toast(`Saved the ${aliasOf(l)} run command`); }
    if (v === 'reset') { delete RS.cmds[l]; toast(`${aliasOf(l)} is back to the default command`); }
    saveRS(); runPanelSync(); editor?.focus();
  };
  d.showModal();
}
