# NoteTake

> [!IMPORTANT]
> This is a side project for my education, not a product. I can't promise support or updates forever, and I'm not planning to make money from it.

A note-taking app for students, with typing and drawing. It works fully offline. Later, a school will be able to run its own server where students can back up and sync their notes.

**Status:** early demo. The Windows app has GoodNotes-style paper pages with a pen, highlighter, eraser, text boxes and a color picker, and saves notes on the device. The server and syncing do not exist yet.

**Try it in the browser:** https://justanotheral2as.github.io/WebNoteTake/. It works on phones and tablets too. The web editor saves nothing: download a note (**⋯ → Download** in the note list) to keep it, and open it in the Windows app with **Import note…**.

## Installing

Download `NoteTake_<version>_x64-setup.exe` from the [latest release](https://github.com/justAnotherAl2as/NoteTake/releases/latest). The installer is not code-signed yet, so Windows SmartScreen may warn about it.

From version 0.3.0, NoteTake updates itself. It checks GitHub shortly after starting and every 6 hours, downloads a new version in the background, and asks before installing it. **About → Check for updates** checks right away. Updates are signed, and NoteTake refuses any update that isn't signed with the project's key.

## What is in here

| Folder or file | What it is |
| :--- | :--- |
| `app/` | The Windows app: TypeScript with Tauri |
| `app/src/` | Pages, ink, text boxes, color picker, undo and the note format. Shared by the Windows app and the web editor |
| `app/src/platform.ts`, `platform.web.ts` | The only parts that differ between the Windows app and the web editor |
| `app/src-tauri/` | The Rust part: note files, and the screen eyedropper on Windows |
| `concepts_brief.md` | How the whole project is meant to work |
| `docs/FORMAT.md` | How notes are stored, and the rules that keep old notes working |
| `app/tests/fixtures/` | Sample notes from every released format, opened by the tests |
| `CLAUDE.md` | Instructions for AI assistants working on the project |
| `scripts/latest-json.mjs` | Writes the `latest.json` file that installed copies check for updates |
| `scripts/publish-web.mjs` | Copies the built web editor into the WebNoteTake repo, which GitHub Pages serves |
| `THIRD-PARTY-NOTICES.txt` | Licences of the open-source software built into the app |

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

Set `NOTETAKE_DATA_DIR` to use a different folder, for example when testing. `NOTETAKE_TEST` makes right-click menus testable without clicking native menus, and turns off automatic update checks. `NOTETAKE_UPDATE_URL` replaces the address updates are checked at.

## Contributing

Issues and pull requests are welcome. By sending a contribution, you agree that it is licensed under the same terms as NoteTake (AGPL-3.0 with the credit term in [NOTICE](NOTICE)). Changes to how notes are stored must follow [docs/FORMAT.md](docs/FORMAT.md).

## Licence

Copyright (C) 2026 Al2as (Al'two'as). NoteTake is licensed under the [GNU Affero General Public License, version 3](LICENSE).

If you share a changed version, or let others use one over a network, you must offer them its source code under the same licence. Shared versions must also keep the credit to the original author, as described in [NOTICE](NOTICE).
