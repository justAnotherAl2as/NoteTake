mod eyedropper;
mod notes;

use notes::{NoteList, Notes};
use std::path::PathBuf;
use tauri::{Manager, State};

#[tauri::command]
fn list_notes(notes: State<Notes>) -> Result<NoteList, String> {
    notes.list().map_err(|e| e.to_string())
}

#[tauri::command]
fn load_note(notes: State<Notes>, id: &str) -> Result<String, String> {
    notes.load(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_note(notes: State<Notes>, id: &str, content: &str) -> Result<(), String> {
    notes.save(id, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn trash_note(notes: State<Notes>, id: &str) -> Result<(), String> {
    notes.trash(id).map_err(|e| e.to_string())
}

/// Waits for one click anywhere on the screen and returns the color there, or None if cancelled.
#[tauri::command]
async fn pick_screen_color() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(eyedropper::pick).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn screen_color_at_cursor() -> Option<String> {
    eyedropper::color_at_cursor()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // NOTETAKE_DATA_DIR lets tests use their own folder instead of the real notes.
            let folder = match std::env::var_os("NOTETAKE_DATA_DIR") {
                Some(dir) => PathBuf::from(dir),
                None => app.path().app_data_dir()?,
            };
            app.manage(Notes::open(folder)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_notes,
            load_note,
            save_note,
            trash_note,
            pick_screen_color,
            screen_color_at_cursor
        ])
        .run(tauri::generate_context!())
        .expect("error while running NoteTake");
}
