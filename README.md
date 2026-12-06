# Plume

**A fast, Notepad++-style code editor for macOS, with a built-in runner for competitive programming.**

Plume brings the things people miss from Notepad++ on Windows to the Mac: tabs that survive restarts, find and replace across every open file, line tools, encoding and line-ending control, and a language menu. It adds a run panel built for DSA practice: compile and run with one key, feed stdin, and check your solution against saved test cases.

![Plume running a C++ solution against two test cases](docs/screenshots/run-tests.png)

## Features

### Editing
- **Tabs** with unsaved markers, drag to reorder, middle-click to close. Open tabs, unsaved text and settings come back after a restart.
- **Syntax highlighting for 90+ languages**, code folding, bracket colouring, a document map, light and dark themes that follow macOS.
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

## Running it

Plume is a single `index.html` file.

- **In a browser:** open `index.html` (or serve the folder, e.g. `python3 -m http.server`). Editing, search, formatting and the language tools all work. Saving to disk, the folder sidebar and the code runner need the desktop runtime below; in the browser you can open files by dragging them in and copy text out.
- **As a Mac app:** Plume is built on the Claude desktop app's artifact runtime, which can install a web page as a standalone macOS app with file-system and process access. Open the page in the Claude desktop app, choose **Install as app**, and allow file access when asked.

To run code you need the toolchain for that language on your Mac, for example Apple's command-line tools for C/C++ (`xcode-select --install`), a JDK 11+ for Java, or the .NET 10 SDK for single-file C#.

## How it's built

- **Editor:** [Monaco](https://github.com/microsoft/monaco-editor), the editor component of VS Code, with one model per tab and saved view state, so switching tabs keeps cursor and scroll position.
- **No build step:** plain HTML, CSS and JavaScript in one file. Libraries load from a CDN, and the heavier ones (Prettier and its plugins, sql-formatter, highlight.js) load only when first needed. Monaco's AMD loader is hidden while each UMD library loads, so they register as globals instead of colliding with it.
- **Desktop bridge:** in the installed app, the page gets a `desktop` API for the file system, child processes, the native menu bar and the Dock. Every disk and process feature checks for it and degrades cleanly in a browser.
- **Runner:** the user's login-shell environment (`zsh -l`) is captured once so Homebrew, .NET, Cargo and nvm toolchains are on `PATH`. Programs run through a child process with stdin piped in, output streamed, a kill timer, a 2 MB output cap, and signal decoding. Compiler output from clang, javac, dotnet, rustc, go and Python tracebacks is parsed into editor markers.
- **Encodings:** files are read as bytes; BOMs decide UTF-8/UTF-16, otherwise strict UTF-8 is tried before falling back to Windows-1252. Saving re-encodes to the tab's chosen encoding.
- **Lossless JSON tools:** pretty-print and minify work on tokens rather than `JSON.parse`/`stringify`, so large numbers and key order are kept exactly; JSON with comments goes through Prettier.
- **Persistence:** tabs, settings, run input and test cases are kept in `localStorage`, keyed by file path.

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
