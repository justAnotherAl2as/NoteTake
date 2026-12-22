//! Each note is a folder: `note.json` (title, paper, page order) and one file per page in `pages/`.
//! Saving rewrites only the pages that changed. Deleted notes move to a trash folder.
//! Notes saved by version 0.2.0 were single files (`<id>.json`). They are listed as "legacy", so the app
//! can convert them and then retire the old file to the trash folder.
//! App settings (language, theme) are one small file, `settings.json`, next to the notes folder.

use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Error, ErrorKind, Result, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub struct Notes {
    notes: PathBuf,
    trash: PathBuf,
    settings: PathBuf,
}

#[derive(Serialize)]
pub struct Summary {
    id: String,
    title: String,
    pinned: bool,
    modified: u64,
    legacy: bool,
}

#[derive(Serialize)]
pub struct NoteList {
    notes: Vec<Summary>,
    unreadable: Vec<String>,
}

#[derive(Serialize)]
pub struct NoteFiles {
    meta: String,
    pages: Vec<String>,
}

#[derive(Deserialize)]
pub struct PageFile {
    id: String,
    content: String,
}

#[derive(Deserialize)]
struct Meta {
    #[serde(default)]
    format: u32,
    id: String,
    title: String,
    #[serde(default)]
    pinned: bool,
    #[serde(default)]
    pages: Vec<String>,
}

/// The format number alone. Everything else in a newer format may look different.
fn format_of(meta: &str) -> u64 {
    serde_json::from_str::<serde_json::Value>(meta).ok().and_then(|v| v.get("format")?.as_u64()).unwrap_or(0)
}
fn is_newer(meta: &str) -> bool {
    format_of(meta) > u64::from(FORMAT)
}

/// The parts of a 0.2.0 note file that the list needs. Its pages are full objects, not ids.
#[derive(Deserialize)]
struct LegacyHeader {
    id: String,
    title: String,
}

/// The note format this version writes. See docs/FORMAT.md before changing it.
const FORMAT: u32 = 3;
const META: &str = "note.json";
const PAGES: &str = "pages";
const SETTINGS: &str = "settings.json";

impl Notes {
    pub fn open(folder: PathBuf) -> Result<Self> {
        let store = Notes { notes: folder.join("notes"), trash: folder.join("trash"), settings: folder.join(SETTINGS) };
        fs::create_dir_all(&store.notes)?;
        fs::create_dir_all(&store.trash)?;
        Ok(store)
    }

    /// Newest first. Notes that cannot be read are reported instead of hidden.
    pub fn list(&self) -> Result<NoteList> {
        let mut list = NoteList { notes: vec![], unreadable: vec![] };
        for entry in fs::read_dir(&self.notes)? {
            let path = entry?.path();
            let name = path.file_name().unwrap_or_default().to_string_lossy().to_string();
            let summary = if path.is_dir() {
                if check_id(&name).is_err() {
                    continue;
                }
                if is_empty_note(&path) {
                    continue; // The very first save was interrupted before anything was written.
                }
                self.folder_summary(&path)
            } else if path.extension().is_some_and(|e| e == "json") {
                legacy_summary(&path)
            } else {
                continue; // Temporary files from an interrupted save.
            };
            match summary {
                Ok(s) => list.notes.push(s),
                Err(_) => list.unreadable.push(name),
            }
        }
        list.notes.sort_by_key(|n| std::cmp::Reverse(n.modified));
        Ok(list)
    }

    /// The note file and its pages, in page order.
    pub fn load(&self, id: &str) -> Result<NoteFiles> {
        let folder = self.folder(id)?;
        let meta = fs::read_to_string(folder.join(META))?;
        if is_newer(&meta) {
            return Ok(NoteFiles { meta, pages: vec![] }); // The app sees the number and says why it can't open it.
        }
        let parsed: Meta = serde_json::from_str(&meta)?;
        let pages = parsed
            .pages
            .iter()
            .map(|page| fs::read_to_string(folder.join(PAGES).join(page_file(page)?)))
            .collect::<Result<_>>()?;
        Ok(NoteFiles { meta, pages })
    }

    pub fn load_meta(&self, id: &str) -> Result<String> {
        fs::read_to_string(self.folder(id)?.join(META))
    }

    /// Whether a note folder with a note file exists, even if it can't be read.
    pub fn exists(&self, id: &str) -> Result<bool> {
        self.folder(id)?.join(META).try_exists()
    }

    /// The settings file, or None before settings were first saved.
    pub fn load_settings(&self) -> Result<Option<String>> {
        match fs::read_to_string(&self.settings) {
            Ok(text) => Ok(Some(text)),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    /// Only accepts a JSON object. The app checks the values inside.
    pub fn save_settings(&self, content: &str) -> Result<()> {
        let parsed: serde_json::Value = serde_json::from_str(content)?;
        if !parsed.is_object() {
            return Err(invalid("settings must be an object"));
        }
        write_atomic(&self.settings, content)
    }

    pub fn load_legacy(&self, id: &str) -> Result<String> {
        fs::read_to_string(self.notes.join(page_file(id)?))
    }

    /// Writes the given pages, then the note file, then removes page files the note no longer lists.
    /// Pages go first, so the note file never points at a page that is not on disk.
    pub fn save(&self, id: &str, meta: &str, pages: &[PageFile]) -> Result<()> {
        let parsed: Meta = serde_json::from_str(meta)?;
        if parsed.id != id {
            return Err(invalid("the note file belongs to another note"));
        }
        // Never write a format this version does not know (docs/FORMAT.md, rule 3).
        if parsed.format != FORMAT {
            return Err(invalid("this note uses a different format version"));
        }
        if let Ok(existing) = fs::read_to_string(self.folder(id)?.join(META))
            && is_newer(&existing)
        {
            return Err(invalid("this note was made by a newer version of NoteTake"));
        }
        let folder = self.folder(id)?;
        let page_folder = folder.join(PAGES);
        fs::create_dir_all(&page_folder)?;
        for page in pages {
            if !parsed.pages.contains(&page.id) {
                return Err(invalid("the page is not part of the note"));
            }
            write_atomic(&page_folder.join(page_file(&page.id)?), &page.content)?;
        }
        for page in &parsed.pages {
            if !page_folder.join(page_file(page)?).is_file() {
                return Err(invalid("a page of the note is missing"));
            }
        }
        write_atomic(&folder.join(META), meta)?;
        // The note is saved now. A file that can't be removed is ignored by readers and tried again next time.
        for entry in fs::read_dir(&page_folder).into_iter().flatten().flatten() {
            let path = entry.path();
            let stem = path.file_stem().unwrap_or_default().to_string_lossy();
            let listed = path.extension().is_some_and(|e| e == "json") && parsed.pages.iter().any(|p| *p == stem);
            if !listed {
                let _ = fs::remove_file(&path);
            }
        }
        Ok(())
    }

    pub fn trash(&self, id: &str) -> Result<()> {
        let folder = self.folder(id)?;
        if folder.is_dir() {
            let mut target = self.trash.join(id);
            if target.exists() {
                target = self.trash.join(format!("{id}-{}", now()));
            }
            return fs::rename(folder, target);
        }
        self.retire_legacy(id)
    }

    /// Moves a converted 0.2.0 note file to the trash folder, as a backup.
    pub fn retire_legacy(&self, id: &str) -> Result<()> {
        let name = page_file(id)?;
        fs::rename(self.notes.join(&name), self.trash.join(&name))
    }

    fn folder(&self, id: &str) -> Result<PathBuf> {
        Ok(self.notes.join(check_id(id)?))
    }

    fn folder_summary(&self, folder: &Path) -> Result<Summary> {
        let text = fs::read_to_string(folder.join(META))?;
        if is_newer(&text) {
            return newer_summary(folder, &text);
        }
        let meta: Meta = serde_json::from_str(&text)?;
        if folder.file_name() != Some(meta.id.as_ref()) {
            return Err(Error::new(ErrorKind::InvalidData, "folder name does not match the note"));
        }
        // The newest file counts, because a save may rewrite only one page.
        let mut modified = modified_ms(&folder.join(META))?;
        if let Ok(pages) = fs::read_dir(folder.join(PAGES)) {
            for page in pages.flatten() {
                modified = modified.max(modified_ms(&page.path()).unwrap_or(0));
            }
        }
        Ok(Summary { id: meta.id, title: meta.title, pinned: meta.pinned, modified, legacy: false })
    }
}

/// Notes of a newer format are listed, so they can be moved to the trash. Opening one says it is newer.
fn newer_summary(folder: &Path, meta: &str) -> Result<Summary> {
    let meta: serde_json::Value = serde_json::from_str(meta)?;
    let id = folder.file_name().unwrap_or_default().to_string_lossy().to_string();
    Ok(Summary {
        title: meta["title"].as_str().unwrap_or(&id).to_string(),
        pinned: meta["pinned"].as_bool().unwrap_or(false),
        modified: modified_ms(&folder.join(META))?,
        legacy: false,
        id,
    })
}

/// No note file and no page: nothing to open and nothing to rescue.
fn is_empty_note(folder: &Path) -> bool {
    let has_page = fs::read_dir(folder.join(PAGES))
        .is_ok_and(|pages| pages.flatten().any(|p| p.path().extension().is_some_and(|e| e == "json")));
    !has_page && matches!(folder.join(META).try_exists(), Ok(false))
}

fn legacy_summary(path: &Path) -> Result<Summary> {
    let meta: LegacyHeader = serde_json::from_str(&fs::read_to_string(path)?)?;
    if path.file_name() != Some(page_file(&meta.id)?.as_ref()) {
        return Err(Error::new(ErrorKind::InvalidData, "file name does not match the note"));
    }
    Ok(Summary { id: meta.id, title: meta.title, pinned: false, modified: modified_ms(path)?, legacy: true })
}

fn invalid(message: &str) -> Error {
    Error::new(ErrorKind::InvalidInput, message.to_string())
}

/// Only accepts UUIDs, so an id can never point outside its folder.
fn check_id(id: &str) -> Result<&str> {
    if id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        Ok(id)
    } else {
        Err(invalid("invalid id"))
    }
}

fn page_file(id: &str) -> Result<String> {
    Ok(format!("{}.json", check_id(id)?))
}

/// Writes a file the user chose. If writing fails, a file that was there before stays as it was.
pub fn write_export(path: &Path, content: &str) -> Result<()> {
    let mut name = path.file_name().ok_or_else(|| invalid("invalid file name"))?.to_os_string();
    name.push(".tmp");
    let temporary = path.with_file_name(name);
    let written = fs::write(&temporary, content)
        .and_then(|()| File::options().write(true).open(&temporary)?.sync_all())
        .and_then(|()| fs::rename(&temporary, path));
    if written.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    written
}

/// Writes to a temporary file first, so a crash cannot leave half a file behind.
fn write_atomic(path: &Path, content: &str) -> Result<()> {
    let temporary = path.with_extension("tmp");
    let mut file = File::create(&temporary)?;
    file.write_all(content.as_bytes())?;
    file.sync_all()?;
    drop(file);
    fs::rename(temporary, path)
}

fn modified_ms(path: &Path) -> Result<u64> {
    let time = fs::metadata(path)?.modified()?;
    Ok(time.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64))
}

fn now() -> u128 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOTE: &str = "11111111-2222-4333-8444-555555555555";
    const PAGE_A: &str = "aaaaaaaa-2222-4333-8444-555555555555";
    const PAGE_B: &str = "bbbbbbbb-2222-4333-8444-555555555555";

    fn store(name: &str) -> Notes {
        let folder = std::env::temp_dir().join(format!("notetake-test-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        Notes::open(folder).unwrap()
    }
    fn meta(title: &str, pages: &[&str]) -> String {
        format!(r#"{{"format":3,"id":"{NOTE}","title":"{title}","pinned":true,"pages":{}}}"#, serde_json::to_string(pages).unwrap())
    }
    fn page(id: &str, content: &str) -> PageFile {
        PageFile { id: id.into(), content: content.into() }
    }

    #[test]
    fn saves_only_given_pages_and_lists() {
        let store = store("save");
        store.save(NOTE, &meta("First", &[PAGE_A, PAGE_B]), &[page(PAGE_A, "a1"), page(PAGE_B, "b1")]).unwrap();
        store.save(NOTE, &meta("Second", &[PAGE_A, PAGE_B]), &[page(PAGE_B, "b2")]).unwrap();
        let files = store.load(NOTE).unwrap();
        assert_eq!(files.pages, ["a1", "b2"]);
        let list = store.list().unwrap();
        assert_eq!(list.notes.len(), 1);
        assert_eq!((list.notes[0].title.as_str(), list.notes[0].pinned, list.notes[0].legacy), ("Second", true, false));
    }

    #[test]
    fn removes_pages_the_note_no_longer_lists() {
        let store = store("cleanup");
        store.save(NOTE, &meta("x", &[PAGE_A, PAGE_B]), &[page(PAGE_A, "a"), page(PAGE_B, "b")]).unwrap();
        store.save(NOTE, &meta("x", &[PAGE_B]), &[]).unwrap();
        assert_eq!(store.load(NOTE).unwrap().pages, ["b"]);
        assert!(!store.notes.join(NOTE).join(PAGES).join(format!("{PAGE_A}.json")).exists());
    }

    #[test]
    fn rejects_bad_ids_and_pages_outside_the_note() {
        let store = store("ids");
        assert!(store.save("../x", &meta("x", &[]), &[]).is_err());
        assert!(store.save(NOTE, &meta("x", &[PAGE_A]), &[page("../../evil", "x")]).is_err());
        assert!(store.save(NOTE, &meta("x", &[PAGE_A]), &[page(PAGE_B, "x")]).is_err());
        let other = r#"{"format":3,"id":"22222222-2222-4333-8444-555555555555","title":"x","pages":[]}"#;
        assert!(store.save(NOTE, other, &[]).is_err());
    }

    #[test]
    fn never_writes_other_formats() {
        let store = store("formats");
        let future = format!(r#"{{"format":4,"id":"{NOTE}","title":"x","pages":[]}}"#);
        assert!(store.save(NOTE, &future, &[]).is_err());
        fs::create_dir_all(store.notes.join(NOTE)).unwrap();
        fs::write(store.notes.join(NOTE).join(META), &future).unwrap();
        assert!(store.save(NOTE, &meta("x", &[]), &[]).is_err(), "must not overwrite a newer note");
        assert_eq!(fs::read_to_string(store.notes.join(NOTE).join(META)).unwrap(), future);
    }

    #[test]
    fn newer_notes_are_listed_and_can_be_trashed() {
        let store = store("newer");
        let future = format!(r#"{{"format":4,"id":"{NOTE}","title":"Future","pages":[{{"id":"p"}}]}}"#);
        fs::create_dir_all(store.notes.join(NOTE)).unwrap();
        fs::write(store.notes.join(NOTE).join(META), &future).unwrap();
        let list = store.list().unwrap();
        assert_eq!((list.notes[0].title.as_str(), list.unreadable.len()), ("Future", 0));
        assert_eq!(store.load(NOTE).unwrap().meta, future);
        assert!(store.save(NOTE, &meta("x", &[]), &[]).is_err());
        store.trash(NOTE).unwrap();
        assert_eq!(fs::read_to_string(store.trash.join(NOTE).join(META)).unwrap(), future);
    }

    #[test]
    fn never_lists_a_page_that_is_not_on_disk() {
        let store = store("missing");
        assert!(store.save(NOTE, &meta("x", &[PAGE_A, PAGE_B]), &[page(PAGE_A, "a")]).is_err());
        assert!(!store.exists(NOTE).unwrap());
    }

    #[test]
    fn a_failed_cleanup_does_not_fail_the_save() {
        let store = store("locked");
        store.save(NOTE, &meta("x", &[PAGE_A]), &[page(PAGE_A, "a")]).unwrap();
        // A folder can't be removed as a file, which stands in for a file another program has locked.
        fs::create_dir(store.notes.join(NOTE).join(PAGES).join("stuck")).unwrap();
        store.save(NOTE, &meta("y", &[PAGE_A]), &[]).unwrap();
        assert_eq!(store.load(NOTE).unwrap().pages, ["a"]);
    }

    #[test]
    fn only_empty_leftovers_are_hidden() {
        let store = store("leftovers");
        fs::create_dir_all(store.notes.join(NOTE).join(PAGES)).unwrap();
        assert!(store.list().unwrap().unreadable.is_empty());
        fs::write(store.notes.join(NOTE).join(PAGES).join(format!("{PAGE_A}.json")), "{}").unwrap();
        assert_eq!(store.list().unwrap().unreadable, [NOTE], "a page without its note must be reported");
    }

    #[test]
    fn exports_replace_whole_files() {
        let store = store("export");
        let file = store.notes.join("My note.notetake");
        write_export(&file, "one").unwrap();
        write_export(&file, "two").unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "two");
        assert_eq!(fs::read_dir(&store.notes).unwrap().count(), 1, "no temporary file is left");
    }

    /// The sample notes in app/tests/fixtures must always be listed and readable.
    #[test]
    fn reads_every_sample_note() {
        let store = store("fixtures");
        let fixtures = Path::new(env!("CARGO_MANIFEST_DIR")).join("../tests/fixtures");
        for sample in fs::read_dir(fixtures.join("format-3")).unwrap() {
            let sample = sample.unwrap().path();
            let target = store.notes.join(sample.file_name().unwrap());
            fs::create_dir_all(target.join(PAGES)).unwrap();
            fs::copy(sample.join(META), target.join(META)).unwrap();
            for page in fs::read_dir(sample.join(PAGES)).unwrap() {
                let page = page.unwrap().path();
                fs::copy(&page, target.join(PAGES).join(page.file_name().unwrap())).unwrap();
            }
        }
        for (folder, file) in [("format-1", "0f0f0f0f-1111-4222-8333-444444444444.json"), ("format-2", "0c0c0c0c-1111-4222-8333-444444444444.json")] {
            fs::copy(fixtures.join(folder).join(file), store.notes.join(file)).unwrap();
        }
        let list = store.list().unwrap();
        assert!(list.unreadable.is_empty(), "{:?}", list.unreadable);
        let mut found: Vec<_> = list.notes.iter().map(|n| (n.title.as_str(), n.legacy)).collect();
        found.sort();
        assert_eq!(found, [("Biology", false), ("Colored text (0.2.4)", false), ("Made in 0.1.x", true), ("Made in 0.2.0", true)]);
        assert_eq!(store.load("0a0a0a0a-1111-4222-8333-444444444444").unwrap().pages.len(), 2);
    }

    #[test]
    fn saves_and_loads_settings() {
        let store = store("settings");
        assert_eq!(store.load_settings().unwrap(), None);
        assert!(store.save_settings("[1]").is_err());
        assert!(store.save_settings("not json").is_err());
        store.save_settings(r#"{"language":"de"}"#).unwrap();
        assert_eq!(store.load_settings().unwrap().as_deref(), Some(r#"{"language":"de"}"#));
        assert!(store.list().unwrap().notes.is_empty() && store.list().unwrap().unreadable.is_empty());
    }

    #[test]
    fn trashes_note_folders() {
        let store = store("trash");
        store.save(NOTE, &meta("x", &[PAGE_A]), &[page(PAGE_A, "a")]).unwrap();
        store.trash(NOTE).unwrap();
        assert!(store.list().unwrap().notes.is_empty());
        assert!(store.trash.join(NOTE).join(META).exists());
    }

    #[test]
    fn lists_and_retires_legacy_files() {
        let store = store("legacy");
        let old = format!(
            r#"{{"format":2,"id":"{NOTE}","title":"Old","paper":"lined","pages":[{{"id":"p","strokes":[],"texts":[]}}]}}"#
        );
        fs::write(store.notes.join(format!("{NOTE}.json")), &old).unwrap();
        let list = store.list().unwrap();
        assert!(list.notes[0].legacy);
        assert_eq!(store.load_legacy(NOTE).unwrap(), old);
        store.retire_legacy(NOTE).unwrap();
        assert!(store.list().unwrap().notes.is_empty());
        assert!(store.trash.join(format!("{NOTE}.json")).exists());
    }

    #[test]
    fn reports_damaged_notes() {
        let store = store("damaged");
        fs::create_dir_all(store.notes.join(NOTE)).unwrap();
        fs::write(store.notes.join(NOTE).join(META), "{").unwrap();
        fs::write(store.notes.join("broken.json"), "{").unwrap();
        let mut unreadable = store.list().unwrap().unreadable;
        unreadable.sort();
        assert_eq!(unreadable, [NOTE, "broken.json"]);
    }
}
