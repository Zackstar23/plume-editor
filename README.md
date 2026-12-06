# Plume

**A fast, Notepad++-style code editor for macOS, with a built-in runner for competitive programming.**

**[⬇ Download for Mac](https://github.com/Zackstar23/plume-editor/releases/latest)** (Apple silicon and Intel) · **[Website](https://zackstar23.github.io/plume-editor/)** · **[Try it in your browser](https://zackstar23.github.io/plume-editor/app/)**

Plume brings the things people miss from Notepad++ on Windows to the Mac: tabs that survive restarts, find and replace across every open file, line tools, encoding and line-ending control, and a language menu. It adds a run panel built for DSA practice: compile and run with one key, feed stdin, and check your solution against saved test cases.

![Plume running a C++ solution against two test cases](docs/screenshots/run-tests.png)

## Features

### Editing
- **Tabs** with unsaved markers, drag to reorder, middle-click to close. Open tabs, unsaved text and settings come back after a restart.
- **Syntax highlighting for 90+ languages**, code folding, bracket colouring, a document map, and light and dark themes (follow macOS, or pick one in View → Theme).
- **Multi-cursor and column editing**: ⌥-click to add cursors, ⇧⌥-drag for a rectangular selection, a column-selection mode, select all occurrences.
- **Line tools**: sort (A→Z, Z→A, ignore case), reverse, remove duplicate or empty lines, trim, change case, duplicate and move lines.

### Search
- Find and replace with regex, match case and whole word.
- **Find in all tabs**: results grouped by file, click a result to jump to the line; replace across every open tab with per-tab undo.

### Format and Language
- **Format document** (⇧⌥F) with Prettier (JavaScript, TypeScript, HTML, CSS, SCSS, Less, Markdown, YAML, GraphQL), sql-formatter (SQL, MySQL, PostgreSQL) and built-in formatters for JSON and XML.
- **JSON and XML tools**: lossless pretty-print, minify, sort keys, validate with a jump to the failing line.
- **Conversions** on the selection: Base64, URL encoding, HTML and JSON string escaping, both ways.
- **Language panel**: search box plus an A–Z grid. **Auto-detect** uses the file name, then telltale lines (`#include`, `using System;`, `def …:`), then highlight.js scoring. It runs on its own when you paste code into a new tab.
- **Encodings and line endings**: UTF-8, UTF-8 with BOM, UTF-16 LE/BE, Latin-1; LF or CRLF; indentation with spaces or tabs.

### Run and test (for DSA practice)
- **⌘R** compiles and runs the current file: C++, C, Rust and Swift are compiled; Python, Java, JavaScript, TypeScript, C#, Go, Ruby, PHP and shell run directly.
- **stdin box** for sample input, with output streamed line by line as the program prints it.
- **Test cases** saved per file: input plus expected output. **⇧⌘R** runs them all, marks each passed or failed with its time, and shows the first differing line.
- **Compiler errors** become squiggles in the editor; click an error line to jump to it.
- `#include <bits/stdc++.h>` works with Apple's clang, which doesn't ship that header: Plume provides one.
- Time limits (10 s per run, 5 s per test), a Stop button, and plain-English crash explanations (`SIGSEGV`, `SIGFPE`, …).
- Commands are editable per language (placeholders `{file}`, `{dir}`, `{name}`, `{out}`, `{inc}`).

### Mac app
- Native macOS menu bar with every menu (File, Edit, Search, Tools, View, Format, Language, Run), and a Dock icon badge counting unsaved files.
- **Open With → Plume** from Finder, drag files onto the window or the Dock icon, and the system Open and Save panels.
- Folder sidebar, save straight to disk, rename files.
- **Updates itself:** Plume checks GitHub Releases on launch and installs signed updates in one click.
- Works offline: the editor and every formatter are bundled into the app.
- The toolbar folds icons that don't fit into a **»** menu, so nothing is lost on a small screen.

| Language panel | Format menu |
|---|---|
| ![Language panel with search and A–Z grid](docs/screenshots/language-menu.png) | ![Format menu with JSON, XML and indentation tools](docs/screenshots/format-menu.png) |

![Find in all tabs](docs/screenshots/find-in-tabs.png)

## Install

### Mac app
1. Download `Plume_…_universal.dmg` from the [latest release](https://github.com/Zackstar23/plume-editor/releases/latest).
2. Open it and drag **Plume** into **Applications**.
3. The first time you open Plume, macOS says it can't verify the developer, because Plume isn't signed with a paid Apple Developer account. Click **Done**, then go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway** next to Plume. You only do this once.

   Or, in Terminal: `xattr -dr com.apple.quarantine /Applications/Plume.app`

After that, Plume updates itself: when a new version is out, it offers to install it and restarts with your tabs as they were.

To run code you need that language's toolchain on your Mac, for example Apple's command-line tools for C and C++ (`xcode-select --install`), a JDK 11+ for Java, or the .NET 10 SDK for single-file C#.

### In a browser
Open the [live demo](https://zackstar23.github.io/plume-editor/app/). Editing, search, formatting and the language tools all work. In Chrome and Edge, Open and Save work on real files on your disk; other browsers open files you drag in and save by downloading. The folder sidebar and the code runner need the Mac app.

### Build from source
Needs Node.js 20+ and Rust.
```bash
npm ci
npm run dev          # the editor in a browser at http://localhost:5173
npm run tauri dev    # the Mac app, with live reload
npm run tauri build  # Plume.app and a .dmg in src-tauri/target/release/bundle
npm test             # unit tests (Vitest); Rust tests: cd src-tauri && cargo test
```

### Releasing (maintainers)
1. Once: run `./scripts/setup-signing.sh` on your Mac. It creates the update-signing key and a self-signed code-signing certificate, stores them as GitHub Actions secrets and writes the update public key into `src-tauri/tauri.conf.json` (commit that).
2. Bump `version` in `package.json` and `src-tauri/tauri.conf.json`, then push a tag such as `v1.2.0`. The Release workflow builds a signed universal app, attaches the `.dmg`, the update archive and `latest.json` to the release, and installed copies offer the update on their next launch.

## How it's built

- **Editor:** [Monaco](https://github.com/microsoft/monaco-editor), the editor component of VS Code, with one model per tab and saved view state, so switching tabs keeps cursor and scroll position.
- **TypeScript front end, built with Vite:** small modules for tabs, menus, search, formatting, language detection and the runner (see Project structure). Monaco, Prettier, sql-formatter and highlight.js are npm dependencies bundled into the app; the heavy ones are split into chunks that load the first time they're needed.
- **One front end, two runtimes:** the same build runs inside the Mac app and in a plain browser. A small platform interface (`src/platform/`) is backed by Tauri in the app; in the browser every disk and process feature degrades cleanly.
- **Native shell:** [Tauri 2](https://tauri.app) wraps the page in a macOS window and uses the system's WebKit instead of shipping a browser. Plume's own Rust commands handle files, running programs, the menu bar, the Dock badge and files opened from Finder. The file and process code (`src-tauri/src/ops.rs`) is plain Rust with unit tests, separate from the Tauri glue in `main.rs`.
- **Runner:** each program runs through `/bin/sh -c` in its own process group, so a timeout or Stop kills it and anything it started. Input is written to stdin and then closed, so solutions that read until end of input finish. Output is read on separate threads, cut at UTF-8 character boundaries and streamed to the page over a Tauri channel as it arrives, capped at 2 MB. Crashes are reported by signal name. The user's login-shell environment (`zsh -l`) is captured once so Homebrew, .NET, Cargo and nvm toolchains are on `PATH`. Compiler output from clang, javac, dotnet, rustc, go and Python tracebacks is parsed into editor markers.
- **Updates:** [tauri-plugin-updater](https://v2.tauri.app/plugin/updater/) reads `latest.json` from the newest GitHub release and verifies each download against the public key built into the app. Builds are signed with one stable certificate, so macOS keeps folder permissions across updates.
- **Encodings:** files are read as bytes; BOMs decide UTF-8/UTF-16, otherwise strict UTF-8 is tried before falling back to Windows-1252. Saving re-encodes to the tab's chosen encoding.
- **Lossless JSON tools:** pretty-print and minify work on tokens rather than `JSON.parse`/`stringify`, so large numbers and key order are kept exactly; JSON with comments goes through Prettier.
- **Persistence:** tabs, settings, run input and test cases are kept in `localStorage`, keyed by file path.

## Project structure

```
index.html                 the editor's page (Vite entry)
src/
  main.ts                  start-up: wires the modules together
  editor/                  Monaco setup, tabs, status bar, text encodings
  menu/                    menu definitions, in-page menus, native menu bar, toolbar, shortcuts
  files/                   open, save, folder sidebar
  search/                  find and replace in all tabs
  format/                  Prettier and SQL, lossless JSON tools, XML tools
  language/                language detection
  runner/                  run panel, compile-and-run, test cases, compiler-output parsing
  platform/                the native layer: Tauri in the app, nothing in the browser
  updater.ts, theme.ts, session.ts
  styles/                  CSS, one file per part of the window
  __tests__/               unit tests (Vitest)
src-tauri/
  src/main.rs              Mac app: window, menu bar, Dock badge, Finder opens, Tauri commands
  src/ops.rs               files and process running, with unit tests
  Info.plist               file types for Open With, folder-permission messages
  tauri.conf.json, capabilities/, icons/
site/                      the website (landing page, images, sitemap)
scripts/setup-signing.sh   one-time creation of the release signing keys
.github/workflows/         CI, signed releases, website deploy
docs/screenshots/          images used in this README
```

## Keyboard shortcuts

| Action | Shortcut |
|---|---|
| New / Open / Save / Save as / Save all | ⌘N / ⌘O / ⌘S / ⇧⌘S / ⌥⌘S |
| Close tab | ⌘W |
| Find / Replace / Find in all tabs | ⌘F / ⌥⌘F / ⇧⌘F |
| Go to line | ⌃G |
| Format document | ⇧⌥F |
| Run / Run all tests / Stop / Run panel | ⌘R / ⇧⌘R / ⌘. / ⌘J |
| Folder sidebar / Word wrap | ⌘B / ⌥Z |
| Add cursor / Column select / Select all matches | ⌥-click / ⇧⌥-drag / ⇧⌘L |
| Zoom in / out / reset | ⌘= / ⌘- / ⌘0 |

## Limitations

- Formatting covers web languages, SQL, JSON and XML. There is no formatter for C++, Java, C#, Python or Rust, since those formatters can't run inside the page.
- Plume isn't notarised by Apple (that needs a paid Developer ID), so the first launch needs **Open Anyway** once.
- Images and binary files aren't opened; files over 20 MB are refused.

## Acknowledgements

[Monaco Editor](https://github.com/microsoft/monaco-editor) (MIT) · [Prettier](https://github.com/prettier/prettier) (MIT) · [sql-formatter](https://github.com/sql-formatter-org/sql-formatter) (MIT) · [highlight.js](https://github.com/highlightjs/highlight.js) (BSD-3-Clause) · [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (OFL)

Inspired by [Notepad++](https://notepad-plus-plus.org/). Plume is an independent project and isn't affiliated with it.

## License

[MIT](LICENSE)
