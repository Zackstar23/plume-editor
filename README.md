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
- **stdin box** for sample input, with streamed output.
- **Test cases** saved per file: input plus expected output. **⇧⌘R** runs them all, marks each passed or failed with its time, and shows the first differing line.
- **Compiler errors** become squiggles in the editor; click an error line to jump to it.
- `#include <bits/stdc++.h>` works with Apple's clang, which doesn't ship that header: Plume provides one.
- Time limits (10 s per run, 5 s per test), a Stop button, and plain-English crash explanations (`SIGSEGV`, `SIGFPE`, …).
- Commands are editable per language (placeholders `{file}`, `{dir}`, `{name}`, `{out}`, `{inc}`).

### Mac app
- Native macOS menu bar, Dock icon with an unsaved-file badge, folder sidebar, open and save straight to disk, rename files.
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

To run code you need that language's toolchain on your Mac, for example Apple's command-line tools for C and C++ (`xcode-select --install`), a JDK 11+ for Java, or the .NET 10 SDK for single-file C#.

### In a browser
Open the [live demo](https://zackstar23.github.io/plume-editor/app/). Editing, search, formatting and the language tools all work. In Chrome and Edge, Open and Save work on real files on your disk; other browsers open files you drag in and save by downloading. The folder sidebar and the code runner need the Mac app.

### Build from source
Needs Rust and Node.js.
```bash
mkdir -p dist && cp app/index.html dist/
npx @tauri-apps/cli@2 build --bundles app,dmg
```
Every tag like `v1.2.0` also builds a universal `.dmg` on GitHub Actions and attaches it to the release.

## How it's built

- **Editor:** [Monaco](https://github.com/microsoft/monaco-editor), the editor component of VS Code, with one model per tab and saved view state, so switching tabs keeps cursor and scroll position.
- **One front end, three runtimes:** the same `app/index.html` runs inside the native Mac app, in a plain browser, and as a Claude desktop artifact. It detects which one it's in and switches its file and process layer; every disk and process feature degrades cleanly when it isn't available.
- **Native shell:** [Tauri 2](https://tauri.app) wraps the page in a macOS window (about 10 MB, against roughly 150 MB for Electron). Plume's own Rust commands (`src-tauri/src/ops.rs`) handle files and running programs; they're plain functions with unit tests, separate from the Tauri glue in `main.rs`.
- **No build step for the page:** plain HTML, CSS and JavaScript in one file. Libraries load from a CDN, and the heavier ones (Prettier and its plugins, sql-formatter, highlight.js) load only when first needed. Monaco's AMD loader is hidden while each UMD library loads, so they register as globals instead of colliding with it.
- **Runner:** each program runs through `/bin/sh -c` in its own process group, so a timeout or Stop kills it and anything it started. Input is written to stdin and then closed, so solutions that read until end of input finish. Output is drained on separate threads and capped at 2 MB, and crashes are reported by signal name. The user's login-shell environment (`zsh -l`) is captured once so Homebrew, .NET, Cargo and nvm toolchains are on `PATH`. Programs run through a child process with stdin piped in, output streamed, a kill timer, a 2 MB output cap, and signal decoding. Compiler output from clang, javac, dotnet, rustc, go and Python tracebacks is parsed into editor markers.
- **Encodings:** files are read as bytes; BOMs decide UTF-8/UTF-16, otherwise strict UTF-8 is tried before falling back to Windows-1252. Saving re-encodes to the tab's chosen encoding.
- **Lossless JSON tools:** pretty-print and minify work on tokens rather than `JSON.parse`/`stringify`, so large numbers and key order are kept exactly; JSON with comments goes through Prettier.
- **Persistence:** tabs, settings, run input and test cases are kept in `localStorage`, keyed by file path.

## Project structure

```
app/index.html          the whole editor: UI, Monaco setup, formatters, runner front end
index.html              the website (GitHub Pages landing page)
assets/                 website images, icons and social preview
src-tauri/src/main.rs   Mac app: window, menu bar, Tauri commands
src-tauri/src/ops.rs    files and process running, with unit tests
src-tauri/tauri.conf.json, capabilities/, icons/
.github/workflows/release.yml   builds the universal .dmg on each tag
docs/screenshots/       images used in this README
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
- The editor loads from a CDN, so the app needs an internet connection to start.
- Images and binary files aren't opened; files over 20 MB are refused.

## Acknowledgements

[Monaco Editor](https://github.com/microsoft/monaco-editor) (MIT) · [Prettier](https://github.com/prettier/prettier) (MIT) · [sql-formatter](https://github.com/sql-formatter-org/sql-formatter) (MIT) · [highlight.js](https://github.com/highlightjs/highlight.js) (BSD-3-Clause) · [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (OFL)

Inspired by [Notepad++](https://notepad-plus-plus.org/). Plume is an independent project and isn't affiliated with it.

## License

[MIT](LICENSE)
