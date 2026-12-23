//! Capture settings (shortcuts, monitor mode) saved as JSON in the app config folder, plus the
//! small pure helpers the capture code uses (unit-tested below).
use std::str::FromStr;

use crate::lang::tr;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MonitorMode {
    /// the monitor under the mouse cursor
    #[default]
    Cursor,
    /// all monitors stitched into one image (full-screen capture only)
    All,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// accelerator for area capture, e.g. "Ctrl+Shift+Digit2"; "" = none
    pub area: String,
    /// accelerator for full-screen capture; "" = none
    pub full: String,
    /// accelerator that just brings up the editor window (no capture); "" = none
    pub open: String,
    pub monitor: MonitorMode,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            area: "Ctrl+Shift+Digit2".into(),
            full: "Ctrl+Shift+Digit3".into(),
            open: "Ctrl+Shift+Digit1".into(),
            monitor: MonitorMode::Cursor,
        }
    }
}

/// Names of the shortcuts inside the code; `display` gives the text for the user.
pub const OPEN: &str = "open";
pub const AREA: &str = "area";
pub const FULL: &str = "full";

pub fn display(name: &str) -> &'static str {
    match name {
        OPEN => tr("SnapPrompt 열기", "Open SnapPrompt"),
        AREA => tr("영역 캡처", "Capture area"),
        _ => tr("전체 화면 캡처", "Capture full screen"),
    }
}

const MODS: [&str; 4] = ["Ctrl", "Alt", "Shift", "Super"];

impl Settings {
    /// (name, accelerator) for every global shortcut, in tray-menu order.
    pub fn keys(&self) -> [(&'static str, &str); 3] {
        [(OPEN, self.open.as_str()), (AREA, self.area.as_str()), (FULL, self.full.as_str())]
    }

    /// Clear the accelerator of the named shortcut (after it failed to register).
    pub fn clear(&mut self, name: &str) {
        match name {
            OPEN => self.open.clear(),
            AREA => self.area.clear(),
            _ => self.full.clear(),
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        let keys = self.keys();
        for (_, a) in keys {
            if !a.is_empty() && !(valid_accel(a) && tauri_plugin_global_shortcut::Shortcut::from_str(a).is_ok()) {
                return Err(format!("{}: {}", tr("사용할 수 없는 단축키입니다", "This shortcut cannot be used"), label(a)));
            }
        }
        for (i, (n1, a)) in keys.iter().enumerate() {
            if let Some((n2, _)) = keys[i + 1..].iter().find(|(_, b)| !a.is_empty() && a == b) {
                let (n1, n2) = (display(n1), display(n2));
                return Err(tr(
                    &format!("{n1}와(과) {n2} 단축키가 같습니다"),
                    &format!("\"{n1}\" and \"{n2}\" have the same shortcut"),
                )
                .into());
            }
        }
        Ok(())
    }
}

/// Same rules as the editor (src/core/hotkey.ts): modifiers in fixed order, one key, and a
/// Ctrl/Alt/Super modifier unless the key is PrintScreen or F13–F24.
pub fn valid_accel(a: &str) -> bool {
    let parts: Vec<&str> = a.split('+').collect();
    let Some((key, mods)) = parts.split_last() else { return false };
    if key.is_empty() || MODS.contains(key) || a.len() > 40 {
        return false;
    }
    let mut last = None;
    for m in mods {
        let Some(i) = MODS.iter().position(|x| x == m) else { return false };
        if last.is_some_and(|l| i <= l) {
            return false;
        }
        last = Some(i);
    }
    let strong = mods.iter().any(|m| *m != "Shift");
    let lone_ok = *key == "PrintScreen" || matches!(key.strip_prefix('F'), Some(n) if !n.starts_with('0') && n.parse::<u8>().is_ok_and(|n| (13..=24).contains(&n)));
    (strong || lone_ok) && !(mods.contains(&"Ctrl") && mods.contains(&"Alt") && *key == "Delete")
}

/// "Ctrl+Shift+Digit2" → "Ctrl+Shift+2", "Super" → "Win".
pub fn label(a: &str) -> String {
    a.split('+')
        .map(|p| match p {
            "Super" => "Win".to_string(),
            _ => p.strip_prefix("Digit").or_else(|| p.strip_prefix("Key")).unwrap_or(p).to_string(),
        })
        .collect::<Vec<_>>()
        .join("+")
}

pub fn menu_text(name: &str, accel: &str) -> String {
    if accel.is_empty() {
        name.to_string()
    } else {
        format!("{name} ({})", label(accel))
    }
}

/// Bounding box of monitor rects (x, y, w, h) → (min_x, min_y, width, height).
pub fn bounds(rects: &[(i32, i32, u32, u32)]) -> (i32, i32, u32, u32) {
    let min_x = rects.iter().map(|r| r.0).min().unwrap_or(0);
    let min_y = rects.iter().map(|r| r.1).min().unwrap_or(0);
    let max_x = rects.iter().map(|r| r.0 + r.2 as i32).max().unwrap_or(0);
    let max_y = rects.iter().map(|r| r.1 + r.3 as i32).max().unwrap_or(0);
    (min_x, min_y, (max_x - min_x) as u32, (max_y - min_y) as u32)
}

/// Clamp [x, y, w, h] into an image; None if nothing (at least 2×2 px) is left.
pub fn clamp_rect([x, y, w, h]: [u32; 4], iw: u32, ih: u32) -> Option<[u32; 4]> {
    let x0 = x.min(iw);
    let y0 = y.min(ih);
    let x1 = x.saturating_add(w).min(iw);
    let y1 = y.saturating_add(h).min(ih);
    (x1 >= x0 + 2 && y1 >= y0 + 2).then(|| [x0, y0, x1 - x0, y1 - y0])
}

fn path(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("settings.json"))
}

/// Saved settings, or defaults when missing/unreadable/invalid.
pub fn load(app: &AppHandle) -> Settings {
    path(app)
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| serde_json::from_slice::<Settings>(&b).ok())
        .filter(|s| s.validate().is_ok())
        .unwrap_or_default()
}

pub fn save(app: &AppHandle, s: &Settings) -> Result<(), String> {
    let p = path(app).ok_or(tr("설정 폴더를 찾을 수 없습니다", "The settings folder was not found"))?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_vec_pretty(s).map_err(|e| e.to_string())?;
    std::fs::write(p, json).map_err(|e| format!("{}: {e}", tr("설정을 저장하지 못했습니다", "The settings could not be saved")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accelerators() {
        for ok in ["Ctrl+Shift+Digit2", "Alt+KeyS", "Shift+Super+KeyS", "PrintScreen", "F13", "Ctrl+F1", "Shift+PrintScreen"] {
            assert!(valid_accel(ok), "{ok}");
            // and the shortcut plugin can parse it
            assert!(tauri_plugin_global_shortcut::Shortcut::from_str(ok).is_ok(), "parse {ok}");
        }
        for bad in ["", "Ctrl", "Shift+KeyA", "KeyA", "F5", "Shift+Ctrl+KeyA", "Ctrl+Ctrl+KeyA", "Ctrl+Alt+Delete", "Hyper+KeyA"] {
            assert!(!valid_accel(bad), "{bad}");
        }
        assert_eq!(label("Ctrl+Super+Digit2"), "Ctrl+Win+2");
        assert_eq!(label("Alt+KeyS"), "Alt+S");
    }

    #[test]
    fn settings_validate_and_roundtrip() {
        let d = Settings::default();
        assert!(d.validate().is_ok());
        assert!(Settings { full: d.area.clone(), ..d.clone() }.validate().is_err());
        assert_eq!(Settings { open: d.full.clone(), ..d.clone() }.validate().unwrap_err(), "SnapPrompt 열기와(과) 전체 화면 캡처 단축키가 같습니다");
        assert!(Settings { open: String::new(), area: String::new(), ..d.clone() }.validate().is_ok());
        let mut c = d.clone();
        c.clear(OPEN);
        assert_eq!(c.open, "");
        assert_eq!(c.area, d.area);
        // a settings file from before the open shortcut existed gets the default one
        let old: Settings = serde_json::from_str(r#"{"area":"Alt+KeyS","full":"","monitor":"cursor"}"#).unwrap();
        assert_eq!(old.open, "Ctrl+Shift+Digit1");
        assert!(Settings { full: String::new(), ..d.clone() }.validate().is_ok());
        assert!(Settings { area: "Ctrl+Bogus".into(), ..d.clone() }.validate().is_err());
        assert!(!valid_accel("F013"));
        let partial: Settings = serde_json::from_str(r#"{"monitor":"all"}"#).unwrap();
        assert_eq!(partial, Settings { monitor: MonitorMode::All, ..d });
    }

    #[test]
    fn geometry() {
        // 4K on the left at negative x, 1080p on the right, offset vertically
        assert_eq!(bounds(&[(-3840, 0, 3840, 2160), (0, 500, 1920, 1080)]), (-3840, 0, 5760, 2160));
        assert_eq!(clamp_rect([10, 10, 100, 50], 50, 40), Some([10, 10, 40, 30]));
        assert_eq!(clamp_rect([49, 0, 10, 10], 50, 40), None);
        assert_eq!(clamp_rect([0, 0, u32::MAX, u32::MAX], 50, 40), Some([0, 0, 50, 40]));
    }
}
