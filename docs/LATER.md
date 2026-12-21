# Saved for later

Work that is decided but waits for something else to exist first. When you start one of these, move it into the real docs and delete it here.

## Settings that follow the account

**Waits for:** school accounts (the Go server in `concepts_brief.md`) and the web version.

**Today (0.4.0):** language and theme are stored on the device only, in `settings.json` (see `docs/FORMAT.md`, "App settings"). The app reads it at start and writes it whenever a setting changes.

**Planned behaviour, as the owner asked for it:**

- With no account, nothing changes: the setting applies to this copy of the app only.
- With a linked account, changing the language or theme changes it **for the account**. Every device and the web version signed in to that account then use it.

**Proposed design (change freely when building it):**

1. The server stores one small settings object per account, with the same fields as `settings.json`:
   `GET /api/settings` returns it, `PUT /api/settings` replaces it. Both need the account's login.
   Unknown fields are kept, as in `settings.json`, so an older app never deletes a newer app's settings.
2. Each setting carries the time it was last changed: `{ "language": "de", "theme": "dark", "changed": { "language": 1767225600000, "theme": 1767225600000 } }`. When the device and the server disagree, the newer change wins, field by field. No conflict dialog: these are preferences, not notes.
3. The app keeps writing `settings.json` as well, so it starts in the right language and theme while offline.
4. When an account is linked for the first time and the server has no settings yet, the device's settings are uploaded. If the server already has some (the student set them up on another device), the server's win.
5. Signing out keeps the last settings on the device.
6. The web version without an account keeps its settings in the browser (local storage) only.

**Questions to decide then:**

- Should a school be able to set a default language for new accounts? (Likely yes for German schools.)
- Do any settings stay per device even with an account? Theme might: someone may want dark on a laptop and light on a tablet. Current plan: both follow the account, as asked.

## Other ideas put off

- **Web version with an account:** the anonymous web editor exists since 0.5.0. Linking it to a school server with a code waits for the server. Then the server could also keep the notes, which the web editor can't do today.
- **Move `latest.json`:** if it moves away from GitHub releases, the old address must keep working, because installed copies only know that one.
