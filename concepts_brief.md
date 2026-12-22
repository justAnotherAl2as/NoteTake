# NoteTake

* **Author:** Al2as (Al'two'as)
* **Date:** 2026-12-17
* **Status:** Concept for a demo. Written from a brainstorming chat. The independent multi-reviewer step was skipped, so nobody else has checked this design yet.

> **Newer design:** `docs/BACKEND.md` replaces the parts of this file about accounts, syncing, merging, storage and the admin console.

## Overview

NoteTake is an open-source note-taking app for students, made of two parts:

1. **The app (Windows first).** Students type and draw notes. It works fully on its own, with no account and no internet. Notes are saved on the student's device.
2. **The backend (Linux server).** A school or university can run this on its own hardware, in a virtual machine (VM) or container (CT). Students who join get their own storage space on it, with a size limit the admin can change.

Joining a school is optional. Without it, the student has a local account and no server backup. With it, notes are backed up and synced between the student's devices.

This is a passion project. It does not try to beat OneNote or Google on features. What it offers is open code, and storage that the school controls.

**The demo succeeds if** a note edited offline on two devices syncs without losing anything, and a student can get their notes back on a fresh install by logging in.

## How It Works

```text
 Windows app                         School's Linux server (VM or CT)
+------------------------+          +-------------------------------+
| Typing and drawing     |          | Backend program               |
| Local notes + history  | <------> |  - accounts and codes         |
| Merging                | NetBird  |  - size limits                |
+------------------------+          |  - note versions              |
                                    |  - admin console (web page)   |
                                    +-------+---------------+-------+
                                            |               |
                                      server's disk        NAS
                                      (database)       (note files)
```

### Joining a school

1. The admin creates a one-time code in the admin console. The code expires if unused.
2. The student enters the server address and the code in the app, then picks a username and password.
3. The code is now used up. The account exists and has its own storage space.
4. On any other device, the student enters the server address and logs in. No new code is needed.
5. If the student forgets the password, the admin issues a reset code.

The code only links a student to a school. It is never used as a login.

### Saving and syncing

Syncing borrows ideas from Git without running Git itself.

1. Every change is saved on the device first.
2. When the server is reachable, the app uploads a new version of the note and says which version it was based on.
3. If that is still the newest version on the server, the upload is accepted.
4. If another device uploaded in the meantime, the server refuses. The app downloads the newer version, merges the two, and uploads the result.

**Merging** compares both edited copies with the last version they had in common:

| What happened | Result |
| :--- | :--- |
| Different paragraphs were edited | Both edits are kept in one note |
| Pen strokes were added on both devices | All strokes are kept (each stroke has its own ID) |
| The same paragraph or stroke was changed on both | Both copies are kept, and the student chooses |
| A note was deleted | It moves to a trash folder for 30 days |

The app saves a snapshot before every merge, so a bad merge can be undone. Students see a "version history" screen and never see Git terms.

### Storage on the server

* Note files are stored on the NAS, or on the server's disk if there is no NAS.
* The database (accounts, codes, version numbers) stays on the server's own disk. SQLite's file locking can be unreliable on network shares, which can corrupt the database.
* The database is backed up to the NAS on a schedule.
* With a CT, the NAS is mounted on the host and the folder is passed into the container. Unprivileged containers usually cannot mount network shares themselves.
* If the NAS disconnects, the server refuses uploads. Otherwise it could write to an empty local folder and fill its own disk. The app keeps the notes locally and tries again later.

### Connecting securely

**Demo: NetBird.** NetBird is an open-source private network (VPN) built on WireGuard. The server and each test device install NetBird and join the same network. The app then connects to the server's NetBird address.

* No domain, certificate or open router ports are needed.
* NetBird encrypts traffic between the devices, so the demo can use plain HTTP inside it.
* The backend must only listen on its NetBird address. Otherwise, passwords could travel unencrypted over the normal network.
* In an unprivileged CT, the host may need to give the container access to `/dev/net/tun`. A VM avoids this.

**Real schools: HTTPS, not NetBird.** Asking every student to install and join a VPN is too much work for them and for the admin. The app takes any server address, so switching later does not change the sync design. The options are:

* **Cloudflare Tunnel.** Simple to set up and reachable from home, but needs a domain. Cloudflare decrypts traffic on its way through, so it could technically see passwords and notes.
* **Own certificate.** A free Let's Encrypt certificate using a DNS check. It needs a domain, but works on an internal network.

## Analysis

### Main risks

* **Merges that make no sense.** Two rewritten versions of one explanation can merge without a conflict and still read badly. The snapshot before each merge is the safety net.
* **Pen feel.** If drawing lags, students will not use the app. Test this early with a real stylus, before building the rest of the app around it.
* **Full storage.** Version history uses up the student's space. When the limit is reached, uploads stop, local saving continues, and the app must say clearly that new changes are not backed up.
* **Installation.** The person running the server may be a teacher with a spare PC. Setup should take few steps.
* **Unencrypted logins.** The demo relies on NetBird for encryption. HTTPS must be in place before anyone uses the backend without NetBird.

### Security and privacy

* **Passwords** are hashed with Argon2id through an existing library. SHA-256 is too fast for this: an attacker with a stolen database could try billions of guesses per second.
* **Login and code attempts** are limited, so codes and passwords cannot be guessed by brute force.
* **The admin can technically read synced notes.** The demo does not encrypt notes against the school. The app must tell students this before they join.
* **Real student data brings legal duties**, such as GDPR in the EU. Use made-up data in the demo. Check the rules before a real school uses it.

## Goals vs. Non-Goals

**In-Scope Goals (demo)**

* Windows app: typing, drawing, local saving, optional school login, syncing, version history and restore.
* Linux backend for a VM or CT: one-time codes, accounts, size limits, note storage, version history, optional NAS.
* Admin console as a web page: create codes, see accounts, change size limits, reset passwords, close accounts.

**Out-of-Scope Non-Goals (demo)**

* macOS, Linux, Android and iOS apps. These are planned for later.
* Several people editing one note live.
* Sharing notes between students.
* Handwriting recognition.
* End-to-end encryption.
* School single sign-on, such as Microsoft or Google login.

## Alternatives Weighed

* **A permanent code per student instead of an account.** Not chosen: a reusable code is a password that is easy to share and hard to replace.
* **SHA-256 for passwords.** Not chosen: too fast, so stolen hashes are easier to crack.
* **Running real Git on the server.** Not chosen: old images and PDFs stay in history and use up space, permanent deletion means rewriting history, and Git does not understand pen strokes.
* **Newest version wins.** Not chosen: it silently loses work.
* **Live merging, as in Google Docs.** Left out of the demo: much harder to build, especially for drawings.
* **TypeScript for everything.** A workable second choice. Go was preferred because it builds to a single file that is easier for a school to install.
* **Wails instead of Tauri.** Rejected by author: Tauri has better overall compatibility, including Android and iOS later. Wails would have avoided Rust by using Go.
* **Normal text with drawing boxes in it.** Rejected by author: the app should work like GoodNotes, with paper pages where you can draw and place text anywhere.
* **Database on the NAS.** Not chosen: risk of corruption.

## Key Decisions & Staging for Next Steps

### Decisions from the chat

* Open source, and useful without a school.
* A code links an account to a school. Accounts live in the school server's database.
* Git-style syncing.
* Linux backend for a VM or CT with NAS support, and a Windows app first.
* The app uses Tauri, so it can reach more platforms later.
* A note is a stack of paper pages, like GoodNotes. Pen, highlighter and text boxes can go anywhere on a page.
* Licence: AGPL-3.0 with an added term that keeps the credit to the original author.
* Accounts close at graduation. Notes on the student's own device stay.

### Proposed defaults (change freely)

| Topic | Default |
| :--- | :--- |
| Backend language | Go |
| App | TypeScript with Tauri, which needs a small amount of Rust |
| Database | SQLite |
| Connection (demo only) | NetBird |
| Connection (real schools) | HTTPS, through Cloudflare Tunnel or an own certificate |
| Where merging happens | In the app, so it is only written once |
| Version history | All versions for 30 days, then one per week. Counts towards the limit, and the admin can change it |
| Before closing an account | Warn the student and give them time to download notes |

### Suggested build order

1. **Drawing test:** a small Windows app with pen input and typing. Stop and rethink the tools if the pen feels slow.
2. **Local notes:** saving, opening, version history and restore.
3. **Backend basics:** codes, accounts, size limits and the admin console.
4. **Syncing:** uploads, merging and the conflict screen.
5. **NAS support and install steps** for a VM and a CT.
6. **Demo run:** edit one note offline on two devices, sync both, then recover it on a fresh install.

### Open questions

* How important is handwriting compared with typing? This affects how much work goes into the pen.
* How long should students have to download their notes before an account closes?
