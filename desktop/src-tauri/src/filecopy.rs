//! "파일로 복사": the annotated PNG is saved to a temp folder and put on the clipboard both as a file
//! (paste into Explorer, chat apps, web uploads) and as its path text (paste into a terminal such as
//! Claude Code, which reads an image path). Files older than a day are removed on each copy.

use crate::lang::tr;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const KEEP: Duration = Duration::from_secs(24 * 60 * 60);
const PREFIX: &str = "snapprompt-";

/// `snapprompt-<unix ms>.png` — unique per copy, sortable, no locale-dependent characters.
pub fn file_name(now: SystemTime) -> String {
    let ms = now.duration_since(UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    format!("{PREFIX}{ms}.png")
}

/// Our own old copies in `dir` (other files are never touched).
pub fn stale(dir: &Path, now: SystemTime) -> Vec<PathBuf> {
    let Ok(rd) = fs::read_dir(dir) else { return vec![] };
    rd.flatten()
        .filter(|e| {
            let n = e.file_name().to_string_lossy().into_owned();
            n.starts_with(PREFIX) && n.ends_with(".png")
        })
        .filter(|e| {
            e.metadata()
                .and_then(|m| m.modified())
                .map(|t| now.duration_since(t).unwrap_or_default() > KEEP)
                .unwrap_or(false)
        })
        .map(|e| e.path())
        .collect()
}

/// PNG bytes are checked by signature so nothing else can be written through this command.
pub fn save(dir: &Path, png: &[u8], now: SystemTime) -> Result<PathBuf, String> {
    if !png.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err(tr("PNG 이미지가 아닙니다", "This is not a PNG image").into());
    }
    fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", tr("임시 폴더를 만들 수 없습니다", "Could not create the temporary folder")))?;
    for p in stale(dir, now) {
        let _ = fs::remove_file(p);
    }
    let path = dir.join(file_name(now));
    fs::write(&path, png).map_err(|e| format!("{}: {e}", tr("파일을 저장할 수 없습니다", "Could not save the file")))?;
    Ok(path)
}

#[cfg(windows)]
pub fn to_clipboard(path: &Path) -> Result<(), String> {
    use clipboard_win::{options::NoClear, raw, Clipboard};
    let p = path.to_string_lossy().into_owned();
    let _open = Clipboard::new_attempts(10).map_err(|e| format!("{}: {e}", tr("클립보드를 열 수 없습니다", "Could not open the clipboard")))?;
    raw::empty().map_err(|e| format!("{}: {e}", tr("클립보드를 비울 수 없습니다", "Could not clear the clipboard")))?;
    raw::set_file_list_with(&[p.as_str()], NoClear).map_err(|e| format!("{}: {e}", tr("파일을 클립보드에 넣을 수 없습니다", "Could not put the file on the clipboard")))?;
    raw::set_string_with(&p, NoClear).map_err(|e| format!("{}: {e}", tr("경로를 클립보드에 넣을 수 없습니다", "Could not put the path on the clipboard")))?;
    Ok(())
}

#[cfg(not(windows))]
pub fn to_clipboard(_path: &Path) -> Result<(), String> {
    Err(tr("파일로 복사는 Windows 앱에서만 됩니다", "Copying as a file only works in the Windows app").into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_png_only_and_cleans_old_copies() {
        let dir = std::env::temp_dir().join(format!("sp-filecopy-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let now = SystemTime::now();
        assert!(save(&dir, b"not a png", now).is_err());
        let png = b"\x89PNG\r\n\x1a\nrest";
        let a = save(&dir, png, now).unwrap();
        assert_eq!(fs::read(&a).unwrap(), png);
        assert!(a.file_name().unwrap().to_string_lossy().starts_with("snapprompt-"));
        fs::write(dir.join("keep-me.png"), b"x").unwrap();
        // a day later, our copy is stale and goes; other files stay
        let later = now + KEEP + Duration::from_secs(60);
        assert_eq!(stale(&dir, later), vec![a.clone()]);
        let b = save(&dir, png, later).unwrap();
        assert!(!a.exists() && b.exists() && dir.join("keep-me.png").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}
