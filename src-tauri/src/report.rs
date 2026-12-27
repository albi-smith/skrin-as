//! Send a report: every session's logs and the equipment check, packed into
//! one zip for a bug report (Settings → Developer tools, and the crash screen).
//!
//! Skrin sends nothing itself. On a computer the zip goes to the Downloads
//! folder and Skrin says where; the file manager and the bug-report form open
//! only when the user presses for them, so neither covers the note saying which
//! file to attach (owner, 2026-10-24: the form opening at once hid it). On
//! a TV a phone fetches it (`serve.rs`); on other Android devices it goes to
//! the system's share sheet.
//!
//! It is made so that nothing has to be explained to whoever sends it (owner,
//! 2026-12-27): all sessions kept are in it, so it does not matter that Skrin
//! was started again since; and films, folders, servers, accounts and addresses
//! are replaced by stand-ins (`hide.rs`), so it can go on a public issue. The
//! logs on the disk stay as they are. `summary.txt` says first which session
//! ended without closing and what its last errors were.
//!
//! The zip is written here rather than with a crate: the format is frozen,
//! deflate and CRC-32 are already in the build (`flate2`), and one less
//! dependency is one less thing to break by itself.

mod hide;
pub mod serve;

use crate::util::{now_secs, to_string_err};
use serde::Serialize;
use std::io::Write;
use std::path::Path;
use hide::Hider;
use tauri::Manager;

/// What was packed and where, for Settings to say.
#[derive(Debug, Serialize)]
pub struct Report {
    pub path: String,
    pub files: Vec<String>,
}

/// The most log text one report reads, newest session first. Text this
/// repetitive packs to about a tenth, so the zip stays under the 25 MB a GitHub
/// issue takes.
const MAX_ALL: usize = 96 * 1024 * 1024;

/// Said first where the library could not be asked for its names.
const UNKNOWN_NAMES: &str = "The library could not be read, so a film's title in the middle of a sentence may still be readable here.\n";

/// Pack the report and save it. Showing it is `show_report`'s, on a press.
#[tauri::command]
pub async fn make_report(app: tauri::AppHandle) -> Result<Report, String> {
    crate::jobs::off_main(move || {
        let data = crate::data_dir(&app)?;
        let equipment = crate::equipment::latest_or_check(&app)
            .map(|view| equipment_text(&view))
            .unwrap_or_else(|e| format!("The equipment check failed: {e}\n"));
        let mut hider = Hider::new(app.path().home_dir().ok().as_deref(), Some(&data));
        // On a connection of its own: the page goes on meanwhile. Without the
        // library's names the report is still made; paths and addresses are
        // hidden by how they look.
        let known = match crate::db::open_secondary(&data.join("library.db")) {
            Ok(conn) => know_the_library(&mut hider, &conn),
            Err(e) => {
                crate::log!("report: the library's names could not be read: {e}");
                false
            }
        };
        let now = now_secs();
        let about = format!(
            "Skrin {} on {} {}, packed {} UTC\n{}",
            app.package_info().version,
            std::env::consts::OS,
            std::env::consts::ARCH,
            readable(now),
            if known { "" } else { UNKNOWN_NAMES }
        );
        let (zip, files) = pack(&data.join(crate::applog::DIR), &mut hider, &about, &equipment, now).map_err(to_string_err)?;

        let folder = report_folder(&app, &data)?;
        let path = folder.join(format!("skrin-report-{}.zip", stamp(now)));
        // Beside it first: a full disk or a pulled drive leaves no half zip
        // under the name the screen gives.
        let part = path.with_extension("zip.part");
        std::fs::write(&part, zip)
            .and_then(|()| std::fs::rename(&part, &path))
            .map_err(|e| {
                let _ = std::fs::remove_file(&part);
                to_string_err(e)
            })?;
        crate::log!("report: saved {} ({} files)", path.display(), files.len());
        Ok(Report { path: path.to_string_lossy().into_owned(), files })
    })
    .await
}

/// Downloads on a computer. On Android a folder of Skrin's own, emptied each
/// time, for the share sheet to take it from.
fn report_folder(app: &tauri::AppHandle, data: &Path) -> Result<std::path::PathBuf, String> {
    if cfg!(target_os = "android") {
        let folder = app.path().app_cache_dir().map_err(to_string_err)?.join("report");
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).map_err(to_string_err)?;
        return Ok(folder);
    }
    Ok(app.path().download_dir().ok().filter(|d| d.is_dir()).unwrap_or_else(|| data.to_path_buf()))
}

/// What the library can say about names: folders, files, films, shows,
/// episodes, playlists, people's profiles and the servers signed in to.
/// False when some of it could not be read.
fn know_the_library(hider: &mut Hider, conn: &rusqlite::Connection) -> bool {
    let whole = std::cell::Cell::new(true);
    let all = |sql: &str, each: &mut dyn FnMut(String)| {
        let mut read = || -> rusqlite::Result<()> {
            let mut stmt = conn.prepare(sql)?;
            let mut rows = stmt.query([])?;
            while let Some(row) = rows.next()? {
                if let Some(text) = row.get::<_, Option<String>>(0)? {
                    each(text);
                }
            }
            Ok(())
        };
        if let Err(e) = read() {
            whole.set(false);
            crate::log!("report: names not read ({sql}): {e}");
        }
    };
    all("SELECT path FROM library_roots UNION SELECT parent_dir FROM media_files UNION SELECT path FROM media_files", &mut |p| {
        hider.know_path(&p)
    });
    for sql in [
        "SELECT title FROM titles UNION SELECT english_title FROM titles",
        "SELECT name FROM episodes",
        "SELECT parsed_title FROM media_files UNION SELECT file_name FROM media_files",
        "SELECT name FROM playlists /* every profile: a report hides them all */",
    ] {
        all(sql, &mut |t| hider.know_title(&t));
    }
    all("SELECT name FROM profiles", &mut |n| hider.know_word(&n, "person"));
    for (server, user) in crate::share_logins::servers_and_users(conn) {
        hider.know_word(&server, "server");
        hider.know_word(&user, "person");
    }
    whole.get()
}

/// The zip and what is in it: the summary, then each session, newest first.
/// One log at a time, so a TV with little memory never holds them all.
fn pack(logs: &Path, hider: &mut Hider, about: &str, equipment: &str, now: i64) -> std::io::Result<(Vec<u8>, Vec<String>)> {
    let mut zip = Zip::new(now);
    let mut summary = format!(
        "{about}Names of films, folders, servers and people are replaced by stand-ins, the same one for the same thing in every file here.\n\
         Times are UTC. A session's app log and mpv log have the same number.\n"
    );
    // All of them read for names first: a drive that refused the sign-in is
    // named in the logs alone, perhaps in the oldest.
    let mut to_read = MAX_ALL;
    for n in 0..=crate::applog::KEEP_PREVIOUS {
        for name in [crate::applog::APP_LOG, crate::applog::MPV_LOG] {
            let Ok(bytes) = std::fs::read(crate::applog::session_file(&logs.join(name), n)) else { continue };
            let size = bytes.len().min(MAX_LOG);
            if size <= to_read {
                to_read -= size;
                hider.learn(&String::from_utf8_lossy(&both_ends(&bytes)));
            }
        }
    }
    let mut left = MAX_ALL;
    for n in 0..=crate::applog::KEEP_PREVIOUS {
        for name in [crate::applog::APP_LOG, crate::applog::MPV_LOG] {
            let path = crate::applog::session_file(&logs.join(name), n);
            let Ok(bytes) = std::fs::read(&path) else { continue };
            let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
            if bytes.len().min(MAX_LOG) > left {
                summary.push_str(&format!("\n{name}: left out, the report was full\n"));
                continue;
            }
            left -= bytes.len().min(MAX_LOG);
            let text = hidden_log(&bytes, hider);
            if name.starts_with("app.") {
                summary.push_str(&session_summary(&name, &text, n == 0));
            } else {
                let errors = text.lines().filter(|l| l.contains("][e][") || l.contains("][f]["));
                push_last(&mut summary, &format!("  {name}, the player's errors"), errors, 4);
            }
            zip.add(&name, text.as_bytes())?;
        }
    }
    zip.add("equipment.txt", hidden_log(equipment.as_bytes(), hider).as_bytes())?;
    zip.add("summary.txt", summary.as_bytes())?;
    let files = zip.names();
    Ok((zip.finish(), files))
}

/// A log as it goes into the report: its ends, with names hidden and
/// `app.log`'s times as a date and a clock.
fn hidden_log(bytes: &[u8], hider: &mut Hider) -> String {
    let bytes = both_ends(bytes);
    let mut out = String::with_capacity(bytes.len());
    for line in String::from_utf8_lossy(&bytes).lines() {
        let timed = line.strip_prefix('[').and_then(|l| l.split_once("][")).and_then(|(at, rest)| {
            (at.len() == 10).then(|| at.parse::<i64>().ok()).flatten().map(|at| (at, rest))
        });
        match timed {
            Some((at, rest)) => out.push_str(&format!("[{}][{}", readable(at), hider.line(rest))),
            None => out.push_str(&hider.line(line)),
        }
        out.push('\n');
    }
    out
}

/// Whether a version ends its log with [`crate::CLOSED`]: 0.28.0 is the first.
fn says_when_closed(version: &str) -> bool {
    let mut parts = version.split('.').map(|p| p.parse::<u32>().unwrap_or(0));
    (parts.next().unwrap_or(0), parts.next().unwrap_or(0)) >= (0, 28)
}

/// What one session came to, for whoever opens the report first.
fn session_summary(name: &str, text: &str, running: bool) -> String {
    let time = |line: &str| line.strip_prefix('[').and_then(|l| l.get(..19)).unwrap_or("?").to_string();
    let timed = |line: &&str| line.starts_with("[20");
    let first = text.lines().find(timed).map_or("?".into(), time);
    let last = text.lines().rev().find(timed).map_or("?".into(), time);
    let version = text
        .lines()
        .find_map(|l| l.split_once("--- Skrin ").or(l.split_once("--- Kinema "))?.1.split_once(" started"))
        .map_or("?", |v| v.0);
    let end = if running {
        "still running"
    } else if text.contains(crate::CLOSED) {
        "closed as it should"
    } else if text.contains(crate::applog::GOES_ON) {
        "goes on in the next newer log"
    } else if !says_when_closed(version) {
        "end not known (this version did not write it down)"
    } else if cfg!(target_os = "android") {
        "ended by Android or by a fault (the next session's log says what Android remembers)"
    } else {
        "ENDED WITHOUT CLOSING: a crash, a forced stop or a power cut"
    };
    let errors = || text.lines().filter(|l| l.contains("][ERROR]"));
    let warnings = text.lines().filter(|l| l.contains("][WARN]")).count();
    let mut out = format!("\n{name}: {first} to {last}, Skrin {version}, {end}; {} errors, {warnings} warnings\n", errors().count());
    push_last(&mut out, "  Shown to the person", text.lines().filter(|l| l.contains(SHOWN)), 8);
    push_last(&mut out, "  Errors", errors(), 4);
    out
}

/// What the interface writes when it shows words about something that went wrong (errors.ts).
const SHOWN: &str = "shown to the user: ";

/// The last few of `lines` under `heading`, each said once: one missing
/// picture can fail fifty times and push the real fault out.
fn push_last<'a>(out: &mut String, heading: &str, lines: impl DoubleEndedIterator<Item = &'a str>, most: usize) {
    // Without its time, which is what stands in the first brackets of either log.
    let words = |l: &'a str| l.split_once(']').map_or(l, |x| x.1);
    let mut kept: Vec<&str> = Vec::new();
    for line in lines.rev() {
        if kept.len() == most {
            break;
        }
        if !kept.iter().any(|k| words(k) == words(line)) {
            kept.push(line);
        }
    }
    if kept.is_empty() {
        return;
    }
    out.push_str(&format!("{heading}:\n"));
    for line in kept.iter().rev() {
        out.push_str(&format!("    {}\n", line.chars().take(300).collect::<String>()));
    }
}

/// `path`, if `make_report` named it and it is there.
fn saved_report(path: &str) -> Result<&Path, String> {
    let path = Path::new(path);
    let named = path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.starts_with("skrin-report-") && n.ends_with(".zip"));
    if !named || !path.is_file() {
        return Err(format!("not a saved report: {}", path.display()));
    }
    Ok(path)
}

/// Show a saved report in the file manager — only a file `make_report` named.
#[tauri::command]
pub fn show_report(app: tauri::AppHandle, path: String) -> Result<(), String> {
    let path = saved_report(&path)?;
    // A self-test runs beside someone using the PC: no file manager over
    // their work. The log line is the proof it would have shown.
    if crate::selftest::plan_path().is_some() {
        crate::log!("report: would show {}", path.display());
        return Ok(());
    }
    show(&app, path);
    Ok(())
}

/// Select the file in the file manager; failing that, open its folder.
fn show(app: &tauri::AppHandle, path: &Path) {
    use tauri_plugin_opener::OpenerExt;
    if let Err(e) = app.opener().reveal_item_in_dir(path) {
        crate::log!("report: could not select the file ({e}); opening its folder");
        if let Some(dir) = path.parent() {
            let _ = app.opener().open_path(dir.to_string_lossy(), None::<&str>);
        }
    }
}

fn equipment_text(view: &crate::equipment::EquipmentView) -> String {
    let mut text = String::new();
    for line in crate::equipment::summary(view) {
        text.push_str(&line);
        text.push('\n');
    }
    text.push('\n');
    text.push_str(&serde_json::to_string_pretty(view).unwrap_or_default());
    text.push('\n');
    text
}

/// `2026-10-23 14:05:09`, in UTC.
fn readable(secs: i64) -> String {
    let (y, m, d) = civil(secs.div_euclid(86_400));
    let s = secs.rem_euclid(86_400);
    format!("{y:04}-{m:02}-{d:02} {:02}:{:02}:{:02}", s / 3600, s % 3600 / 60, s % 60)
}

/// `2026-10-23-1405`, in UTC, for the file name.
fn stamp(secs: i64) -> String {
    let (y, m, d) = civil(secs.div_euclid(86_400));
    let in_day = secs.rem_euclid(86_400);
    format!("{y:04}-{m:02}-{d:02}-{:02}{:02}", in_day / 3600, in_day % 3600 / 60)
}

/// Days since 1970-01-01 → (year, month, day). Howard Hinnant's algorithm.
pub(crate) fn civil(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

/// The most of one log a report carries. app.log rotates at 8 MB (applog.rs),
/// but mpv writes its own log and only a launch starts it afresh: a long
/// session's can be far larger.
const MAX_LOG: usize = 16 * 1024 * 1024;
/// Of that, how much from the beginning, where the versions and the graphics card are.
const MAX_START: usize = 2 * 1024 * 1024;

/// `bytes`, or its beginning and its end with a line saying what was left out.
fn both_ends(bytes: &[u8]) -> std::borrow::Cow<'_, [u8]> {
    if bytes.len() <= MAX_LOG {
        return bytes.into();
    }
    let cut = bytes.len() - MAX_LOG;
    let mut out = bytes[..MAX_START].to_vec();
    out.extend_from_slice(format!("\n[{cut} bytes of this log are left out here]\n").as_bytes());
    out.extend_from_slice(&bytes[MAX_START + cut..]);
    out.into()
}

/// A zip being written, each file deflated, with UTF-8 names. No zip64: the
/// logs are cut to [`MAX_LOG`] and [`MAX_ALL`], far under its 4 GB limit.
struct Zip {
    time: u16,
    date: u16,
    out: Vec<u8>,
    central: Vec<u8>,
    names: Vec<String>,
}

impl Zip {
    fn new(secs: i64) -> Self {
        let (time, date) = dos_time(secs);
        Zip { time, date, out: Vec::new(), central: Vec::new(), names: Vec::new() }
    }

    fn names(&self) -> Vec<String> {
        self.names.clone()
    }

    fn add(&mut self, name: &str, data: &[u8]) -> std::io::Result<()> {
        let mut deflate = flate2::write::DeflateEncoder::new(Vec::new(), flate2::Compression::default());
        let packed = deflate.write_all(data).and_then(|()| deflate.finish())?;
        let mut crc = flate2::Crc::new();
        crc.update(data);
        let offset = self.out.len() as u32;
        let (time, date) = (self.time, self.date);
        let fields = |v: &mut Vec<u8>| {
            v.extend_from_slice(&20u16.to_le_bytes()); // version needed: 2.0
            v.extend_from_slice(&0x0800u16.to_le_bytes()); // UTF-8 names
            v.extend_from_slice(&8u16.to_le_bytes()); // deflate
            v.extend_from_slice(&time.to_le_bytes());
            v.extend_from_slice(&date.to_le_bytes());
            v.extend_from_slice(&crc.sum().to_le_bytes());
            v.extend_from_slice(&(packed.len() as u32).to_le_bytes());
            v.extend_from_slice(&(data.len() as u32).to_le_bytes());
            v.extend_from_slice(&(name.len() as u16).to_le_bytes());
            v.extend_from_slice(&0u16.to_le_bytes()); // extra field
        };
        self.out.extend_from_slice(&0x0403_4b50u32.to_le_bytes());
        fields(&mut self.out);
        self.out.extend_from_slice(name.as_bytes());
        self.out.extend_from_slice(&packed);

        let central = &mut self.central;
        central.extend_from_slice(&0x0201_4b50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes()); // made by: 2.0
        fields(central);
        central.extend_from_slice(&[0; 6]); // comment length, disk, internal attributes
        central.extend_from_slice(&0u32.to_le_bytes()); // external attributes
        central.extend_from_slice(&offset.to_le_bytes());
        central.extend_from_slice(name.as_bytes());
        self.names.push(name.to_string());
        Ok(())
    }

    fn finish(mut self) -> Vec<u8> {
        let central_at = self.out.len() as u32;
        let count = (self.names.len() as u16).to_le_bytes();
        let out = &mut self.out;
        out.extend_from_slice(&self.central);
        out.extend_from_slice(&0x0605_4b50u32.to_le_bytes());
        out.extend_from_slice(&[0; 4]); // this disk, the disk with the directory
        out.extend_from_slice(&count);
        out.extend_from_slice(&count);
        out.extend_from_slice(&(self.central.len() as u32).to_le_bytes());
        out.extend_from_slice(&central_at.to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes()); // comment
        self.out
    }
}

/// MS-DOS time and date, as zip keeps them (UTC here; two-second steps).
fn dos_time(secs: i64) -> (u16, u16) {
    let (y, m, d) = civil(secs.div_euclid(86_400));
    let s = secs.rem_euclid(86_400);
    let time = (((s / 3600) << 11) | ((s % 3600 / 60) << 5) | ((s % 60) / 2)) as u16;
    let date = ((((y - 1980).max(0) << 9) as u32) | (m << 5) | d) as u16;
    (time, date)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_log_past_the_limit_keeps_both_ends_and_says_so() {
        assert_eq!(&both_ends(b"short")[..], b"short");
        let mut big = b"the start".to_vec();
        big.resize(MAX_LOG, b'a');
        big.extend_from_slice(b"the end");
        let kept = both_ends(&big);
        assert!(kept.starts_with(b"the start") && kept.ends_with(b"the end"));
        let said = b"\n[7 bytes of this log are left out here]\n";
        assert_eq!(&kept[MAX_START..MAX_START + said.len()], said);
        assert_eq!(kept.len(), MAX_LOG + said.len());
    }

    fn logs(name: &str, files: &[(&str, &str)]) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("pn-report-{name}"));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        for (name, text) in files {
            std::fs::write(dir.join(name), text).unwrap();
        }
        dir
    }

    fn unpacked(zip: &[u8]) -> Vec<(String, String)> {
        let mut found = Vec::new();
        let mut at = 0;
        while zip[at..at + 4] == 0x0403_4b50u32.to_le_bytes() {
            let packed = u32::from_le_bytes(zip[at + 18..at + 22].try_into().unwrap()) as usize;
            let name = u16::from_le_bytes(zip[at + 26..at + 28].try_into().unwrap()) as usize;
            let data = at + 30 + name;
            let mut text = String::new();
            std::io::Read::read_to_string(&mut flate2::read::DeflateDecoder::new(&zip[data..data + packed]), &mut text).unwrap();
            found.push((String::from_utf8(zip[at + 30..data].to_vec()).unwrap(), text));
            at = data + packed;
        }
        found
    }

    /// The reason for all this: the fault was three starts ago, and nobody has to say so.
    #[test]
    fn a_fault_from_an_earlier_start_is_in_the_report_without_its_names() {
        let closed = crate::CLOSED;
        let dir = logs(
            "earlier",
            &[
                ("app.log", "[1798325317][RUST] --- Skrin 0.28.0 started ---\n"),
                ("app.previous.log", &format!("[1798325217][RUST] --- Skrin 0.28.0 started ---\n[1798325218][RUST] {closed}\n")),
                (
                    "app.previous-3.log",
                    "[1798320000][RUST] --- Skrin 0.28.1 started ---\n[1798320008][ERROR] no picture\n[1798320009][ERROR] could not open D:\\Films\\Secret Film (1999).mkv\n[1798320010][ERROR] no picture\n[1798320010][WARN] shown to the user: Could not play this file.\n",
                ),
                ("app.previous-4.log", "[1798310000][RUST] --- Skrin 0.27.1 started ---\n"),
                ("mpv.previous-3.log", "[   2.1][v][file] Opening D:\\Films\\Secret Film (1999).mkv\n[   2.2][e][file] Cannot open file\n"),
            ],
        );
        let (zip, files) = pack(&dir, &mut Hider::new(None, None), "about\n", "screen\n", 0).unwrap();
        assert_eq!(files, ["app.log", "app.previous.log", "app.previous-3.log", "mpv.previous-3.log", "app.previous-4.log", "equipment.txt", "summary.txt"]);
        let found = unpacked(&zip);
        assert!(found.iter().all(|(_, text)| !text.contains("Secret")));
        let text = |name: &str| found.iter().find(|(n, _)| n == name).unwrap().1.clone();
        // The same film has the same name in both logs.
        assert_eq!(text("app.previous-3.log").lines().nth(2).unwrap(), r"[2026-12-26 21:20:09][ERROR] could not open D:\Films\name1<x x (####)>.mkv");
        assert!(text("mpv.previous-3.log").contains(r"D:\Films\name1<x x (####)>.mkv"));
        let summary = text("summary.txt");
        assert!(summary.contains("app.log: 2026-12-26 22:48:37 to 2026-12-26 22:48:37, Skrin 0.28.0, still running"), "{summary}");
        assert!(summary.contains("Skrin 0.28.0, closed as it should; 0 errors"), "{summary}");
        assert!(summary.contains("Skrin 0.28.1, ENDED WITHOUT CLOSING") || cfg!(target_os = "android"), "{summary}");
        assert!(summary.contains("Skrin 0.27.1, end not known"), "{summary}");
        assert!(summary.contains("    [2026-12-26 21:20:09][ERROR] could not open"), "{summary}");
        // What the person saw, mpv's own error, and a repeated error once.
        assert!(summary.contains("  Shown to the person:\n    [2026-12-26 21:20:10][WARN] shown to the user: Could not play this file.\n"), "{summary}");
        assert!(summary.contains("the player's errors:\n    [   2.2][e][file] Cannot open file\n"), "{summary}");
        assert_eq!(summary.matches("no picture").count(), 1, "{summary}");
    }

    /// A log that got too long in mid-session is no session that crashed.
    #[test]
    fn a_long_session_is_not_called_a_crash() {
        let on = crate::applog::GOES_ON;
        let dir = logs(
            "long",
            &[
                ("app.log", "[1798325317][RUST] --- Skrin 0.28.0 started earlier; its log goes on here ---\n"),
                ("app.previous.log", &format!("[1798325217][RUST] --- Skrin 0.28.0 started ---\n[1798325218][RUST] {on}\n")),
            ],
        );
        let (zip, _) = pack(&dir, &mut Hider::new(None, None), "about\n", "screen\n", 0).unwrap();
        let summary = unpacked(&zip).into_iter().find(|(n, _)| n == "summary.txt").unwrap().1;
        assert!(summary.contains("Skrin 0.28.0, goes on in the next newer log"), "{summary}");
        assert!(summary.contains("Skrin 0.28.0, still running"), "{summary}");
        assert!(!summary.contains("ENDED") && !summary.contains("ended by Android"), "{summary}");
    }

    /// INBOX 102: named in an old session only, and by itself in the newest.
    #[test]
    fn a_drive_that_refused_the_sign_in_is_hidden_in_every_file() {
        let dir = logs(
            "refused-drive",
            &[
                ("app.log", "[1798325317][RUST] waiting for cellar-nas\n"),
                ("app.previous.log", "[1798325217][WARN] shown to the user: cellar-nas did not accept that user name and password.\n"),
                ("app.previous-2.log", "[1798320000][RUST] network: signing in to cellar-nas: the account was refused, status 0xc000006d\n"),
            ],
        );
        let (zip, _) = pack(&dir, &mut Hider::new(None, None), "about\n", "cellar-nas\n", 0).unwrap();
        for (name, text) in unpacked(&zip) {
            assert!(!text.contains("cellar") && text.contains("server1"), "{name}: {text}");
            assert!(!text.contains("server2"), "{name}: {text}");
        }
    }

    /// `KINEMA_REPORT_LOGS=<folder of logs>` and `KINEMA_REPORT_ZIP_OUT=<file>`: a
    /// report from real logs, to read through for a name that got by.
    #[test]
    #[ignore = "needs a folder of real logs"]
    fn a_report_of_real_logs() {
        let logs = std::env::var("KINEMA_REPORT_LOGS").unwrap();
        let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap();
        let mut hider = Hider::new(Some(Path::new(&home)), None);
        if let Ok(library) = std::env::var("KINEMA_REPORT_LIBRARY") {
            let conn = rusqlite::Connection::open_with_flags(library, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
            know_the_library(&mut hider, &conn);
        }
        let started = std::time::Instant::now();
        let (zip, files) = pack(Path::new(&logs), &mut hider, "", "", 0).unwrap();
        println!("{files:?}: {} bytes in {:?}", zip.len(), started.elapsed());
        std::fs::write(std::env::var("KINEMA_REPORT_ZIP_OUT").unwrap(), zip).unwrap();
    }

    #[test]
    fn the_stamp_is_the_utc_date_and_minute() {
        assert_eq!(stamp(0), "1970-01-01-0000");
        // 2026-10-23 14:05:09 UTC
        assert_eq!(stamp(1_792_764_309), "2026-10-23-1405");
        assert_eq!(civil(-1), (1969, 12, 31));
        assert_eq!(civil(11_016), (2000, 2, 29));
    }

    #[test]
    fn the_zip_reads_back() {
        let entries = vec![
            ("app.log".to_string(), b"hello hello hello hello".to_vec()),
            ("equipment.txt".to_string(), "screen \u{2014} ok\n".as_bytes().to_vec()),
        ];
        let mut zip = Zip::new(1_792_764_309);
        for (name, data) in &entries {
            zip.add(name, data).unwrap();
        }
        let zip = zip.finish();
        // For checking with a real unzip tool (`unzip -t`, Expand-Archive).
        if let Ok(out) = std::env::var("KINEMA_REPORT_ZIP_OUT") {
            std::fs::write(out, &zip).unwrap();
        }
        // End record: two entries, and the directory where it says it is.
        let end = &zip[zip.len() - 22..];
        assert_eq!(&end[..4], &0x0605_4b50u32.to_le_bytes());
        assert_eq!(u16::from_le_bytes([end[10], end[11]]), 2);
        let dir_at = u32::from_le_bytes([end[16], end[17], end[18], end[19]]) as usize;
        // Every directory entry where the one before it says, with its name.
        let mut at = dir_at;
        for (name, _) in &entries {
            assert_eq!(&zip[at..at + 4], &0x0201_4b50u32.to_le_bytes());
            let n = u16::from_le_bytes([zip[at + 28], zip[at + 29]]) as usize;
            assert_eq!(&zip[at + 46..at + 46 + n], name.as_bytes());
            at += 46 + n;
        }
        assert_eq!(at, zip.len() - 22);
        // First entry: header, name, then data that inflates back.
        assert_eq!(&zip[..4], &0x0403_4b50u32.to_le_bytes());
        let packed_len = u32::from_le_bytes([zip[18], zip[19], zip[20], zip[21]]) as usize;
        let name_len = u16::from_le_bytes([zip[26], zip[27]]) as usize;
        assert_eq!(&zip[30..30 + name_len], b"app.log");
        let start = 30 + name_len;
        let mut inflated = Vec::new();
        std::io::Read::read_to_end(
            &mut flate2::read::DeflateDecoder::new(&zip[start..start + packed_len]),
            &mut inflated,
        )
        .unwrap();
        assert_eq!(inflated, entries[0].1);
        let mut crc = flate2::Crc::new();
        crc.update(&entries[0].1);
        assert_eq!(u32::from_le_bytes([zip[14], zip[15], zip[16], zip[17]]), crc.sum());
    }
}
