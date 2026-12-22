mod eyedropper;
mod notes;
mod update;

use notes::{NoteFiles, NoteList, Notes, PageFile};
use std::path::PathBuf;
use tauri::{Manager, State};
use tauri_plugin_dialog::DialogExt;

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
fn note_exists(notes: State<Notes>, id: &str) -> Result<bool, String> {
    notes.exists(id).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_settings(notes: State<Notes>) -> Result<Option<String>, String> {
    notes.load_settings().map_err(|e| e.to_string())
}

#[tauri::command]
fn save_settings(notes: State<Notes>, content: &str) -> Result<(), String> {
    notes.save_settings(content).map_err(|e| e.to_string())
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

/// Asks where to save a note file, then writes it. Returns false if the user cancelled.
/// Tests set NOTETAKE_EXPORT_DIR (with NOTETAKE_TEST) to skip the dialog.
#[tauri::command]
async fn export_note(app: tauri::AppHandle, name: String, kind: String, content: String) -> Result<bool, String> {
    let test_dir = std::env::var_os("NOTETAKE_EXPORT_DIR").filter(|_| test_mode());
    let path = match test_dir {
        Some(dir) => {
            let file = std::path::Path::new(&name).file_name().ok_or("invalid file name")?;
            Some(PathBuf::from(dir).join(file))
        }
        None => app
            .dialog()
            .file()
            .set_file_name(&name)
            .add_filter(kind, &["notetake"])
            .blocking_save_file()
            .map(|chosen| chosen.into_path().map_err(|e| e.to_string()))
            .transpose()?,
    };
    let Some(path) = path else { return Ok(false) };
    notes::write_export(&path, &content).map_err(|e| e.to_string())?;
    Ok(true)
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
    let mut builder = tauri::Builder::default();
    // Two copies on the same notes could delete each other's pages, so a second start only shows the first
    // window. Tests use their own folder and may run next to the real app. This must be the first plugin.
    if std::env::var_os("NOTETAKE_DATA_DIR").is_none() {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }));
    }
    builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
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
            note_exists,
            load_legacy,
            save_note,
            trash_note,
            retire_legacy,
            load_settings,
            save_settings,
            export_note,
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
