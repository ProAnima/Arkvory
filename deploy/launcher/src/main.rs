//! The Windows launcher of Arkvory (ADR 0099). It runs as the person who clicked it, never with
//! administrator rights.
//!
//! - `console` (`arkvory.exe`, beside the server's files): opens the console in the browser.
//!   Setup leaves `owner-setup.url` here while no account exists: the console address with the
//!   first owner's one-time code (ADR 0098), readable only by the person who installed (its ACL
//!   names their SID alone). The launcher opens that address once and removes the file; without
//!   the file, or for anyone else, it opens the console. `arkvory.exe help` opens the API and CLI
//!   help page.
//! - `remote` (`arkvory-remote.exe`, beside the command-line client): starts Remote Setup, the
//!   bundled Node.js with `arkvory-remote.mjs`, without a console window.

#![cfg_attr(not(test), windows_subsystem = "windows")]

use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::time::{Duration, SystemTime};

const MODE: &str = env!("ARKVORY_LAUNCHER_MODE");
/// The console of a graphical installation (ADR 0033).
const CONSOLE: &str = "http://127.0.0.1:8080/console/";
/// The file Setup's owner-code step writes (deploy/native/owner-code.ps1).
const SETUP_FILE: &str = "owner-setup.url";
/// A setup code lives a day (ADR 0098); an older file is not worth opening.
const CODE_LIFETIME: Duration = Duration::from_secs(24 * 60 * 60);
/// More than any address `arkvory owner-code` prints.
const LARGEST_FILE: u64 = 1024;

fn main() -> ExitCode {
    let Some(dir) = std::env::current_exe().ok().and_then(|exe| exe.parent().map(Path::to_path_buf)) else {
        return ExitCode::FAILURE;
    };
    let started = match MODE {
        "remote" => remote_setup(&dir),
        _ => {
            let page = std::env::args().nth(1);
            shell::open(&console_address(&dir, page.as_deref(), SystemTime::now()))
        }
    };
    if started { ExitCode::SUCCESS } else { ExitCode::FAILURE }
}

/// What to open: the setup address once, when Setup left a fresh one this person may read;
/// the help page when asked; the console otherwise.
fn console_address(dir: &Path, page: Option<&str>, now: SystemTime) -> String {
    if page == Some("help") {
        return format!("{CONSOLE}#/help");
    }
    let file = dir.join(SETUP_FILE);
    match read_setup_file(&file, now) {
        Some(address) => {
            // One opening: the code must not sit on disk once the browser has it. A file this
            // person may not delete stays; Setup replaces it, and it expires with the code.
            let _ = std::fs::remove_file(&file);
            address
        }
        None => CONSOLE.to_string(),
    }
}

/// The address in the setup file, when the file is there, readable, young and well formed.
fn read_setup_file(file: &Path, now: SystemTime) -> Option<String> {
    let meta = std::fs::metadata(file).ok()?;
    if !meta.is_file() || meta.len() > LARGEST_FILE {
        return None;
    }
    let written = meta.modified().ok()?;
    if now.duration_since(written).is_ok_and(|age| age > CODE_LIFETIME) {
        return None;
    }
    let text = std::fs::read_to_string(file).ok()?;
    setup_address(&text)
}

/// `http(s)://<host>:<port>/console/#/setup/XXXXX-XXXXX-XXXXX-XXXXX` and nothing else: the
/// launcher opens no other address and no program from this file.
fn setup_address(text: &str) -> Option<String> {
    let address = text.trim();
    let rest = address.strip_prefix("http://").or_else(|| address.strip_prefix("https://"))?;
    let (authority, path) = rest.split_once('/')?;
    let host_chars = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']');
    if authority.is_empty() || !authority.chars().all(host_chars) {
        return None;
    }
    let code = path.strip_prefix("console/#/setup/")?;
    setup_code(code).then(|| address.to_string())
}

/// Four groups of five Crockford base32 characters (ADR 0098), in the form the server prints.
fn setup_code(code: &str) -> bool {
    let groups: Vec<&str> = code.split('-').collect();
    groups.len() == 4
        && groups.iter().all(|g| g.len() == 5 && g.chars().all(|c| c.is_ascii_digit() || c.is_ascii_uppercase()))
}

/// Remote Setup of the command-line client: its own Node.js and script, from this folder.
fn remote_setup(dir: &Path) -> bool {
    let node: PathBuf = dir.join("node.exe");
    let wizard = dir.join("arkvory-remote.mjs");
    if !node.is_file() || !wizard.is_file() {
        return false;
    }
    let mut command = std::process::Command::new(node);
    command.arg(wizard).current_dir(dir);
    hide_window(&mut command);
    command.spawn().is_ok()
}

#[cfg(windows)]
fn hide_window(command: &mut std::process::Command) {
    use std::os::windows::process::CommandExt;
    /// CREATE_NO_WINDOW: Remote Setup is a page in the browser, its Node.js needs no console.
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_window(_: &mut std::process::Command) {}

#[cfg(windows)]
mod shell {
    use std::ffi::c_void;

    #[link(name = "shell32")]
    unsafe extern "system" {
        fn ShellExecuteW(
            hwnd: *mut c_void,
            operation: *const u16,
            file: *const u16,
            parameters: *const u16,
            directory: *const u16,
            show: i32,
        ) -> *mut c_void;
    }

    const SW_SHOWNORMAL: i32 = 1;

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /// Opens an http(s) address in the person's default browser.
    pub fn open(address: &str) -> bool {
        if !(address.starts_with("http://") || address.starts_with("https://")) {
            return false;
        }
        let (operation, file) = (wide("open"), wide(address));
        // SAFETY: both strings are NUL-terminated and outlive the call; the other pointers may
        // be null. The result is an error code at or below 32, a handle-like value above it.
        let result = unsafe {
            ShellExecuteW(std::ptr::null_mut(), operation.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL)
        };
        result as usize > 32
    }
}

#[cfg(not(windows))]
mod shell {
    pub fn open(_: &str) -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CODE: &str = "7K2QH-M4X9D-P0RTV-WZ3BN";

    #[test]
    fn only_a_console_setup_address_is_taken_from_the_file() {
        let good = format!("http://127.0.0.1:8080/console/#/setup/{CODE}\r\n");
        assert_eq!(setup_address(&good).as_deref(), Some(good.trim()));
        let tls = format!("https://[::1]:8443/console/#/setup/{CODE}");
        assert_eq!(setup_address(&tls).as_deref(), Some(tls.as_str()));
        for bad in [
            format!("file:///C:/Windows/System32/calc.exe#/setup/{CODE}"),
            format!("http://127.0.0.1:8080/other/#/setup/{CODE}"),
            format!("http://user@evil.example/console/#/setup/{CODE}"),
            format!("http://127.0.0.1:8080/console/#/setup/{CODE}&x=1"),
            "http://127.0.0.1:8080/console/#/setup/7k2qh-m4x9d-p0rtv-wz3bn".into(),
            "http://127.0.0.1:8080/console/#/setup/7K2QH-M4X9D-P0RTV".into(),
            "http://127.0.0.1:8080/console/".into(),
            String::new(),
        ] {
            assert_eq!(setup_address(&bad), None, "{bad}");
        }
    }

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("arkvory-launcher-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn the_setup_address_opens_once_and_the_console_otherwise() {
        let dir = folder("once");
        let now = SystemTime::now();
        assert_eq!(console_address(&dir, None, now), CONSOLE, "without a file: the console");
        let address = format!("http://127.0.0.1:8080/console/#/setup/{CODE}");
        std::fs::write(dir.join(SETUP_FILE), &address).unwrap();
        assert_eq!(console_address(&dir, None, now), address);
        assert!(!dir.join(SETUP_FILE).exists(), "the code is opened once");
        assert_eq!(console_address(&dir, None, now), CONSOLE);
        assert_eq!(console_address(&dir, Some("help"), now), format!("{CONSOLE}#/help"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn an_old_or_odd_file_opens_the_console() {
        let dir = folder("old");
        let address = format!("http://127.0.0.1:8080/console/#/setup/{CODE}");
        std::fs::write(dir.join(SETUP_FILE), &address).unwrap();
        let tomorrow = SystemTime::now() + CODE_LIFETIME + Duration::from_secs(60);
        assert_eq!(console_address(&dir, None, tomorrow), CONSOLE, "an expired code is not opened");
        std::fs::write(dir.join(SETUP_FILE), "x".repeat(2048)).unwrap();
        assert_eq!(console_address(&dir, None, SystemTime::now()), CONSOLE);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
