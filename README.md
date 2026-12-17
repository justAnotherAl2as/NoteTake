# NoteTake

A note-taking app for students, with typing and drawing. It works fully offline. Later, a school will be able to run its own server where students can back up and sync their notes.

**Status:** early demo. The Windows app saves notes on the device. The server and syncing do not exist yet.

## What is in here

| Folder or file | What it is |
| :--- | :--- |
| `app/` | The Windows app: TypeScript with Tauri |
| `app/src/` | Editor, drawing, undo and the note format |
| `app/src-tauri/` | The Rust part, which reads and writes note files |
| `drawing-test/` | The first drawing test, a single web page for trying a pen without installing anything |
| `concepts_brief.md` | How the whole project is meant to work |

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

Each note is one JSON file in `%APPDATA%\io.github.notetake.app\notes`. Deleted notes move to the `trash` folder next to it.

## Licence

Copyright (C) 2026 Al2as (Al'two'as). NoteTake is licensed under the [GNU Affero General Public License, version 3](LICENSE).

If you share a changed version, or let others use one over a network, you must offer them its source code under the same licence. Shared versions must also keep the credit to the original author, as described in [NOTICE](NOTICE).
