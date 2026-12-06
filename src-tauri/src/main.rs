// Plume's native shell: a window around index.html, plus commands for files and running programs.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ops;

use base64::Engine;
use std::collections::HashMap;
use std::time::Duration;
use tauri::ipc::Response;
use tauri::menu::{Menu, PredefinedMenuItem, Submenu};
use tauri::State;

struct AppState {
    running: ops::Running,
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fs_read(path: String) -> Result<Response, String> {
    blocking(move || ops::read(&path)).await.map(Response::new)
}

#[tauri::command]
async fn fs_write(path: String, data: String) -> Result<(), String> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| format!("EINVAL: {e}"))?;
    blocking(move || ops::write(&path, &bytes)).await
}

#[tauri::command]
async fn fs_exists(path: String) -> Result<bool, String> {
    blocking(move || Ok(ops::exists(&path))).await
}

#[tauri::command]
async fn fs_mkdir(path: String) -> Result<(), String> {
    blocking(move || ops::mkdir(&path)).await
}

#[tauri::command]
async fn fs_readdir(path: String) -> Result<Vec<ops::DirEntry>, String> {
    blocking(move || ops::readdir(&path)).await
}

#[tauri::command]
async fn fs_stat(path: String) -> Result<ops::Stat, String> {
    blocking(move || ops::stat(&path)).await
}

#[tauri::command]
async fn fs_realpath(path: String) -> Result<String, String> {
    blocking(move || ops::realpath(&path)).await
}

#[tauri::command]
async fn fs_rename(from: String, to: String) -> Result<(), String> {
    blocking(move || ops::rename(&from, &to)).await
}

#[tauri::command]
async fn tmpdir() -> Result<String, String> {
    Ok(ops::tmpdir())
}

#[tauri::command]
async fn exec_cmd(
    state: State<'_, AppState>,
    cmd: String,
    cwd: Option<String>,
    env: Option<HashMap<String, String>>,
    timeout_ms: u64,
) -> Result<ops::RunResult, String> {
    let running = state.running.clone();
    let id = format!("exec-{}", std::process::id() as u128 + std::time::UNIX_EPOCH.elapsed().map(|d| d.as_nanos()).unwrap_or(0));
    blocking(move || ops::run(&running, &id, &cmd, cwd.as_deref(), env.as_ref(), "", Duration::from_millis(timeout_ms))).await
}

#[tauri::command]
async fn run_proc(
    state: State<'_, AppState>,
    id: String,
    cmd: String,
    cwd: Option<String>,
    env: Option<HashMap<String, String>>,
    input: String,
    timeout_ms: u64,
) -> Result<ops::RunResult, String> {
    let running = state.running.clone();
    blocking(move || ops::run(&running, &id, &cmd, cwd.as_deref(), env.as_ref(), &input, Duration::from_millis(timeout_ms))).await
}

#[tauri::command]
async fn kill_proc(state: State<'_, AppState>, id: String) -> Result<(), String> {
    ops::kill(&state.running, &id);
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .manage(AppState { running: Default::default() })
        .setup(|app| {
            // Plume draws its own menus in the window. The macOS menu bar keeps the app menu, and
            // Cut/Copy/Paste, which WebKit needs for ⌘X/⌘C/⌘V. It has no Close Window item, so ⌘W
            // closes a tab instead of the whole window.
            let h = app.handle();
            let app_menu = Submenu::with_items(h, "Plume", true, &[
                &PredefinedMenuItem::about(h, None, None)?,
                &PredefinedMenuItem::separator(h)?,
                &PredefinedMenuItem::services(h, None)?,
                &PredefinedMenuItem::separator(h)?,
                &PredefinedMenuItem::hide(h, None)?,
                &PredefinedMenuItem::hide_others(h, None)?,
                &PredefinedMenuItem::show_all(h, None)?,
                &PredefinedMenuItem::separator(h)?,
                &PredefinedMenuItem::quit(h, None)?,
            ])?;
            let edit = Submenu::with_items(h, "Edit", true, &[
                &PredefinedMenuItem::cut(h, None)?,
                &PredefinedMenuItem::copy(h, None)?,
                &PredefinedMenuItem::paste(h, None)?,
            ])?;
            let window = Submenu::with_items(h, "Window", true, &[
                &PredefinedMenuItem::minimize(h, None)?,
                &PredefinedMenuItem::maximize(h, None)?,
                &PredefinedMenuItem::fullscreen(h, None)?,
            ])?;
            app.set_menu(Menu::with_items(h, &[&app_menu, &edit, &window])?)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            fs_read, fs_write, fs_exists, fs_mkdir, fs_readdir, fs_stat, fs_realpath, fs_rename,
            tmpdir, exec_cmd, run_proc, kill_proc
        ])
        .run(tauri::generate_context!())
        .expect("error while running Plume");
}
