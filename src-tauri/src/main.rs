// Plume's native shell: a window around the editor, plus commands for files, running programs,
// the menu bar, the Dock badge, files opened from Finder, and updates.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ops;

use base64::Engine;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::ipc::{Channel, Response};
use tauri::menu::{CheckMenuItem, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, RunEvent, State, WebviewWindow, Wry};
#[cfg(target_os = "macos")]
use tauri::Manager;

#[derive(Default)]
struct AppState {
    running: ops::Running,
    /// Files opened from Finder that the page hasn't picked up yet.
    opened: Mutex<Vec<String>>,
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

// ---------- files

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

// ---------- running programs

#[tauri::command]
async fn exec_cmd(
    state: State<'_, AppState>,
    cmd: String,
    cwd: Option<String>,
    env: Option<HashMap<String, String>>,
    timeout_ms: u64,
) -> Result<ops::RunResult, String> {
    let running = state.running.clone();
    let id = format!("exec-{}", std::time::UNIX_EPOCH.elapsed().map(|d| d.as_nanos()).unwrap_or(0));
    blocking(move || ops::run(&running, &id, &cmd, cwd.as_deref(), env.as_ref(), "", Duration::from_millis(timeout_ms), None)).await
}

/// A piece of a running program's output: `k` is "o" for stdout or "e" for stderr.
#[derive(Clone, Serialize)]
struct Chunk {
    k: &'static str,
    d: String,
}

/// Runs a program and streams its output to the page as it arrives. The returned result
/// carries the exit status; its stdout and stderr are empty because they were already sent.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn run_proc(
    state: State<'_, AppState>,
    id: String,
    cmd: String,
    cwd: Option<String>,
    env: Option<HashMap<String, String>>,
    input: String,
    timeout_ms: u64,
    on_output: Channel<Chunk>,
) -> Result<ops::RunResult, String> {
    let running = state.running.clone();
    let sink: ops::Sink = Arc::new(move |stream, text: &str| {
        let k = if stream == ops::Stream::Out { "o" } else { "e" };
        let _ = on_output.send(Chunk { k, d: text.to_string() });
    });
    let mut res = blocking(move || {
        ops::run(&running, &id, &cmd, cwd.as_deref(), env.as_ref(), &input, Duration::from_millis(timeout_ms), Some(sink))
    })
    .await?;
    res.stdout.clear();
    res.stderr.clear();
    Ok(res)
}

#[tauri::command]
async fn kill_proc(state: State<'_, AppState>, id: String) -> Result<(), String> {
    ops::kill(&state.running, &id);
    Ok(())
}

// ---------- menu bar

/// One entry of the menu bar, as the page describes it.
#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
enum MenuNode {
    Item { id: String, label: String, accelerator: Option<String>, checked: Option<bool> },
    Separator,
    Role { role: String },
    Submenu { label: String, items: Vec<MenuNode> },
}

type Items = Vec<Box<dyn IsMenuItem<Wry>>>;

fn refs(items: &Items) -> Vec<&dyn IsMenuItem<Wry>> {
    items.iter().map(|b| b.as_ref()).collect()
}

fn build_items(app: &AppHandle, nodes: &[MenuNode]) -> tauri::Result<Items> {
    let mut out: Items = Vec::new();
    for node in nodes {
        match node {
            MenuNode::Separator => out.push(Box::new(PredefinedMenuItem::separator(app)?)),
            // Cut, Copy and Paste must be the system's own items, or ⌘X/⌘C/⌘V don't reach text fields.
            MenuNode::Role { role } => match role.as_str() {
                "cut" => out.push(Box::new(PredefinedMenuItem::cut(app, None)?)),
                "copy" => out.push(Box::new(PredefinedMenuItem::copy(app, None)?)),
                "paste" => out.push(Box::new(PredefinedMenuItem::paste(app, None)?)),
                _ => {}
            },
            // A shortcut macOS can't parse is dropped by Tauri rather than failing the whole menu.
            MenuNode::Item { id, label, accelerator, checked: Some(on) } => {
                out.push(Box::new(CheckMenuItem::with_id(app, id.clone(), label, true, *on, accelerator.as_deref())?))
            }
            MenuNode::Item { id, label, accelerator, checked: None } => {
                out.push(Box::new(MenuItem::with_id(app, id.clone(), label, true, accelerator.as_deref())?))
            }
            MenuNode::Submenu { label, items } => {
                let children = build_items(app, items)?;
                out.push(Box::new(Submenu::with_items(app, label, true, &refs(&children))?));
            }
        }
    }
    Ok(out)
}

fn app_submenu(app: &AppHandle) -> tauri::Result<Submenu<Wry>> {
    Submenu::with_items(app, "Plume", true, &[
        &PredefinedMenuItem::about(app, None, None)?,
        &MenuItem::with_id(app, "checkUpdates", "Check for Updates…", true, None::<&str>)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::services(app, None)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::hide(app, None)?,
        &PredefinedMenuItem::hide_others(app, None)?,
        &PredefinedMenuItem::show_all(app, None)?,
        &PredefinedMenuItem::separator(app)?,
        &PredefinedMenuItem::quit(app, None)?,
    ])
}

fn window_submenu(app: &AppHandle) -> tauri::Result<Submenu<Wry>> {
    // No Close Window item: ⌘W closes a tab, not the whole window.
    Submenu::with_items(app, "Window", true, &[
        &PredefinedMenuItem::minimize(app, None)?,
        &PredefinedMenuItem::maximize(app, None)?,
        &PredefinedMenuItem::fullscreen(app, None)?,
    ])
}

/// The menu bar before the page has loaded: enough for the app menu and copy and paste.
fn initial_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let edit = Submenu::with_items(app, "Edit", true, &[
        &PredefinedMenuItem::cut(app, None)?,
        &PredefinedMenuItem::copy(app, None)?,
        &PredefinedMenuItem::paste(app, None)?,
    ])?;
    Menu::with_items(app, &[&app_submenu(app)?, &edit, &window_submenu(app)?])
}

/// Replaces the menu bar with Plume's full menus (File, Edit, Search, …) as drawn by the page.
/// Choosing an item sends its id back to the page as a "menu" event.
#[tauri::command]
async fn set_menu(app: AppHandle, menus: Vec<MenuNode>) -> Result<(), String> {
    let make = || -> tauri::Result<Menu<Wry>> {
        let mut top: Items = vec![Box::new(app_submenu(&app)?)];
        top.extend(build_items(&app, &menus)?);
        top.push(Box::new(window_submenu(&app)?));
        Menu::with_items(&app, &refs(&top))
    };
    let menu = make().map_err(|e| e.to_string())?;
    app.set_menu(menu).map_err(|e| e.to_string())?;
    Ok(())
}

// ---------- Dock badge

/// Shows the number of unsaved files on the Dock icon; an empty label removes it.
#[tauri::command]
async fn set_badge(window: WebviewWindow, label: Option<String>) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    window.set_badge_label(label.filter(|l| !l.is_empty())).map_err(|e| e.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (window, label);
    Ok(())
}

// ---------- files opened from Finder

/// Paths sent by Finder (Open With, double-click, drop on the Dock icon) since the page last asked.
#[tauri::command]
async fn take_opened_files(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    Ok(std::mem::take(&mut *state.opened.lock().unwrap()))
}

// ---------- install location

/// Where the app is running from: "ok", "translocated" (macOS runs a quarantined app from a
/// random temporary path until it's moved) or "dmg" (straight from the disk image).
/// In either of the last two, macOS can't remember folder permissions and updates can't install.
#[tauri::command]
async fn install_location() -> Result<&'static str, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    Ok(ops::install_location(&exe.to_string_lossy()))
}

#[tauri::command]
async fn reveal_applications() -> Result<(), String> {
    std::process::Command::new("open").arg("/Applications").spawn().map(|_| ()).map_err(|e| e.to_string())
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState::default())
        .setup(|app| {
            let h = app.handle();
            app.set_menu(initial_menu(h)?)?;
            app.on_menu_event(|app, event| {
                let _ = app.emit("menu", event.id().0.clone());
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            fs_read, fs_write, fs_exists, fs_mkdir, fs_readdir, fs_stat, fs_realpath, fs_rename,
            tmpdir, exec_cmd, run_proc, kill_proc, set_menu, set_badge, take_opened_files,
            install_location, reveal_applications
        ])
        .build(tauri::generate_context!())
        .expect("error while starting Plume");

    app.run(|app, event: RunEvent| {
        #[cfg(target_os = "macos")]
        if let RunEvent::Opened { urls } = &event {
            let paths: Vec<String> = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .map(|p| p.to_string_lossy().into_owned())
                .collect();
            if !paths.is_empty() {
                // Kept until the page asks, so files opened while Plume is still starting aren't lost.
                app.state::<AppState>().opened.lock().unwrap().extend(paths);
                let _ = app.emit("files-opened", ());
            }
        }
        let _ = (app, event);
    });
}
