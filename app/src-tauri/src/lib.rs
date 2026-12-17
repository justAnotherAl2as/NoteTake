mod notes;

use notes::{NoteList, Notes};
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            app.manage(Notes::open(app.path().app_data_dir()?)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![list_notes, load_note, save_note, trash_note])
        .run(tauri::generate_context!())
        .expect("error while running NoteTake");
}
