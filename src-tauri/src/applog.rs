//! The app's own log, `app.log`, and where `mpv.log` goes.
//!
//! One file for both halves of the app. The frontend's `console.*` arrives
//! through [`append_log`](crate::settings::append_log); the Rust side writes
//! through [`log!`](crate::log). Before this, Rust used `eprintln!`, which in a
//! release build — no console, `windows_subsystem = "windows"` — went nowhere
//! at all, including the lines calibration relies on.
//!
//! Both logs live in `<app data>/logs`, beside the library, not in whatever the
//! current directory happens to be. They used to be opened relative to it, so
//! launching the exe any way but the desktop shortcut wrote them somewhere
//! else, or nowhere if that directory was not writable.
//!
//! Each launch starts fresh and keeps the sessions before it:
//! `app.previous.log` is the last one, then `app.previous-2.log` and so on back
//! to `app.previous-20.log`, and the same for mpv. A number is the same start
//! in both. It used to keep four, and a tester who opened Skrin a few times
//! before sending a report sent everything but the fault (GitHub #86). Bounded
//! all the same, by number and by size: the app is meant to run untended for
//! years, and a log that only ever grows is a slow disk leak.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

/// Subdirectory of app data.
pub const DIR: &str = "logs";
pub const APP_LOG: &str = "app.log";
pub const MPV_LOG: &str = "mpv.log";

/// A session that writes more than this rotates mid-session, so one runaway
/// loop cannot fill the disk before the next launch gets a chance to trim.
const MAX_BYTES: u64 = 8 * 1024 * 1024;

static STATE: OnceLock<Mutex<Option<PathBuf>>> = OnceLock::new();

fn state() -> &'static Mutex<Option<PathBuf>> {
    STATE.get_or_init(|| Mutex::new(None))
}

/// Sessions kept besides the current one.
pub const KEEP_PREVIOUS: usize = 20;

/// The most the earlier sessions of one log take together. The last session
/// is kept whatever its size.
const MAX_KEPT_BYTES: u64 = 40 * 1024 * 1024;

/// `name.log` for this session (0), `name.previous.log` for the last (1),
/// `name.previous-N.log` for older ones.
pub fn session_file(path: &Path, n: usize) -> PathBuf {
    let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    match n {
        0 => path.to_path_buf(),
        1 => path.with_file_name(format!("{stem}.previous.log")),
        _ => path.with_file_name(format!("{stem}.previous-{n}.log")),
    }
}

/// Move `current` in `dir` to `.previous`, and every earlier session back one.
/// Both logs move back together even where only one of them has a session to
/// add: Skrin can start and close without mpv, and the numbers then went apart.
fn rotate(dir: &Path, current: &[&str]) {
    if !current.iter().any(|name| dir.join(name).exists()) {
        return;
    }
    for log in [APP_LOG, MPV_LOG].map(|name| dir.join(name)) {
        let _ = std::fs::remove_file(session_file(&log, KEEP_PREVIOUS));
        for n in (1..KEEP_PREVIOUS).rev() {
            let _ = std::fs::rename(session_file(&log, n), session_file(&log, n + 1));
        }
    }
    for log in current.iter().map(|name| dir.join(name)) {
        let _ = std::fs::rename(&log, session_file(&log, 1));
    }
    for log in [APP_LOG, MPV_LOG].map(|name| dir.join(name)) {
        let mut kept = 0;
        for n in 1..=KEEP_PREVIOUS {
            let file = session_file(&log, n);
            let Ok(size) = std::fs::metadata(&file).map(|m| m.len()) else { continue };
            kept += size;
            if n > 1 && kept > MAX_KEPT_BYTES {
                let _ = std::fs::remove_file(&file);
            }
        }
    }
}

/// Start a fresh session of both logs in `dir`. Called once, at startup,
/// before mpv exists — so `mpv.log` is rotated here too rather than being left
/// for mpv to append to or overwrite as its build happens to do.
pub fn init(dir: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    rotate(dir, &[APP_LOG, MPV_LOG]);
    *state().lock().unwrap_or_else(|e| e.into_inner()) = Some(dir.join(APP_LOG));
    Ok(())
}

fn stamp() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// The last line of a log that got too long in the middle of a session. The
/// session did not end there (report.rs).
pub(crate) const GOES_ON: &str = "--- this session goes on in the next newer log ---";

/// Append one line. Never fails the caller: a log that cannot be written must
/// not take down whatever was trying to report something.
pub fn write(level: &str, message: &str) {
    let message = hide_keys(message);
    let line = format!("[{}][{}] {}\n", stamp(), level.to_uppercase(), message);

    // Still printed in development, where there is a console to read it in.
    #[cfg(debug_assertions)]
    eprint!("{line}");

    let guard = state().lock().unwrap_or_else(|e| e.into_inner());
    let Some(path) = guard.as_ref() else { return };

    if std::fs::metadata(path).is_ok_and(|m| m.len() > MAX_BYTES) {
        if let Some(dir) = path.parent() {
            let say = |words: &str| {
                if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
                    let _ = writeln!(file, "[{}][RUST] {words}", stamp());
                }
            };
            say(GOES_ON);
            rotate(dir, &[APP_LOG]);
            say(&format!("--- Skrin {} started earlier; its log goes on here ---", env!("CARGO_PKG_VERSION")));
        }
    }
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(line.as_bytes());
    }
}

/// Query parameters that carry a key. A failed request's error names its whole
/// URL, TMDB's and OMDb's keys included, and the log goes into Send a report's
/// zip — attached to a public issue.
const KEY_PARAMS: [&str; 4] = ["api_key=", "apikey=", "access_token=", "token="];

/// `message` with the value of every key parameter replaced by `…`, in any
/// case — `API_KEY=` too (0.13.1 review) — as devlog.ts hides them on its side.
fn hide_keys(message: &str) -> std::borrow::Cow<'_, str> {
    // ASCII lowercasing keeps every byte where it was, so positions found in
    // `lower` cut `message` in the same places.
    let lower = message.to_ascii_lowercase();
    if !KEY_PARAMS.iter().any(|p| lower.contains(p)) {
        return std::borrow::Cow::Borrowed(message);
    }
    let mut out = String::with_capacity(message.len());
    let mut from = 0;
    while let Some((at, param)) = KEY_PARAMS
        .iter()
        .filter_map(|p| lower[from..].find(p).map(|i| (from + i, *p)))
        .min_by_key(|(i, _)| *i)
    {
        let value = at + param.len();
        out.push_str(&message[from..value]);
        out.push('…');
        from = message[value..]
            .find(|c: char| matches!(c, '&' | ')' | '"' | '\'' | '#') || c.is_whitespace())
            .map_or(message.len(), |i| value + i);
    }
    out.push_str(&message[from..]);
    std::borrow::Cow::Owned(out)
}

/// What a panic says, as one paragraph for the log. Split from the hook so the
/// wording can be tested without panicking.
fn describe_panic(message: &str, thread: &str, location: Option<(&str, u32)>) -> String {
    let at = match location {
        Some((file, line)) => format!("{file}:{line}"),
        None => "an unknown place".to_string(),
    };
    format!("panic in thread '{thread}' at {at}: {message}")
}

/// Send every panic to `app.log` before anything else happens to it.
///
/// A release build has no console, so the default hook's message goes nowhere,
/// and a panic on a background thread, in the scanner or the detector, ends
/// that work with no trace at all. Now it leaves a line with where it happened
/// and a backtrace, which is what a bug report needs. The earlier hook still
/// runs afterwards, so a development console shows it as before.
pub fn install_panic_hook() {
    let earlier = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let payload = info.payload();
        let message = payload
            .downcast_ref::<&str>()
            .map(|s| s.to_string())
            .or_else(|| payload.downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "(no message)".to_string());
        let thread = std::thread::current();
        let line = describe_panic(
            &message,
            thread.name().unwrap_or("unnamed"),
            info.location().map(|l| (l.file(), l.line())),
        );
        let backtrace = std::backtrace::Backtrace::force_capture();
        write("error", &format!("{line}
{backtrace}"));
        earlier(info);
    }));
}

/// Libraries report through the `log` crate, which nothing here listened to.
/// The libmpv plugin's "could not get the window, skipping embedding" went
/// nowhere, and on Linux mpv silently opened a window of its own. Their
/// warnings and errors now come here, named by where they came from; their
/// info and debug lines stay out, as noise.
struct Forward;

impl log::Log for Forward {
    fn enabled(&self, metadata: &log::Metadata) -> bool {
        metadata.level() <= log::Level::Warn
    }

    fn log(&self, record: &log::Record) {
        if self.enabled(record.metadata()) {
            write(record.level().as_str(), &format!("{}: {}", record.target(), record.args()));
        }
    }

    fn flush(&self) {}
}

/// Start forwarding libraries' warnings and errors (see [`Forward`]). Once.
pub fn forward_library_logs() {
    static FORWARD: Forward = Forward;
    if log::set_logger(&FORWARD).is_ok() {
        log::set_max_level(log::LevelFilter::Warn);
    }
}

/// `Say.kt`'s way into `app.log`: what Android's side of Skrin, the player
/// above all, used to tell only Android's own log.
#[cfg(target_os = "android")]
#[no_mangle]
pub extern "system" fn Java_com_kinema_app_Say_write(
    mut env: jni::JNIEnv,
    _class: jni::objects::JClass,
    level: jni::objects::JString,
    what: jni::objects::JString,
) {
    if let (Ok(level), Ok(what)) = (env.get_string(&level).map(String::from), env.get_string(&what).map(String::from)) {
        write(&level, &what);
    }
}

/// `log!("skiptro: …")` — the Rust side's way into `app.log`.
#[macro_export]
macro_rules! log {
    ($($arg:tt)*) => {
        $crate::applog::write("rust", &format!($($arg)*))
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The log's state is one global, so the tests that start a session must
    /// not overlap.
    static SESSION: Mutex<()> = Mutex::new(());

    fn fresh(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pn-applog-{name}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn a_new_session_moves_the_last_one_to_previous() {
        let dir = fresh("rotate");
        std::fs::write(dir.join(APP_LOG), "session 2").unwrap();
        std::fs::write(dir.join("app.previous.log"), "session 1").unwrap();
        std::fs::write(dir.join(MPV_LOG), "mpv 2").unwrap();

        rotate(&dir, &[APP_LOG, MPV_LOG]);

        assert!(!dir.join(APP_LOG).exists());
        assert_eq!(std::fs::read_to_string(dir.join("app.previous.log")).unwrap(), "session 2");
        assert_eq!(std::fs::read_to_string(dir.join("mpv.previous.log")).unwrap(), "mpv 2");
    }

    /// The bug this module exists for: a Rust-side line must end up in the
    /// file, not on a console that a release build does not have.
    #[test]
    fn a_rust_line_reaches_the_file() {
        let _session = SESSION.lock().unwrap_or_else(|e| e.into_inner());
        let dir = fresh("write");
        init(&dir).unwrap();
        crate::log!("skiptro: confidence {:.2} for {}", 0.61, "x.mkv");
        let written = std::fs::read_to_string(dir.join(APP_LOG)).unwrap();
        assert!(
            written.contains("[RUST] skiptro: confidence 0.61 for x.mkv"),
            "got {written}"
        );
    }

    #[test]
    fn keys_in_a_url_are_hidden() {
        assert_eq!(
            hide_keys("error sending request for url (https://api.themoviedb.org/3/x?api_key=abc123&query=a)"),
            "error sending request for url (https://api.themoviedb.org/3/x?api_key=…&query=a)"
        );
        assert_eq!(hide_keys("https://www.omdbapi.com/?apikey=k1 and ?api_key=k2"), "https://www.omdbapi.com/?apikey=… and ?api_key=…");
        assert_eq!(hide_keys("nothing here"), "nothing here");
        assert_eq!(hide_keys("?API_KEY=k1&ApiKey=k2 'access_token=t1' x"), "?API_KEY=…&ApiKey=… 'access_token=…' x");
    }

    #[test]
    fn rotating_a_log_that_is_not_there_is_harmless() {
        let dir = fresh("absent");
        rotate(&dir, &[APP_LOG]);
        assert!(!dir.join("app.previous.log").exists());
    }

    #[test]
    fn the_previous_name_is_derived_from_the_log() {
        assert_eq!(session_file(Path::new(r"C:\x\mpv.log"), 1), PathBuf::from(r"C:\x\mpv.previous.log"));
        assert_eq!(
            session_file(Path::new(r"C:\x\mpv.log"), 3),
            PathBuf::from(r"C:\x\mpv.previous-3.log")
        );
    }

    #[test]
    fn sessions_past_the_limit_are_dropped() {
        let dir = fresh("many");
        let log = dir.join(APP_LOG);
        for session in 1..=KEEP_PREVIOUS + 2 {
            std::fs::write(&log, format!("session {session}")).unwrap();
            rotate(&dir, &[APP_LOG, MPV_LOG]);
        }
        let read = |n: usize| std::fs::read_to_string(session_file(&log, n)).ok();
        assert_eq!(read(1), Some(format!("session {}", KEEP_PREVIOUS + 2)));
        assert_eq!(read(KEEP_PREVIOUS).as_deref(), Some("session 3"));
        assert_eq!(std::fs::read_dir(&dir).unwrap().count(), KEEP_PREVIOUS);
    }

    /// A start with no player in it used to shift only one of the two, and a
    /// report then paired a film's log with another evening's.
    #[test]
    fn a_number_is_the_same_start_in_both_logs() {
        let dir = fresh("pairs");
        for (app, mpv) in [("one", Some("film one")), ("two", None), ("three", Some("film three"))] {
            std::fs::write(dir.join(APP_LOG), app).unwrap();
            if let Some(mpv) = mpv {
                std::fs::write(dir.join(MPV_LOG), mpv).unwrap();
            }
            rotate(&dir, &[APP_LOG, MPV_LOG]);
        }
        let read = |name: &str, n| std::fs::read_to_string(session_file(&dir.join(name), n)).ok();
        assert_eq!((read(APP_LOG, 1).as_deref(), read(MPV_LOG, 1).as_deref()), (Some("three"), Some("film three")));
        assert_eq!((read(APP_LOG, 2).as_deref(), read(MPV_LOG, 2)), (Some("two"), None));
        assert_eq!((read(APP_LOG, 3).as_deref(), read(MPV_LOG, 3).as_deref()), (Some("one"), Some("film one")));
    }

    #[test]
    fn large_sessions_make_the_oldest_go_first() {
        let dir = fresh("large");
        let log = dir.join(APP_LOG);
        for n in 1..=3 {
            // Sparse: a length, not that many bytes on the disk.
            std::fs::File::create(session_file(&log, n)).unwrap().set_len(MAX_KEPT_BYTES / 2 - 10).unwrap();
        }
        std::fs::write(&log, "now").unwrap();
        rotate(&dir, &[APP_LOG]);
        assert!(session_file(&log, 3).exists());
        assert!(!session_file(&log, 4).exists());
    }

    #[test]
    fn a_panic_says_where_and_in_which_thread() {
        assert_eq!(
            describe_panic("index out of bounds", "scan", Some(("src/scanner.rs", 42))),
            "panic in thread 'scan' at src/scanner.rs:42: index out of bounds"
        );
        assert!(describe_panic("x", "main", None).contains("an unknown place"));
    }

    /// The reason the hook exists: a panic on a background thread, in a build
    /// with no console, must still end up in the file.
    #[test]
    fn a_panic_on_another_thread_reaches_the_file() {
        let _session = SESSION.lock().unwrap_or_else(|e| e.into_inner());
        let dir = fresh("panic");
        init(&dir).unwrap();
        install_panic_hook();
        let _ = std::thread::Builder::new()
            .name("test-worker".into())
            .spawn(|| panic!("the scanner fell over"))
            .unwrap()
            .join();
        let written = std::fs::read_to_string(dir.join(APP_LOG)).unwrap();
        assert!(
            written.contains("panic in thread 'test-worker'")
                && written.contains("the scanner fell over"),
            "got {written}"
        );
    }
}
