// SnapPrompt desktop shell (Windows first): tray icon + global shortcuts → screen capture → editor.
// The editor itself is the same web build as the site (../../dist). Nothing leaves the device.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod settings;

use std::io::Cursor;
use std::str::FromStr;
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use settings::{MonitorMode, Settings};
use tauri::ipc::Response;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use xcap::image::{imageops, RgbaImage};

/// Last capture, handed to the editor once via `take_capture` (raw PNG bytes, no base64).
#[derive(Default)]
struct Pending(Mutex<Option<Vec<u8>>>);

/// Frozen screenshot shown by the area-selection overlay, cropped when the user confirms.
struct AreaSource {
    image: RgbaImage,
    png: Vec<u8>,
    main_was_visible: bool,
}
#[derive(Default)]
struct Area(Mutex<Option<AreaSource>>);

/// Current settings + the shortcuts actually registered (a key another app owns stays unregistered).
#[derive(Default)]
struct Current(Mutex<Settings>);

struct TrayItems {
    area: MenuItem<Wry>,
    full: MenuItem<Wry>,
}

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Area,
    Full,
}

#[derive(Clone, Serialize)]
struct Ready {
    /// true: whole screen(s) → the editor opens its crop tool; false: already a selected area
    crop: bool,
}

fn encode_png(img: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Vec::new();
    img.write_to(&mut Cursor::new(&mut buf), xcap::image::ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    Ok(buf)
}

/// Monitor under the mouse cursor, else the primary one.
fn monitor_under_cursor(app: &AppHandle) -> Result<xcap::Monitor, String> {
    let cursor = app.cursor_position().ok();
    if let Some(m) = cursor.and_then(|p| xcap::Monitor::from_point(p.x as i32, p.y as i32).ok()) {
        return Ok(m);
    }
    xcap::Monitor::all()
        .map_err(|e| e.to_string())?
        .into_iter()
        .find(|m| m.is_primary().unwrap_or(false))
        .ok_or_else(|| "모니터를 찾을 수 없습니다".into())
}

/// Every monitor stitched at its desktop position (physical pixels); gaps stay transparent.
fn capture_all() -> Result<RgbaImage, String> {
    let mut shots = Vec::new();
    for m in xcap::Monitor::all().map_err(|e| e.to_string())? {
        let (x, y) = (m.x().map_err(|e| e.to_string())?, m.y().map_err(|e| e.to_string())?);
        shots.push((x, y, m.capture_image().map_err(|e| e.to_string())?));
    }
    if shots.is_empty() {
        return Err("모니터를 찾을 수 없습니다".into());
    }
    let rects: Vec<(i32, i32, u32, u32)> = shots.iter().map(|(x, y, i)| (*x, *y, i.width(), i.height())).collect();
    let (min_x, min_y, w, h) = settings::bounds(&rects);
    let mut out = RgbaImage::new(w, h);
    for (x, y, img) in &shots {
        imageops::overlay(&mut out, img, i64::from(x - min_x), i64::from(y - min_y));
    }
    Ok(out)
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn deliver(app: &AppHandle, png: Vec<u8>, crop: bool) {
    *app.state::<Pending>().0.lock().unwrap() = Some(png);
    show_main(app);
    let _ = app.emit_to("main", "capture-ready", Ready { crop });
}

fn fail(app: &AppHandle, e: String) {
    show_main(app);
    let _ = app.emit_to("main", "capture-error", e);
}

/// Hide our window (so it is not in the shot), capture, then either open the area overlay or hand
/// the whole screen to the editor.
fn capture(app: &AppHandle, kind: Kind) {
    if app.get_webview_window("overlay").is_some() {
        return; // already selecting
    }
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
        let mode = app.state::<Current>().0.lock().unwrap().monitor;
        let result: Result<(), String> = (|| {
            if kind == Kind::Full && mode == MonitorMode::All {
                let png = encode_png(&capture_all()?)?;
                deliver(&app, png, true);
                return Ok(());
            }
            let m = monitor_under_cursor(&app)?;
            let img = m.capture_image().map_err(|e| e.to_string())?;
            if kind == Kind::Full {
                deliver(&app, encode_png(&img)?, true);
                return Ok(());
            }
            let pos = PhysicalPosition::new(m.x().map_err(|e| e.to_string())?, m.y().map_err(|e| e.to_string())?);
            let size = PhysicalSize::new(img.width(), img.height());
            let png = encode_png(&img)?;
            *app.state::<Area>().0.lock().unwrap() = Some(AreaSource { image: img, png, main_was_visible: was_visible });
            open_overlay(&app, pos, size).map_err(|e| e.to_string())
        })();
        if let Err(e) = result {
            *app.state::<Area>().0.lock().unwrap() = None;
            fail(&app, e);
        }
    });
}

/// Borderless, topmost window covering exactly the captured monitor. Shown by the page once the
/// frozen screenshot is painted (`overlay_ready`) so there is no blank flash.
fn open_overlay(app: &AppHandle, pos: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> tauri::Result<()> {
    let w = WebviewWindowBuilder::new(app, "overlay", WebviewUrl::App("overlay.html".into()))
        .title("SnapPrompt 영역 선택")
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .visible(false)
        .build()?;
    w.set_position(pos)?;
    w.set_size(size)?;
    Ok(())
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
fn overlay_image(area: State<'_, Area>) -> Result<Response, String> {
    area.0
        .lock()
        .unwrap()
        .as_ref()
        .map(|a| Response::new(a.png.clone()))
        .ok_or_else(|| "선택할 캡처가 없습니다".into())
}

#[tauri::command]
fn overlay_ready(app: AppHandle) {
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// `rect` = [x, y, w, h] in screenshot pixels; `None` = cancelled (Esc).
#[tauri::command]
fn overlay_done(app: AppHandle, rect: Option<[u32; 4]>) -> Result<(), String> {
    let src = app.state::<Area>().0.lock().unwrap().take();
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.destroy();
    }
    let Some(src) = src else { return Err("선택할 캡처가 없습니다".into()) };
    match rect.and_then(|r| settings::clamp_rect(r, src.image.width(), src.image.height())) {
        Some([x, y, w, h]) => {
            let part = imageops::crop_imm(&src.image, x, y, w, h).to_image();
            deliver(&app, encode_png(&part)?, false);
        }
        None => {
            if src.main_was_visible {
                show_main(&app);
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn capture_now(app: AppHandle, area: Option<bool>) {
    capture(&app, if area.unwrap_or(true) { Kind::Area } else { Kind::Full });
}

#[tauri::command]
fn get_settings(cur: State<'_, Current>) -> Settings {
    cur.0.lock().unwrap().clone()
}

/// Validate, re-register both shortcuts, save. On a registration failure the previous shortcuts stay.
#[tauri::command]
fn set_settings(app: AppHandle, next: Settings) -> Result<Settings, String> {
    next.validate()?;
    let prev = app.state::<Current>().0.lock().unwrap().clone();
    if let Err(e) = register(&app, &next) {
        let _ = register(&app, &prev);
        return Err(e);
    }
    settings::save(&app, &next)?;
    *app.state::<Current>().0.lock().unwrap() = next.clone();
    update_tray(&app, &next);
    Ok(next)
}

fn parse(s: &str) -> Result<Shortcut, String> {
    Shortcut::from_str(s).map_err(|_| format!("단축키 형식이 올바르지 않습니다: {s}"))
}

/// Unregister ours and register the given pair; a key another app owns is reported by name.
fn register(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    for (label, accel) in [("영역 캡처", &s.area), ("전체 화면 캡처", &s.full)] {
        if accel.is_empty() {
            continue;
        }
        gs.register(parse(accel)?)
            .map_err(|_| format!("{label} 단축키 {}를 등록할 수 없습니다 (다른 앱이 사용 중일 수 있음)", settings::label(accel)))?;
    }
    Ok(())
}

fn update_tray(app: &AppHandle, s: &Settings) {
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.area.set_text(settings::menu_text("영역 캡처", &s.area));
        let _ = items.full.set_text(settings::menu_text("전체 화면 캡처", &s.full));
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(settings::menu_text("SnapPrompt — 영역 캡처", &s.area)));
    }
}

fn on_shortcut(app: &AppHandle, sc: &Shortcut) {
    let s = app.state::<Current>().0.lock().unwrap().clone();
    if parse(&s.area).ok().as_ref() == Some(sc) {
        capture(app, Kind::Area);
    } else if parse(&s.full).ok().as_ref() == Some(sc) {
        capture(app, Kind::Full);
    }
}

fn main() {
    tauri::Builder::default()
        .manage(Pending::default())
        .manage(Area::default())
        .manage(Current::default())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, sc, event| {
                    if event.state() == ShortcutState::Pressed {
                        on_shortcut(app, sc);
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            take_capture,
            capture_now,
            overlay_image,
            overlay_ready,
            overlay_done,
            get_settings,
            set_settings
        ])
        .setup(|app| {
            let handle = app.handle();
            let mut s = settings::load(handle);
            if let Err(e) = register(handle, &s) {
                // another app owns a key: keep running, the tray menu still captures
                eprintln!("global shortcut unavailable: {e}");
                if register(handle, &Settings::default()).is_ok() {
                    s = Settings { monitor: s.monitor, ..Settings::default() };
                }
            }
            *app.state::<Current>().0.lock().unwrap() = s.clone();
            let area = MenuItem::with_id(app, "area", settings::menu_text("영역 캡처", &s.area), true, None::<&str>)?;
            let full = MenuItem::with_id(app, "full", settings::menu_text("전체 화면 캡처", &s.full), true, None::<&str>)?;
            let open = MenuItem::with_id(app, "open", "SnapPrompt 열기", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&area, &full, &open, &quit])?;
            app.manage(TrayItems { area, full });
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().cloned().ok_or("no icon")?)
                .tooltip(settings::menu_text("SnapPrompt — 영역 캡처", &s.area))
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "area" => capture(app, Kind::Area),
                    "full" => capture(app, Kind::Full),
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
            // closing the editor keeps the app in the tray so the shortcuts keep working
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running SnapPrompt");
}
