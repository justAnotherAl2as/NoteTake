# NoteTake backend design

* **Status:** approved by the owner, revised after an independent review on 2026-12-22. Steps 1 and 2 of the build order are built, in the repo [BackEndNoteTake](https://github.com/justAnotherAl2as/BackEndNoteTake).
* **Purpose:** learning. There is no plan to run this at a real school. The goal is a working demo.

Where this file differs from `concepts_brief.md`, this file is newer and wins. **[owner]** marks rules the owner decided. Everything else was proposed and approved, and can change if there is a good reason.

## Overview

Students lose notes when a laptop breaks, and can't continue on another device. The backend solves both, on hardware the school controls: one Go program on a Linux machine (a VM or a container) that keeps a copy of each student's notes and syncs them between devices.

Using a server stays optional. Without one, NoteTake works as it does today.

**The demo succeeds if:**

1. A note edited offline on two devices never loses either edit: the student picks a version, and the other one stays in the history.
2. A student gets all synced notes back on a fresh install by logging in.

**Not planned:** live editing together, sharing notes between students, end-to-end encryption, Microsoft or Google logins.

**Words used here.** A *note* is a folder of files: `note.json` and one file per page (`docs/FORMAT.md`). A *version* is the list of a note's files, each with the hash of its content. The *web editor* is the version of NoteTake that runs in a browser without an account. A *NAS* is network storage. *NetBird* is a private network (VPN) that encrypts its traffic.

## Accounts

### Where accounts come from [owner]

| Source | For whom | How students join |
| :--- | :--- | :--- |
| **Own student list** | Schools without a user directory | The school enters its students. Each gets a one-time code and picks a password with it |
| **School directory** (step 6) | Schools that already have student accounts | The student logs in with the school username and password. No code |

**Own student list.** The school writes the list in the control page or imports a CSV file: name, username and, if wanted, class and storage limit. Every code belongs to one student on the list. The school never knows the password.

* Importing again updates students and never removes anyone. Students in the file whose accounts are closing are named, so the admin can decide. They are not put back automatically, because an old file could list someone who was removed on purpose.

**School directory.** It uses LDAP, the standard way for programs to check logins. Local users that exist only inside a NAS can't be used. Requirements, to be built in step 6 and not before:

* The typed password goes to the directory over an encrypted connection and is never stored.
* Empty passwords are refused before asking. Many directories answer "success" to them.
* Usernames are escaped before they become part of a search.
* The daily check for removed students uses its own read-only directory account. An error or an empty answer never closes accounts, and nobody is closed after a single check.
* Accounts are tied to the directory's permanent user ID, because usernames get reused.

### Passwords and logins

* Passwords have at least 10 characters and are hashed with Argon2id. At most 4 are checked at once, because each check uses a lot of memory on purpose.
* A device logs in once and gets a random token. The app stores the token in the Windows Credential Manager, never the password. The server stores only its hash.
* A device is signed out after 90 days without use. Students see their devices and can sign each one out. A new password signs out all others.
* Codes are 12 random characters, work once and expire after 7 days. A new code also resets a forgotten password.
* **Guessing:** after 5 wrong passwords for one account from one network address, or 30 for one account from anywhere, each further try has to wait, from 5 seconds up to 5 minutes. The count starts again after 30 minutes without a try, or after a correct login. A whole school can share one address, so the limit per address is high (1,000) and only stops floods. The admin login does not share it.

### Control page and commands [owner]

A web page in English and German, on its own port so a school can keep it inside its network. It shows students, used space and whether the storage works. It adds and imports students, creates codes, changes limits, signs out devices, and closes and reopens accounts. It never shows note titles or content.

There is one admin login. On first start, the server prints a setup code in its terminal, and entering it sets the password. The admin is signed out after 30 minutes without use. Commands on the server do the same things, for example `notetake-server admin reset-password`.

### Closing an account

* Taking a student off the list closes the account. It works normally for 60 more days, so the student can fetch the notes, and can be reopened. Then it is deleted. An account that was never used is deleted at once.
* After an account is deleted, nobody can open its notes on the server any more. The files are erased from the disk 15 days later.
* **Notes on the student's own devices stay.** See the next section.

## Notes on the student's device

Notes of an account live in their own folder, in the same format:

```text
<data folder>/
  notes/                      notes without an account, as today
  accounts/<account id>/
    notes/                    this account's notes
    trash/
    sync.json                 what was last synced
```

* **Notes stay visible until the student removes them.** Every account folder on the PC stays listed and usable, marked "signed out" if needed. A login error, an expired token or a deleted account never hides or removes notes. They can be moved to "notes without an account".
* Signing out asks whether to remove the notes from this PC. If some are not synced, the app says which, and offers to export them first.
* Signing out alone does not hide notes from others who use the same Windows login. The app says so.
* Joining a school uploads nothing by itself. The student picks which existing notes move into the account.

## Syncing

### No merging [owner]

A version of a note is always whole, and the student chooses between versions. The app never mixes strokes from two copies.

### What happens when a note is synced

`sync.json` stores, for each note, the list of files at the last sync. The app compares it with the files on disk and with the server:

| Changed on this device | Changed on the server | What happens |
| :--- | :--- | :--- |
| No | No | Nothing |
| Yes | No | Uploaded without asking [owner] |
| No | Yes | Downloaded without asking |
| Yes | Yes | The student is asked [owner] |

"Changed" is always worked out from the files. There is no "changed" mark, because a crash could leave it wrong, and the edit would be overwritten.

**The question** shows both copies side by side and marks the pages that differ, with the time and device of each. The choices are this device's version, the server's version, or both, where the other copy becomes a separate note.

* As soon as the app finds a conflict, it uploads its copy as a *conflict copy*. That copy is in the history but not current. So the work is backed up even if the student never answers.
* The note stays usable. It isn't synced until the student decides.
* If the account is full and the copy can't be uploaded, it stays on the device until there is room.

**Automatic mode [owner].** "Always use the newest version" answers for the student. It is off by default. Devices send how long ago the last edit was, not a time, because their clocks can be wrong. The other copy stays in the history for at least 30 days.

### Rules for the app

These prevent the ways of losing work that the review found.

1. **One lock** covers saving, deleting, reading a note for upload and replacing it.
2. **Uploads work on a snapshot.** The file list is taken once. After success, exactly that list is stored as synced. What the student writes meanwhile counts as changed.
3. **Replacing a note** with a downloaded version happens in this order: download everything next to the note and check the hashes; let the editor save; take the lock; compare again, and stop if something changed; keep the old copy; swap; reload the note if it is open. The app waits while a stroke is being drawn. Without the reload, the editor would save its old page list and delete the new pages.
4. **Only pressing Delete deletes.** A note that is in `sync.json` but not on disk is downloaded again.
5. **Lost answers:** before sending, the app writes down the version it is about to save. If no answer arrives, it looks whether the server has that version, and continues from there.
6. **A server that went back:** if the server's version number is not higher than the one the app remembers but the ID differs, or the server doesn't know a synced note, the server was restored from a backup. The app then never overwrites or deletes anything by itself. It uploads notes the server doesn't know and asks about those that differ.
7. **A missing or damaged `sync.json`** means "never synced", so differing notes lead to a question, not to a deletion.
8. A note in a format this app is too old for is not downloaded over a readable one.

Rule 6 can't notice every case: if other devices already saved more versions after the server went back, the numbers look normal. The kept old copy from rule 3 is the safety net.

### Deleted notes

* A deletion is a version without files. Everything before it stays in the history for 30 days, which is the trash. Saving a new version on top brings the note back.
* The server remembers the deletion as long as the account exists, so a device that was offline for months does not bring the note back.
* On other devices, a deleted note moves to the local trash.
* If a note was deleted on one device and edited on another, the edited note stays.

### Version history [owner: only with a server]

* All versions stay for 30 days, then one per week for a year.
* While one device keeps writing, versions less than 10 minutes apart are combined. A version from another device, or one that was replaced on purpose, is never treated this way. Of an open conflict, only the latest conflict copy of each device is kept.
* The app shows the list, opens an old version read-only and can restore it. Restoring saves its files as a new version, so it can be undone.

### Storage limit [owner]

Old versions, trash and conflict copies count towards the limit, because they really use space. To keep it fair:

* A page that didn't change is stored once, however many versions contain it.
* The app shows how much space is used by old versions and trash, and can delete them for good. The space is free for the student at once.
* Deleting always works, also when the account is full.

### When the app syncs

At start, 10 seconds after the last edit, at least every 2 minutes during long writing, and when the app closes. While open, it asks every minute whether something changed. After a failure it waits longer each time, up to 10 minutes. Being offline shows a small status. After 3 days without a backup, the message becomes clear.

Measured with the app's own storage code and made-up handwriting, a page full of handwriting is 490 KB on disk and 133 KB to upload, and only changed pages are uploaded. The default limit is 1 GB per student.

## Server API

The server stores note files without looking inside. It checks sizes, names and hashes. The files are not encrypted: whoever runs the server can read them, and the app says so before joining. A new note format should not need a server update.

| Request | Purpose |
| :--- | :--- |
| `GET /api/info` | Server name, version, supported API versions, account source |
| `POST /api/join`, `/api/login`, `/api/logout` | Use a code, log in, give up the token |
| `GET /api/account` | Name, limit, used space, part used by old versions, closing date |
| `POST /api/password` | Change the password |
| `GET /api/devices`, `DELETE /api/devices/{id}` | List devices, sign one out |
| `GET /api/notes` | The current version of every note, deleted ones included. With `If-None-Match`, the answer is empty if nothing changed |
| `POST /api/files/missing` | Which of these files does the server not have? |
| `PUT /api/files/{hash}`, `GET /api/files/{hash}` | Upload or download one file. The hash is of the uncompressed content |
| `PUT /api/notes/{id}` | Save a version: `base`, `files`, `editedAgo`, and optionally `historyOnly` (conflict copy) or `keepOld` (the old version was replaced on purpose) |
| `DELETE /api/notes/{id}?base=…` | Delete a note |
| `GET /api/notes/{id}/versions` | Version history |
| `GET /api/notes/{id}/versions/{version}` | The files of one version |
| `DELETE /api/notes/{id}/versions` | Delete the history for good. For a deleted note, that empties it from the trash |
| `GET /api/settings`, `PUT /api/settings` | Language and theme (`docs/LATER.md`). Step 3 |
| `GET /source` | The source code, as the AGPL requires |

* **A version's ID is a hash of its file list:** for each file `name`, line break, `hash`, line break; sorted; then SHA-256. Equal copies have equal IDs. The version number is only for order and display, because numbers repeat after a restored backup.
* **Uploads that stop halfway change nothing.** Files go first, then one request makes them a version. That request checks that every file is really there and names missing ones.
* **If another device was faster,** the answer is `changed` with the current version. Sending what is already current again succeeds.
* **Trouble with the storage** is answered with `storage` (try again later) or `file_lost`, never with "not found", so no app takes it for a deletion.
* Limits: 20 MB per file, 2,001 files per note. Files are never shared between accounts, because that would reveal what others have.

**Versions of app and server.** Apps update themselves, servers don't. The app asks `/api/info` first and uses the highest API version both know. If there is none, it says so, and notes stay usable on the device.

**Connection.** The app talks to the server from its Rust part, not from the web view that shows the interface. HTTPS is required, except on the same PC and, with the setting `netbird`, over NetBird for the demo.

## Storage on the server

```text
server's own disk                 NAS, or the same disk
  notetake.db   (SQLite)            <account id>/<hash>.gz
  config.json                       .notetake-storage   (marker)
```

* The NAS gives NoteTake one shared folder [owner]. It never writes into students' home folders.
* The marker holds the server's storage ID. If it is missing or belongs to another server, nothing is stored or cleaned up. The server never creates it again by itself.
* Files never change, because the name is the hash of the content. A file is on disk before the database mentions it.
* Uploads stop when less than 1 GB is free.
* Files in no version any more are deleted after 15 days, and unfinished uploads after one day. Until then they still take space on the disk, at most as much as the limit again.

### Backups (step 5)

* Every night, the database is copied to the NAS. Copies older than 14 days are removed.
* Old files are cleaned up only right after a successful copy, so every copy still finds its files.
* `restore` signs out all devices and the admin and deletes all codes, so a stolen laptop that was signed out does not get in again. It also brings back accounts deleted since the copy.
* Up to a day of changes can be missing on the server after a restore. Devices upload them again (rule 6). What existed only on the server is lost.
* Rolling back a VM snapshot is also a restore. Devices handle it by rule 6, but logins come back.
* This does not protect against the NAS itself failing.

## Risks

| Risk | What helps |
| :--- | :--- |
| The server or its disk fails | Devices keep working. Nightly database copies |
| The NAS fails | Notes are still on the devices. The NAS needs its own backup |
| A whole class logs in at once | 4 password checks at a time. To be tested with 200 made-up students |
| Bugs in syncing | Random tests with several devices. The history keeps old versions |
| The school reads notes | Not prevented. The app says so |
| Privacy law | Not checked. Made-up data only |

## Alternatives considered

* **Merging both copies automatically:** easy to get wrong for drawings, and students can't see what was mixed. Dropped by the owner.
* **Always using the newest version:** silently hides work, so it is only a setting, and the other copy stays in the history.
* **Open sign-up codes:** a leaked code could be used under any name. Now every code belongs to one student.
* **Reading a NAS's own user list, or writing into home folders:** differs between brands, and needs every student's permissions.
* **Skipped to keep the demo simple:** encrypted folders for shared PCs, combining pages from both copies, version records on the NAS, repair scans, alerts by email, a daily release check, students deleting their own account.

Older choices, such as why not Git, are in `concepts_brief.md`.

## Build order

1. **Server basics:** student list, codes, logins, control page, commands. *Built.*
2. **Notes on the server:** files, versions, history, limits, deletions. *Built.*
3. **App:** join, log in, account folders, syncing, account settings. A note changed on both sides stays untouched and shows "not synced", and the conflict copy is uploaded.
4. **Conflicts and history:** compare screen, automatic mode, old versions, freeing space. **Then the demo with two devices.**
5. **Running it:** NAS, backup and restore, install steps, the test with 200 made-up students.
6. **School directory (LDAP).**
7. **Later:** accounts in the web editor.

The server is written in Go with a SQLite library in Go, so it is one file with nothing else to install. **Test setup [owner]:** a small Debian VM on the owner's Proxmox server with one TrueNAS folder, later also a container. TrueNAS is not a directory, so step 6 needs a separate LDAP server for testing.
