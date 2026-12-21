# NoteTake: instructions for AI assistants

NoteTake is an open-source note-taking app for students: a Windows app now, and later a school-hosted Linux server for backup and syncing. `concepts_brief.md` explains the whole plan.

## Students' notes must survive every update

`docs/FORMAT.md` is the contract for how notes are stored. Before changing anything that reads or writes notes:

- Read `docs/FORMAT.md` and follow its rules. Prefer new optional fields over changing old ones.
- Never change the format number, or what an existing field means, without the owner's explicit approval.
- Never edit the sample notes in `app/tests/fixtures/`. Add new ones for new formats.
- Update `docs/FORMAT.md` in the same commit as any format change.

## Layout

- `app/src/`: TypeScript front end (pages, ink, text boxes, menus, dialogs, note format).
- `app/src-tauri/src/`: Rust (note files in `notes.rs`, screen eyedropper in `eyedropper.rs`).
- `app/tests/fixtures/`: sample notes for every released format.

## Building and testing (Windows)

```sh
cd app
npm test                     # front-end tests, including the sample notes
cd src-tauri && cargo test   # Rust tests
cd .. && npm run tauri build # installer in src-tauri/target/release/bundle/nsis
```

Build releases with `RUSTFLAGS="--remap-path-prefix=<home folder>=home"` so the program does not contain local paths. Tests of the built app must set `NOTETAKE_DATA_DIR` to a test folder, never use the real notes. Only one copy of NoteTake can run at a time, except when `NOTETAKE_DATA_DIR` is set. `NOTETAKE_TEST=1` stores right-click menus on `window.lastMenu` instead of showing them. With it, `NOTETAKE_EXPORT_DIR` makes "Export…" write into that folder instead of opening the "Save as" dialog.

## Releases

The repo `justAnotherAl2as/NoteTake` is public, so never commit secrets, local paths or personal data. Commits use the owner's GitHub noreply email. Keep the version in `app/package.json`, `app/src-tauri/Cargo.toml` and `app/src-tauri/tauri.conf.json` in step.

Installed copies update themselves from `https://github.com/justAnotherAl2as/NoteTake/releases/latest/download/latest.json`. That link only follows full releases, so a broken `latest.json` or a pre-release breaks updates for everyone. Each version:

1. Build signed: set `TAURI_SIGNING_PRIVATE_KEY` to the contents of the owner's key file `~/.tauri/notetake-updater.key` (never in the repo) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` to an empty string. The build then also writes `NoteTake_<version>_x64-setup.exe.sig`.
2. `node scripts/latest-json.mjs <version> <setup.exe> latest.json`
3. Commit, tag `vX.Y.Z`, push, and create a full GitHub release (`--latest`, not a pre-release) with the installer, its `.sig` and `latest.json`.
4. Check that `latest.json` downloads from the link above without logging in.

If the key is lost, installed copies can't update any more. Never replace the public key in `tauri.conf.json` without the owner's approval.

To test updates, build with `npm run tauri build -- --no-bundle --config '{"plugins":{"updater":{"dangerousInsecureTransportProtocol":true}}}'`, serve a `latest.json` from 127.0.0.1, and set `NOTETAKE_UPDATE_URL` to it. Never release that build.

After changing Rust dependencies, regenerate the licence list: `cargo about generate about.hbs -o ../../THIRD-PARTY-NOTICES.txt` in `app/src-tauri` (needs `cargo install cargo-about --features cli`).

## Windows app and web editor

The same code in `app/src/` is both the Windows app and the web editor (https://justanotheral2as.github.io/WebNoteTake/). Everything that differs lives in `app/src/platform.ts` (Windows) and `app/src/platform.web.ts` (browser); the web build swaps one for the other (`vite.config.ts`). Nothing else may import `@tauri-apps`. `platform.check.ts` makes `tsc` fail if the two files stop matching. Other differences use `IS_WEB`, or the `web-only` / `app-only` classes in the HTML.

The web editor must work on phones and tablets: below 900 px the note list slides over the page, and without a pen one finger draws while two fingers scroll (`page.ts`). The web editor saves no notes: they live in memory until the tab closes. Settings are kept in the browser. People keep notes by downloading `.notetake` files (see `docs/FORMAT.md`).

To publish the web editor, with every release:

```sh
cd app && npm run build:web
node ../scripts/publish-web.mjs ../../WebNoteTake   # the WebNoteTake repo folder
cd ../../WebNoteTake && git add -A && git commit -m "NoteTake X.Y.Z" && git push
```

To run it locally: `npm run dev:web` in `app/`, then open http://localhost:1430.

## Languages and themes

- Every piece of text the app shows lives in `app/src/i18n.ts`, in English and German. Never write text straight into the HTML or code: add an entry to both languages (`npm test` fails if one is missing). Fixed HTML text uses `data-t`, `data-t-label`, `data-t-title` or `data-t-placeholder`.
- German uses "du", as apps for students usually do.
- Interface colors come from the CSS variables at the top of `app/src/styles.css`, with values for light and dark. Pages stay white paper in both themes.
- Work that waits for accounts or the server, such as settings that follow the account, is written down in `docs/LATER.md`.

## Writing

Use plain, direct English in docs, messages and the app's English text.
