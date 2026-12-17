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

Build releases with `RUSTFLAGS="--remap-path-prefix=<home folder>=home"` so the program does not contain local paths. Tests of the built app must set `NOTETAKE_DATA_DIR` to a test folder, never use the real notes. `NOTETAKE_TEST=1` stores right-click menus on `window.lastMenu` instead of showing them.

## Releases

Each version gets a commit, a tag `vX.Y.Z` and a GitHub pre-release with the installer, on the private repo `justAnotherAl2as/NoteTake`. Commits use the owner's GitHub noreply email. Keep the version in `app/package.json`, `app/src-tauri/Cargo.toml` and `app/src-tauri/tauri.conf.json` in step.

## Writing

Use plain, direct English in docs, messages and the app's text.
