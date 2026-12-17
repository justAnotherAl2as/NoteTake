//! Stores each note as one JSON file. Deleted notes move to a trash folder.

use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Error, ErrorKind, Result, Write};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub struct Notes {
    notes: PathBuf,
    trash: PathBuf,
}

#[derive(Serialize)]
pub struct Summary {
    id: String,
    title: String,
    modified: u64,
}

#[derive(Serialize)]
pub struct NoteList {
    notes: Vec<Summary>,
    unreadable: Vec<String>,
}

#[derive(Deserialize)]
struct Header {
    id: String,
    title: String,
}

impl Notes {
    pub fn open(folder: PathBuf) -> Result<Self> {
        let store = Notes { notes: folder.join("notes"), trash: folder.join("trash") };
        fs::create_dir_all(&store.notes)?;
        fs::create_dir_all(&store.trash)?;
        Ok(store)
    }

    /// Newest first. Files that cannot be read are reported instead of hidden.
    pub fn list(&self) -> Result<NoteList> {
        let mut list = NoteList { notes: vec![], unreadable: vec![] };
        for entry in fs::read_dir(&self.notes)? {
            let path = entry?.path();
            if path.extension().is_none_or(|e| e != "json") {
                continue;
            }
            match summary(&path) {
                Ok(s) => list.notes.push(s),
                Err(_) => {
                    list.unreadable.push(path.file_name().unwrap_or_default().to_string_lossy().into())
                }
            }
        }
        list.notes.sort_by_key(|n| std::cmp::Reverse(n.modified));
        Ok(list)
    }

    pub fn load(&self, id: &str) -> Result<String> {
        fs::read_to_string(self.notes.join(file_name(id)?))
    }

    /// Writes to a temporary file first, so a crash cannot leave half a note behind.
    pub fn save(&self, id: &str, content: &str) -> Result<()> {
        let path = self.notes.join(file_name(id)?);
        let temporary = path.with_extension("tmp");
        let mut file = File::create(&temporary)?;
        file.write_all(content.as_bytes())?;
        file.sync_all()?;
        drop(file);
        fs::rename(temporary, path)
    }

    pub fn trash(&self, id: &str) -> Result<()> {
        let name = file_name(id)?;
        fs::rename(self.notes.join(&name), self.trash.join(&name))
    }
}

/// Only accepts UUIDs, so an id can never point outside the notes folder.
fn file_name(id: &str) -> Result<String> {
    if id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        Ok(format!("{id}.json"))
    } else {
        Err(Error::new(ErrorKind::InvalidInput, "invalid note id"))
    }
}

fn summary(path: &Path) -> Result<Summary> {
    let header: Header = serde_json::from_str(&fs::read_to_string(path)?)?;
    if path.file_name() != Some(file_name(&header.id)?.as_ref()) {
        return Err(Error::new(ErrorKind::InvalidData, "file name does not match the note"));
    }
    let modified = fs::metadata(path)?.modified()?;
    let modified = modified.duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64);
    Ok(Summary { id: header.id, title: header.title, modified })
}

#[cfg(test)]
mod tests {
    use super::*;

    const ID: &str = "11111111-2222-4333-8444-555555555555";

    fn store(name: &str) -> Notes {
        let folder = std::env::temp_dir().join(format!("notetake-test-{}-{name}", std::process::id()));
        Notes::open(folder).unwrap()
    }

    #[test]
    fn saves_replaces_lists_and_trashes() {
        let store = store("basic");
        let content = |title: &str| format!(r#"{{"id":"{ID}","title":"{title}"}}"#);
        store.save(ID, &content("First")).unwrap();
        store.save(ID, &content("Second")).unwrap();
        assert_eq!(store.load(ID).unwrap(), content("Second"));
        let list = store.list().unwrap();
        assert_eq!((list.notes.len(), list.notes[0].title.as_str()), (1, "Second"));

        store.trash(ID).unwrap();
        assert!(store.list().unwrap().notes.is_empty());
        assert!(store.trash.join(format!("{ID}.json")).exists());
    }

    #[test]
    fn rejects_ids_that_are_paths() {
        let store = store("ids");
        for id in ["", "../secret", "..\\..\\aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "CON"] {
            assert!(store.save(id, "{}").is_err());
        }
    }

    #[test]
    fn reports_damaged_files() {
        let store = store("damaged");
        fs::write(store.notes.join("broken.json"), "{").unwrap();
        assert_eq!(store.list().unwrap().unreadable, ["broken.json"]);
    }
}
