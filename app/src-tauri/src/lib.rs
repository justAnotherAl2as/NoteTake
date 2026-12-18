mod eyedropper;
mod notes;
mod update;

use notes::{NoteFiles, NoteList, Notes, PageFile};
use std::path::PathBuf;
use tauri::{Manager, State};

#[tauri::command]
fn list_notes(notes: State<Notes>) -> Result<NoteList, String> {
    notes.list().map_err(|e| e.to_string())
}

#[tauri::command]
fn load_note(notes: State<Notes>, id: &str) -> Result<NoteFiles, String> {
    notes.load(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_meta(notes: State<Notes>, id: &str) -> Result<String, String> {
    notes.load_meta(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_legacy(notes: State<Notes>, id: &str) -> Result<String, String> {
    notes.load_legacy(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_note(notes: State<Notes>, id: &str, meta: &str, pages: Vec<PageFile>) -> Result<(), String> {
    notes.save(id, meta, &pages).map_err(|e| e.to_string())
}

#[tauri::command]
fn trash_note(notes: State<Notes>, id: &str) -> Result<(), String> {
    notes.trash(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn retire_legacy(notes: State<Notes>, id: &str) -> Result<(), String> {
    notes.retire_legacy(id).map_err(|e| e.to_string())
}

/// Tests set NOTETAKE_TEST so menus can be checked without clicking native menus.
#[tauri::command]
fn test_mode() -> bool {
    std::env::var_os("NOTETAKE_TEST").is_some()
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
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(update::Pending::default())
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
            load_meta,
            load_legacy,
            save_note,
            trash_note,
            retire_legacy,
            test_mode,
            pick_screen_color,
            screen_color_at_cursor,
            update::check_update,
            update::download_update,
            update::install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running NoteTake");
}
