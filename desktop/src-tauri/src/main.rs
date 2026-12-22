#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::TcpStream;
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{LogicalPosition, LogicalSize, Manager, RunEvent, WebviewUrl, WindowEvent};

const CRM_URL: &str = "https://aunbrew.twenty.com";
const CHAT_WIDTH: f64 = 400.0;
const AGENTS_ADDR: &str = "127.0.0.1:4020";

struct Agents(Mutex<Option<Child>>);

#[tauri::command]
fn open_person(app: tauri::AppHandle, id: String) -> Result<(), String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') {
        return Err(format!("not a record id: {id}"));
    }
    let crm = app.get_webview("crm").ok_or("CRM pane is missing")?;
    let url = format!("{CRM_URL}/object/person/{id}").parse().map_err(|e| format!("{e}"))?;
    crm.navigate(url).map_err(|e| e.to_string())
}

// A Finder-launched app gets a bare PATH, so start the service through a login shell to find bun, pass and gpg.
fn start_agents() -> Option<Child> {
    if TcpStream::connect(AGENTS_ADDR).is_ok() {
        return None;
    }
    let dir = std::env::var("AUNBREW_AGENTS_DIR")
        .unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../../agents").to_string());
    match Command::new("/bin/zsh").arg("-lc").arg("exec bun server.ts").current_dir(&dir).spawn() {
        Ok(child) => Some(child),
        Err(e) => {
            eprintln!("could not start the agents service in {dir}: {e}");
            None
        }
    }
}

fn layout(window: &tauri::Window, width: f64, height: f64) {
    let crm_width = (width - CHAT_WIDTH).max(0.0);
    if let Some(crm) = window.get_webview("crm") {
        let _ = crm.set_bounds(tauri::Rect { position: LogicalPosition::new(0.0, 0.0).into(), size: LogicalSize::new(crm_width, height).into() });
    }
    if let Some(chat) = window.get_webview("chat") {
        let _ = chat.set_bounds(tauri::Rect { position: LogicalPosition::new(crm_width, 0.0).into(), size: LogicalSize::new(CHAT_WIDTH, height).into() });
    }
}

fn main() {
    let app = tauri::Builder::default()
        .manage(Agents(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![open_person])
        .setup(|app| {
            *app.state::<Agents>().0.lock().unwrap() = start_agents();

            let (width, height) = (1440.0, 900.0);
            let window = tauri::window::WindowBuilder::new(app, "main")
                .title("Aun Brew CRM")
                .inner_size(width, height)
                .min_inner_size(900.0, 600.0)
                .build()?;
            window.add_child(
                tauri::webview::WebviewBuilder::new("crm", WebviewUrl::External(CRM_URL.parse().unwrap())),
                LogicalPosition::new(0.0, 0.0),
                LogicalSize::new(width - CHAT_WIDTH, height),
            )?;
            window.add_child(
                tauri::webview::WebviewBuilder::new("chat", WebviewUrl::App("index.html".into())),
                LogicalPosition::new(width - CHAT_WIDTH, 0.0),
                LogicalSize::new(CHAT_WIDTH, height),
            )?;

            let w = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::Resized(size) = event {
                    let scale = w.scale_factor().unwrap_or(1.0);
                    let logical = size.to_logical::<f64>(scale);
                    layout(&w, logical.width, logical.height);
                }
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building the app");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(mut child) = handle.state::<Agents>().0.lock().unwrap().take() {
                let _ = child.kill();
            }
        }
    });
}
