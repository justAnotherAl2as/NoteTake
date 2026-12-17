# NoteTake

A note-taking app for students, with typing and drawing. It works fully offline. Later, a school will be able to run its own server where students can back up and sync their notes.

**Status:** early demo. The Windows app has GoodNotes-style paper pages with a pen, highlighter, eraser, text boxes and a color picker, and saves notes on the device. The server and syncing do not exist yet.

## What is in here

| Folder or file | What it is |
| :--- | :--- |
| `app/` | The Windows app: TypeScript with Tauri |
| `app/src/` | Pages, ink, text boxes, color picker, undo and the note format |
| `app/src-tauri/` | The Rust part: note files, and the screen eyedropper on Windows |
| `concepts_brief.md` | How the whole project is meant to work |
| `docs/FORMAT.md` | How notes are stored, and the rules that keep old notes working |
| `app/tests/fixtures/` | Sample notes from every released format, opened by the tests |
| `CLAUDE.md` | Instructions for AI assistants working on the project |

## Building the app on Windows

You need Node.js, Rust, and the Microsoft C++ Build Tools.

```sh
cd app
npm install
npm run tauri dev      # run while developing
npm run tauri build    # build the installer
```

Tests:

```sh
npm test                        # in app/
cargo test                      # in app/src-tauri/
```

## Where notes are stored

Notes are in `%APPDATA%\io.github.notetake.app\notes`, one folder per note:

- `note.json`: the title, paper style, pin and page order.
- `pages/<page id>.json`: one file per page. Saving rewrites only the pages that changed.

The exact format, and the rules for changing it, are in [docs/FORMAT.md](docs/FORMAT.md). Deleted notes move to the `trash` folder. Notes from older versions are converted on start, and the old file is kept in `trash`.

Set `NOTETAKE_DATA_DIR` to use a different folder, for example when testing. `NOTETAKE_TEST` makes right-click menus testable without clicking native menus.

## Licence

Copyright (C) 2026 Al2as (Al'two'as). NoteTake is licensed under the [GNU Affero General Public License, version 3](LICENSE).

If you share a changed version, or let others use one over a network, you must offer them its source code under the same licence. Shared versions must also keep the credit to the original author, as described in [NOTICE](NOTICE).
