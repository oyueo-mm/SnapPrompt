//! Language of the tray menu and the shell's own messages. The editor decides it and reports it on load
//! (`set_language`); until then it is Korean.
use std::sync::atomic::{AtomicBool, Ordering};

static EN: AtomicBool = AtomicBool::new(false);

pub fn set(lang: &str) {
    EN.store(lang == "en", Ordering::SeqCst);
}

pub fn tr<'a>(ko: &'a str, en: &'a str) -> &'a str {
    if EN.load(Ordering::SeqCst) {
        en
    } else {
        ko
    }
}
