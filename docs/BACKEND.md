# NoteTake backend design

* **Status:** approved by the owner. Step 1 of the build order is built, in its own repo, `BackEndNoteTake`.
* **Date:** 2026-12-22

This is the design for the school server and for syncing. Where it differs from `concepts_brief.md`, this file is newer and wins. The differences are listed under "Changes from the original plan".

Each decision is marked: **[owner]** was decided by the owner, **[proposed]** is a suggestion that still needs a yes.

## Overview

The backend is one Go program that a school runs on Linux, in a virtual machine (VM) or container (CT). It works like a small NAS for notes: every student has their own space with a size limit, and the app syncs notes into it.

Using a server stays optional. Without one, NoteTake works as it does today.

**The demo succeeds if:**

1. A note edited offline on two devices ends up on both, and nothing is lost.
2. A student gets all synced notes back on a fresh install by logging in.

## Accounts

### Where accounts come from [owner]

During setup, the school picks one of two sources:

| Source | For whom | How students join |
| :--- | :--- | :--- |
| **Own student list** | Schools without a user directory | The school enters its students. Each gets a one-time code and picks a password with it |
| **School directory** | Schools that already have student accounts | The student logs in with the school username and password. No code |

**How the own student list works.** The school writes the list by hand in the control page **[owner]**: name, username and, if wanted, class and storage limit.

* A whole list can also be imported from a CSV file, which Excel can save **[proposed]**.
* Every student on the list gets a one-time code. The student enters the server address and the code, and picks a password. The school never knows the password.
* So a code always belongs to one student on the list. There are no open codes that anyone could use to make an account.
* Taking a student off the list closes the account (see "Closing an account").

**How the directory connection works [proposed].** It uses LDAP, the standard way for programs to check logins. Windows Active Directory, Samba domains and the directory servers offered for NAS systems speak it. Local users that exist only inside one NAS, with no directory server switched on, can't be used this way.

* The server passes the typed password to the directory to check it, and never stores it. The connection must be encrypted.
* NoteTake never reads or copies the NAS's own user database. Those files hold password hashes and differ between brands.
* Accounts are tied to the directory's permanent user ID, not to the username, because usernames change and get reused.
* A group setting limits who may log in, such as "students".
* Once a day, the server checks which users are still active. A removed or disabled user can't sync any more, and the account starts closing (see "Closing an account").

**Build order [proposed]:** the own student list first, because they need no other system and can be tested anywhere. The login check sits behind one small interface, so the directory can be added without touching syncing.

### Passwords and logins [proposed]

* **Own student list:** passwords are hashed with Argon2id. At least 10 characters, no other rules.
* **Staying signed in:** the app logs in once and gets a random token for that device. The password is never saved on the device. Windows keeps the token in its Credential Manager. The server stores only a hash of it.
* **How long:** a device is signed out after 90 days without use.
* **Lost device:** the app lists the account's devices, and each can be signed out. A new password signs out all of them.
* **Guessing:** after 5 wrong passwords for an account from one address, each further attempt has to wait longer, up to 5 minutes. There are higher limits per account (30) and per address (100, because a whole school can share one). For codes, 30 wrong ones per address. At most 4 password checks run at once, because each one uses a lot of memory on purpose.
* **Codes** are 12 random characters, work once and expire after 7 days. Reset codes work the same way.

### Who runs the server

**A web control page [owner]** in English and German. It shows accounts, used space and the state of the NAS and backups. It can add and import students, create codes, change limits, reset passwords, sign out devices and close accounts. It never shows note titles or content.

How it is protected **[proposed]**:

* There is one admin login, not a list of admin accounts with different rights.
* On first start, the server prints a one-time setup code in its terminal. Opening the page and entering that code sets the admin password. Nobody can claim a new server without access to its terminal.
* The page runs on its own port. The school can then keep it inside its network, while students reach the notes part from home.
* The login follows the same rules as student logins: Argon2id, waiting times after wrong attempts, and sign-out after 30 minutes without use.

**Commands on the server** do the same things, for scripts and for a forgotten admin password:

```sh
notetake-server admin reset-password
notetake-server student import class-7b.csv
notetake-server student limit anna 2GB
```

With a school directory, codes and password resets are not needed.

## Notes on the student's device

### Shared PCs [proposed]

If every student has their own Windows login, as is usual with a school directory, notes are already separate, because Windows gives each user their own data folder.

Some PCs share one Windows login. So notes of a school account live in their own folder:

```text
<data folder>/
  notes/                      notes without an account, as today
  accounts/<account id>/
    notes/                    this account's notes, in the same format
    trash/
    sync.json                 what was last synced (see below)
```

* The app only shows the notes of the account that is signed in, plus a separate list of notes without an account.
* Signing out asks whether to keep a copy on this PC. On a shared PC, "remove from this PC" is the right choice. It is only offered once everything is synced.
* Signing out does not hide files from others who use the same Windows login. Only removing them does. The app says so.
* Joining a school uploads nothing by itself. The student picks which existing notes move into the account.

The note format does not change. `docs/FORMAT.md` needs the new folder added when this is built.

## Syncing

### No merging [owner]

The original plan merged two edited copies stroke by stroke. That is dropped. A version of a note is always whole, and the student chooses between versions.

### What happens when a note is synced

`sync.json` remembers, for each note, the server version it was last in step with, and whether it changed since. That gives four cases:

| Changed on this device | Changed on the server | What happens |
| :--- | :--- | :--- |
| No | No | Nothing |
| Yes | No | The device's copy is uploaded, without asking **[owner]** |
| No | Yes | The server's copy is downloaded, without asking |
| Yes | Yes | The student is asked **[owner]** |

The app only asks when both changed. Asking after every offline edit would show a question whose answer is almost always "yes, sync it", and people soon click such questions away without reading.

**The question** shows both copies side by side, page by page, with the pages that differ marked. It gives the time of the last edit and the device for each. The choices are:

* **Keep this device's version**
* **Keep the server's version**
* **Keep both [proposed].** The other one becomes a separate note named "Biology (from Laptop)".

The note stays usable until the student decides. It just isn't synced until then.

**Automatic mode [owner].** The setting "Always use the newest version" answers for the student. It is off by default.

* "Newest" compares the last edits. Device clocks can be wrong, so the app tells the server how long ago the edit was, and the server uses its own clock.
* The version that was not chosen always goes into the version history first, both here and when the student picks by hand. So a wrong choice never destroys work.

### Deleted notes

Notes already have UUIDs **[owner]**, so a deletion can be recorded by ID.

* Deleting a note moves it to the account's trash on the server for 30 days. After that its content is removed.
* The server keeps a small record, "note X was deleted at this time", for as long as the account exists. A device that was offline for months then learns that the note is gone and does not upload it again.
* If a note was deleted on one device and edited on another, the edited note stays. Losing an edit is worse than having to delete twice.

### Version history

* The server keeps every version for 30 days, then one per week.
* While someone is writing, only one version per 10 minutes is kept, because the app saves every half second. Versions that lost a conflict are always kept for the full 30 days.
* The app shows the list, opens an old version read-only, and can restore it. Restoring creates a new version, so it can be undone.
* **History only exists with a server [owner].** The original plan also wanted it for notes that stay on the device.

### When the app syncs

* At start, 10 seconds after the last edit, at least every 2 minutes during long writing, and when the app closes.
* While open, it asks the server every 60 seconds whether something changed.
* After a failure it waits longer each time, up to 10 minutes. Being offline is normal and shows a small status, not an error.

### How heavy is it?

Light. Only pages that changed are uploaded. Measured with the app's own storage code and made-up handwriting:

| Page | Strokes | On disk | Uploaded (compressed) |
| :--- | ---: | ---: | ---: |
| Light notes | 400 | 107 KB | 29 KB |
| Full of handwriting | 1,820 | 490 KB | 133 KB |
| Extreme | 2,465 | 1,068 KB | 282 KB |

* 500 completely full pages come to about 65 MB, not counting history. The proposed default limit is 1 GB per student.
* The regular "anything new?" question is under 1 KB each way.
* Password checks will be the heaviest work, when a whole class logs in at once. That is why only 4 run at a time.

These are calculations. A test with 200 simulated students is part of step 5 below.

## Server API [proposed]

The server treats notes as sealed packages. It checks sizes and IDs, but never reads or rewrites what is inside. A new note format therefore never needs a server update.

| Request | Purpose |
| :--- | :--- |
| `GET /api/info` | Server name, version, supported API versions, account source |
| `POST /api/join` | Use a code to set the password of a listed student |
| `POST /api/login`, `POST /api/logout` | Get or give up a device token |
| `GET /api/account` | Name, storage limit and closing date |
| `POST /api/password` | Change the password |
| `GET /api/devices`, `DELETE /api/devices/{id}` | List devices, sign one out |
| `GET /api/changes?since=N` | Notes changed or deleted since change number N |
| `POST /api/files/missing` | Which of these files does the server not have yet? |
| `PUT /api/files/{hash}`, `GET /api/files/{hash}` | Upload or download one file |
| `PUT /api/notes/{id}` | Save a new version: "these files, based on version 7" |
| `DELETE /api/notes/{id}` | Delete, also "based on version 7" |
| `GET /api/notes/{id}/versions` | Version history |
| `GET /api/settings`, `PUT /api/settings` | Language and theme (see `docs/LATER.md`) |
| `GET /source` | Link to the source code, as the AGPL requires |

**An upload that stops halfway changes nothing.** The app first uploads the changed files, each named after its SHA-256 hash, and then sends one short request that makes them the new version. Until that last request arrives, every device keeps seeing the old version. Files that never became part of a version are removed after a day.

**If someone else was faster,** the server answers "version 8 already exists", and the app treats it as "both changed". If an answer gets lost and the app sends the same version again, the server notices it is identical and says yes.

**Limits:** 20 MB per file, 2,000 pages per note, and the account's storage limit. The app says clearly when notes are not backed up because the space is full.

Files are only shared inside one account. Otherwise, the "missing" question would reveal whether another student has the same page.

### Old servers and new apps [proposed]

Apps update themselves, but school servers wait until somebody does it.

* The API has a version number. The app first asks `/api/info`, which is a tiny request, and uses the highest version both know.
* A new app must work with servers up to one year old. After that it may say "ask your school to update the server". Notes stay usable on the device.
* The server checks for a new release once a day and mentions it in its log and in every command's output. It never updates itself.

### The connection

* The app talks to the server from its Rust part, not from the page. The page is only allowed to reach the app itself, and that protection should stay.
* **HTTPS is required.** Plain HTTP is accepted only for the same PC and for NetBird addresses, for the demo.
* The web editor can use accounts only with a server that has HTTPS, because browsers block plain HTTP from an HTTPS page. It also needs the server's permission to be called from our address.

## Storage on the server

```text
server's own disk                 NAS, or the same disk
  notetake.db   (SQLite)            files/<account id>/<hash>
  config.json                       db-backups/
                                    .notetake-storage   (marker)
```

* **"Hook into an existing NAS" [owner]** means NoteTake gets one shared folder on it and only ever writes there. It does not write into the students' existing home folders **[proposed]**: that would need every student's NAS permissions, and students could change or delete files behind the server's back.
* **The marker file** proves the NAS is really connected. If it is missing, the server refuses uploads instead of filling its own disk.
* **Files never change** once written, because the name is the hash of the content. That makes backups simple.

### Backup and restore

* Every night, the database is copied to `db-backups/`. The last 14 copies are kept.
* Files that are no longer needed are deleted only after 15 days, so every kept database copy still finds all its files.
* This does not protect against the NAS itself dying. The school has to back up the NAS, and the install guide says so.
* After a restore, devices can be newer than the server. The restore command therefore gives the server a new ID. Apps notice it and compare every note again by content instead of trusting version numbers.

### Closing an account and privacy

* When an account closes, the student can still download everything for 60 days, then it is deleted. Notes on the student's own devices stay.
* With a school directory, the login may stop working before that. The server then needs `student export anna`, which gives the school a ZIP file to hand over.
* Students can delete their own account. Its content is gone from the server at once, and from backups after 14 days.
* The log holds times, account IDs and errors, never titles or note content, and is deleted after 30 days.
* The school can technically read synced notes. The app says so before joining.
* Use made-up data only, until someone has checked the privacy rules for a real school.

## Changes from the original plan

| Topic | Before | Now |
| :--- | :--- | :--- |
| Two edited copies | Merged automatically | The student chooses, or "newest" does |
| Snapshot before merging | On the device | Not needed. The server's history has both versions |
| Accounts | Anyone with a code creates one | A student list written by the school, or the school's directory |
| Admin | Web page | Web page with one admin login, plus commands on the server |
| History without a server | Planned | Dropped for now |

## Build order

1. **Server basics:** setup, student list, codes, logins, the web control page and the commands.
2. **Notes on the server:** files, versions, limits, deletions.
3. **App:** join, log in, account folders and syncing, without conflicts.
4. **Conflicts and history:** the compare screen, automatic mode, restoring old versions.
5. **Running it:** NAS folder, backup and restore, install steps for a VM and a CT, the 200-student test, then the demo run.
6. **School directory (LDAP).**
7. **Later:** accounts in the web editor.

**Tools:** Go, with a SQLite library written in Go, so the server is one file with nothing else to install. It can be developed and mostly tested on Windows. Steps 5 and 6 need a real Linux machine.

**Test setup [owner]:** the owner's Proxmox server, with a TrueNAS system as the NAS. The plan is a small Debian VM on Proxmox that mounts one TrueNAS shared folder. A CT is tested after that. TrueNAS can use a directory but is not one itself, so step 6 needs a separate LDAP server for testing, for example in a second CT.
