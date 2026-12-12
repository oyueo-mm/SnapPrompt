// SnapPrompt desktop shell (Windows first): tray icon + global shortcut → screen capture → editor.
// The editor itself is the same web build as the site (../../dist). Nothing leaves the device.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::Cursor;
use std::sync::Mutex;
use std::time::Duration;

use tauri::ipc::Response;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// Last capture, handed to the editor once via `take_capture` (raw PNG bytes, no base64).
#[derive(Default)]
struct Pending(Mutex<Option<Vec<u8>>>);

const SHORTCUT_LABEL: &str = "Ctrl+Shift+2";

fn shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Digit2)
}

/// Captures the monitor under the mouse cursor (falls back to the primary monitor) as PNG.
fn capture_png(app: &AppHandle) -> Result<Vec<u8>, String> {
    let monitors = xcap::Monitor::all().map_err(|e| e.to_string())?;
    let cursor = app.cursor_position().ok();
    let under_cursor = cursor.and_then(|p| xcap::Monitor::from_point(p.x as i32, p.y as i32).ok());
    let monitor = match under_cursor {
        Some(m) => m,
        None => monitors
            .into_iter()
            .find(|m| m.is_primary().unwrap_or(false))
            .ok_or("모니터를 찾을 수 없습니다")?,
    };
    let img = monitor.capture_image().map_err(|e| e.to_string())?;
    let mut buf = Vec::new();
    img.write_to(&mut Cursor::new(&mut buf), xcap::image::ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    Ok(buf)
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Hide our window (so it is not in the shot), capture, then bring the editor back with the image.
fn capture(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let win = app.get_webview_window("main");
        let was_visible = win.as_ref().and_then(|w| w.is_visible().ok()).unwrap_or(false);
        if was_visible {
            if let Some(w) = &win {
                let _ = w.hide();
            }
            std::thread::sleep(Duration::from_millis(250));
        }
        let result = capture_png(&app);
        show_main(&app);
        match result {
            Ok(png) => {
                *app.state::<Pending>().0.lock().unwrap() = Some(png);
                let _ = app.emit("capture-ready", ());
            }
            Err(e) => {
                let _ = app.emit("capture-error", e);
            }
        }
    });
}

#[tauri::command]
fn take_capture(pending: State<'_, Pending>) -> Result<Response, String> {
    pending
        .0
        .lock()
        .unwrap()
        .take()
        .map(Response::new)
        .ok_or_else(|| "가져올 캡처가 없습니다".into())
}

#[tauri::command]
fn capture_now(app: AppHandle) {
    capture(&app);
}

#[tauri::command]
fn shortcut_label() -> &'static str {
    SHORTCUT_LABEL
}

fn main() {
    tauri::Builder::default()
        .manage(Pending::default())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, sc, event| {
                    if event.state() == ShortcutState::Pressed && sc == &shortcut() {
                        capture(app);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![take_capture, capture_now, shortcut_label])
        .setup(|app| {
            let handle = app.handle();
            if let Err(e) = handle.global_shortcut().register(shortcut()) {
                // another app owns the key: keep running, the tray menu still captures
                eprintln!("global shortcut unavailable: {e}");
            }
            let cap = MenuItem::with_id(app, "capture", format!("화면 캡처 ({SHORTCUT_LABEL})"), true, None::<&str>)?;
            let open = MenuItem::with_id(app, "open", "SnapPrompt 열기", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&cap, &open, &quit])?;
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().cloned().ok_or("no icon")?)
                .tooltip(format!("SnapPrompt — {SHORTCUT_LABEL} 화면 캡처"))
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "capture" => capture(app),
                    "open" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            // closing the window keeps the app in the tray so the shortcut keeps working
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running SnapPrompt");
}
