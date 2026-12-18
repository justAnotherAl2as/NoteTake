//! Updates from the GitHub releases. The app checks, downloads in the background, then installs only
//! after the user agrees (the front end saves notes first). Downloads are checked against the public
//! key in tauri.conf.json, so only updates signed with the project's key are installed.

use std::sync::Mutex;
use serde::Serialize;
use tauri::{AppHandle, State, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct Pending(Mutex<Option<(Update, Option<Vec<u8>>)>>);

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: Option<String>,
}

fn text(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// Looks for a newer version. NOTETAKE_UPDATE_URL replaces the address, for testing.
#[tauri::command]
pub async fn check_update(app: AppHandle, pending: State<'_, Pending>) -> Result<Option<UpdateInfo>, String> {
    let mut builder = app.updater_builder();
    if let Ok(url) = std::env::var("NOTETAKE_UPDATE_URL") {
        // Must be https, except in test builds made with dangerousInsecureTransportProtocol (see CLAUDE.md).
        builder = builder.endpoints(vec![Url::parse(&url).map_err(text)?]).map_err(text)?;
    }
    let update = builder.build().map_err(text)?.check().await.map_err(text)?;
    let info = update.as_ref().map(|u| UpdateInfo { version: u.version.clone(), notes: u.body.clone() });
    *pending.0.lock().unwrap() = update.map(|u| (u, None));
    Ok(info)
}

/// Downloads the update found by check_update and checks its signature.
#[tauri::command]
pub async fn download_update(pending: State<'_, Pending>) -> Result<(), String> {
    let update = pending.0.lock().unwrap().as_ref().map(|(u, _)| u.clone()).ok_or("No update was found.")?;
    let bytes = update.download(|_, _| {}, || {}).await.map_err(text)?;
    if let Some(entry) = pending.0.lock().unwrap().as_mut() {
        entry.1 = Some(bytes);
    }
    Ok(())
}

/// Starts the installer. On Windows NoteTake closes here, and the installer opens it again afterwards.
#[tauri::command]
pub fn install_update(pending: State<'_, Pending>) -> Result<(), String> {
    let (update, bytes) = pending.0.lock().unwrap().take().ok_or("No update was downloaded.")?;
    update.install(bytes.ok_or("The update has not been downloaded yet.")?).map_err(text)
}
