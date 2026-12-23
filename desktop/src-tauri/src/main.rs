// SnapPrompt desktop shell (Windows first): tray icon + global shortcuts → screen capture → editor.
// The editor itself is the same web build as the site (../../dist). Nothing leaves the device.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod filecopy;
mod lang;
mod settings;

use std::io::Cursor;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use lang::tr;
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
    pos: PhysicalPosition<i32>,
    size: PhysicalSize<u32>,
}

/// One capture at a time (a second key press while capturing or selecting is ignored).
static BUSY: AtomicBool = AtomicBool::new(false);
/// Bumped per capture so a late watchdog never touches a newer overlay.
static GEN: AtomicU64 = AtomicU64::new(0);
fn idle() {
    BUSY.store(false, Ordering::SeqCst);
}
#[derive(Default)]
struct Area(Mutex<Option<AreaSource>>);

/// Settings in effect: a key that could not be registered is "" here (the file keeps the user's choice).
#[derive(Default)]
struct Current(Mutex<Settings>);

struct TrayItems {
    open: MenuItem<Wry>,
    area: MenuItem<Wry>,
    full: MenuItem<Wry>,
    quit: MenuItem<Wry>,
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
        .ok_or_else(|| tr("모니터를 찾을 수 없습니다", "No monitor was found").into())
}

/// Every monitor stitched at its desktop position (physical pixels); gaps stay transparent.
fn capture_all() -> Result<RgbaImage, String> {
    let mut shots = Vec::new();
    for m in xcap::Monitor::all().map_err(|e| e.to_string())? {
        let (x, y) = (m.x().map_err(|e| e.to_string())?, m.y().map_err(|e| e.to_string())?);
        shots.push((x, y, m.capture_image().map_err(|e| e.to_string())?));
    }
    if shots.is_empty() {
        return Err(tr("모니터를 찾을 수 없습니다", "No monitor was found").into());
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
    idle();
}

fn fail(app: &AppHandle, e: String) {
    show_main(app);
    let _ = app.emit_to("main", "capture-error", e);
    idle();
}

/// Overlay gone (done, Alt+F4, crash): drop the frozen screenshot and bring the editor back if it was open.
fn overlay_closed(app: &AppHandle) {
    if let Some(src) = app.state::<Area>().0.lock().unwrap().take() {
        if src.main_was_visible {
            show_main(app);
        }
    }
    idle();
}

/// Hide our window (so it is not in the shot), capture, then either open the area overlay or hand
/// the whole screen to the editor.
fn capture(app: &AppHandle, kind: Kind) {
    if BUSY.swap(true, Ordering::SeqCst) {
        return; // already capturing or selecting
    }
    let gen = GEN.fetch_add(1, Ordering::SeqCst) + 1;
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
            *app.state::<Area>().0.lock().unwrap() =
                Some(AreaSource { image: img, png, main_was_visible: was_visible, pos, size });
            open_overlay(&app, pos, size).map_err(|e| e.to_string())?;
            // the page shows the window once the screenshot is painted; if it never does, give up
            std::thread::sleep(Duration::from_secs(5));
            if GEN.load(Ordering::SeqCst) != gen {
                return Ok(());
            }
            if let Some(w) = app.get_webview_window("overlay") {
                if !w.is_visible().unwrap_or(true) {
                    let _ = w.destroy();
                    return Err(tr("영역 선택 창을 표시하지 못했습니다", "The area selection window could not be shown").into());
                }
            }
            Ok(())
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
        .title(tr("SnapPrompt 영역 선택", "SnapPrompt area selection"))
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

fn only(window: &tauri::Window, label: &str) -> Result<(), String> {
    if window.label() == label {
        Ok(())
    } else {
        Err(tr("허용되지 않은 창입니다", "This window is not allowed to do that").into())
    }
}

#[tauri::command]
fn take_capture(window: tauri::Window, pending: State<'_, Pending>) -> Result<Response, String> {
    only(&window, "main")?;
    pending
        .0
        .lock()
        .unwrap()
        .take()
        .map(Response::new)
        .ok_or_else(|| tr("가져올 캡처가 없습니다", "There is no capture to load").into())
}

#[tauri::command]
fn overlay_image(window: tauri::Window, area: State<'_, Area>) -> Result<Response, String> {
    only(&window, "overlay")?;
    area.0
        .lock()
        .unwrap()
        .as_ref()
        .map(|a| Response::new(a.png.clone()))
        .ok_or_else(|| tr("선택할 캡처가 없습니다", "There is no capture to select from").into())
}

#[tauri::command]
fn overlay_ready(app: AppHandle, window: tauri::Window) -> Result<(), String> {
    only(&window, "overlay")?;
    let geom = app.state::<Area>().0.lock().unwrap().as_ref().map(|a| (a.pos, a.size));
    if let (Some(w), Some((pos, size))) = (app.get_webview_window("overlay"), geom) {
        // again, after any DPI change from moving to another monitor while hidden
        let _ = w.set_position(pos);
        let _ = w.set_size(size);
        let _ = w.show();
        let _ = w.set_focus();
    }
    Ok(())
}

/// `rect` = [x, y, w, h] in screenshot pixels; `None` = cancelled (Esc).
#[tauri::command]
fn overlay_done(app: AppHandle, window: tauri::Window, rect: Option<[u32; 4]>) -> Result<(), String> {
    only(&window, "overlay")?;
    let src = app.state::<Area>().0.lock().unwrap().take();
    if let Some(w) = app.get_webview_window("overlay") {
        let _ = w.destroy();
    }
    let Some(src) = src else {
        fail(&app, tr("선택할 캡처가 없습니다", "There is no capture to select from").into());
        return Ok(());
    };
    match rect.and_then(|r| settings::clamp_rect(r, src.image.width(), src.image.height())) {
        Some([x, y, w, h]) => {
            let part = imageops::crop_imm(&src.image, x, y, w, h).to_image();
            match encode_png(&part) {
                Ok(png) => deliver(&app, png, false),
                Err(e) => fail(&app, e),
            }
        }
        None => {
            if src.main_was_visible {
                show_main(&app);
            }
            idle();
        }
    }
    Ok(())
}

#[tauri::command]
fn capture_now(app: AppHandle, area: Option<bool>) {
    capture(&app, if area.unwrap_or(true) { Kind::Area } else { Kind::Full });
}

/// Annotated PNG (raw request body) → temp file → clipboard as file + path text. Returns the path.
#[tauri::command]
fn copy_png_file(app: AppHandle, window: tauri::Window, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    only(&window, "main")?;
    let tauri::ipc::InvokeBody::Raw(png) = request.body() else {
        return Err(tr("이미지 데이터가 없습니다", "There is no image data").into());
    };
    let dir = app.path().temp_dir().map_err(|e| e.to_string())?.join("SnapPrompt");
    let path = filecopy::save(&dir, png, std::time::SystemTime::now())?;
    filecopy::to_clipboard(&path)?;
    Ok(path.to_string_lossy().into_owned())
}

/// The editor reports its language on every load (it decides: menu choice, else the system language).
#[tauri::command]
fn set_language(app: AppHandle, window: tauri::Window, lang: String, cur: State<'_, Current>) -> Result<(), String> {
    only(&window, "main")?;
    lang::set(&lang);
    let s = cur.0.lock().unwrap().clone();
    update_tray(&app, &s);
    Ok(())
}

#[tauri::command]
fn get_settings(cur: State<'_, Current>) -> Settings {
    cur.0.lock().unwrap().clone()
}

/// Validate, re-register both shortcuts, save. On a registration failure the previous shortcuts stay.
#[tauri::command]
fn set_settings(app: AppHandle, window: tauri::Window, next: Settings) -> Result<Settings, String> {
    only(&window, "main")?;
    next.validate()?;
    let prev = app.state::<Current>().0.lock().unwrap().clone();
    if let Err(e) = register(&app, &next) {
        let _ = register(&app, &prev);
        return Err(e);
    }
    if let Err(e) = settings::save(&app, &next) {
        let _ = register(&app, &prev);
        return Err(e);
    }
    *app.state::<Current>().0.lock().unwrap() = next.clone();
    update_tray(&app, &next);
    Ok(next)
}

fn parse(s: &str) -> Result<Shortcut, String> {
    Shortcut::from_str(s).map_err(|_| format!("{}: {s}", tr("단축키 형식이 올바르지 않습니다", "Invalid shortcut")))
}

/// Unregister ours and register the given pair; a key another app owns is reported by name.
fn register(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let (_, failed) = register_each(app, s);
    match failed.first() {
        None => Ok(()),
        Some(label) => {
            let accel = s.keys().into_iter().find(|(n, _)| n == label).map(|(_, a)| a).unwrap_or_default();
            let (name, key) = (settings::display(label), settings::label(accel));
            Err(tr(
                &format!("{name} 단축키 {key}를 등록할 수 없습니다 (다른 앱이 사용 중일 수 있음)"),
                &format!("The shortcut {key} for \"{name}\" could not be registered (another app may be using it)"),
            )
            .into())
        }
    }
}

/// Register each key on its own: returns the settings that actually work ("" for a key that
/// failed) and the names of the failed ones.
fn register_each(app: &AppHandle, s: &Settings) -> (Settings, Vec<&'static str>) {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut ok = s.clone();
    let mut failed = Vec::new();
    for (label, accel) in s.keys() {
        if accel.is_empty() {
            continue;
        }
        if parse(accel).and_then(|sc| gs.register(sc).map_err(|e| e.to_string())).is_err() {
            failed.push(label);
            ok.clear(label);
        }
    }
    (ok, failed)
}

fn tooltip(area: &str) -> String {
    settings::menu_text(tr("SnapPrompt — 영역 캡처", "SnapPrompt — Capture area"), area)
}

fn update_tray(app: &AppHandle, s: &Settings) {
    if let Some(items) = app.try_state::<TrayItems>() {
        let _ = items.open.set_text(settings::menu_text(settings::display(settings::OPEN), &s.open));
        let _ = items.area.set_text(settings::menu_text(settings::display(settings::AREA), &s.area));
        let _ = items.full.set_text(settings::menu_text(settings::display(settings::FULL), &s.full));
        let _ = items.quit.set_text(tr("종료", "Quit"));
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_tooltip(Some(tooltip(&s.area)));
    }
}

fn on_shortcut(app: &AppHandle, sc: &Shortcut) {
    let s = app.state::<Current>().0.lock().unwrap().clone();
    if parse(&s.open).ok().as_ref() == Some(sc) {
        show_main(app);
    } else if parse(&s.area).ok().as_ref() == Some(sc) {
        capture(app, Kind::Area);
    } else if parse(&s.full).ok().as_ref() == Some(sc) {
        capture(app, Kind::Full);
    }
}

fn main() {
    tauri::Builder::default()
        // must be the first plugin: a second launch (Start menu, Store "Open") focuses the running
        // editor instead of starting another tray icon that would fight over the global shortcuts
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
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
            set_settings,
            set_language,
            copy_png_file
        ])
        .setup(|app| {
            let handle = app.handle();
            // a key another app owns stays off (the tray menu still captures); the file keeps the choice
            let (s, failed) = register_each(handle, &settings::load(handle));
            if !failed.is_empty() {
                eprintln!("global shortcut unavailable: {failed:?}");
            }
            *app.state::<Current>().0.lock().unwrap() = s.clone();
            let area = MenuItem::with_id(app, "area", settings::menu_text(settings::display(settings::AREA), &s.area), true, None::<&str>)?;
            let full = MenuItem::with_id(app, "full", settings::menu_text(settings::display(settings::FULL), &s.full), true, None::<&str>)?;
            let open = MenuItem::with_id(app, "open", settings::menu_text(settings::display(settings::OPEN), &s.open), true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", tr("종료", "Quit"), true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &area, &full, &quit])?;
            app.manage(TrayItems { open, area, full, quit });
            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().cloned().ok_or("no icon")?)
                .tooltip(tooltip(&s.area))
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
            match event {
                WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
                    api.prevent_close();
                    let _ = window.hide();
                }
                WindowEvent::Destroyed if window.label() == "overlay" => overlay_closed(window.app_handle()),
                _ => {}
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running SnapPrompt");
}
