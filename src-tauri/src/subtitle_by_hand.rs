//! Subtitle files a person opened by hand for a film, remembered for that
//! film (docs/DESIGN.md, "A subtitle file opened by hand").
//!
//! The file belongs to the film for everyone in the house, as a downloaded
//! one does (`opensubtitles.rs`), and the one opened last is shown. Somebody
//! who then picks another track, or Off, has passed it over: that is theirs
//! alone, and it holds until a file is opened by hand for the film again.
//!
//! A film in the library is known by its row, any other by its path and size,
//! as its resume point is (`playback.rs`). The file itself is read where it
//! is, never copied, moved or written. One that is gone, or on a drive that
//! does not answer, is left out without a word: the film plays without it.

use crate::library::Db;
use crate::subtitle_files::{as_opened, is_subtitle, patient, read_with_inside, SubtitleFile};
use crate::util::{now_secs, to_string_err};
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// How long a film that is starting looks for its files. What has not
/// answered by then is asked for again, with nothing waiting for it.
const START_WAIT: Duration = Duration::from_millis(500);
/// Files kept for one film, the newest.
const PER_FILM: i64 = 20;
/// Files kept for films outside the library, the newest.
const LOOSE_KEEP: i64 = 1000;

/// Which film: its library row, or none and its size.
#[derive(Debug, Clone)]
struct Film {
    path: String,
    row: Option<i64>,
    size: i64,
}

/// One file remembered for a film.
#[derive(Debug, Clone, PartialEq)]
struct Kept {
    id: i64,
    /// Where the film was when it was opened, by which it is found again when
    /// both have moved.
    film_path: String,
    path: String,
    passed: bool,
    instead: Option<String>,
}

/// One of them, as the player is told.
#[derive(Serialize, Debug, PartialEq)]
pub struct HandFile {
    #[serde(flatten)]
    file: SubtitleFile,
    /// The one to show: the last opened, unless this person passed it over.
    chosen: bool,
}

#[derive(Serialize, Debug, Default, PartialEq)]
pub struct ByHand {
    files: Vec<HandFile>,
    /// What this person chose instead of the last one: `off`, or
    /// `always:<language>`. For a film outside the library, where nothing
    /// else remembers a choice.
    instead: Option<String>,
    /// A drive had not answered yet.
    late: bool,
}

/// The library's row for `path`: as the player has it, else however written.
fn library_row(conn: &Connection, path: &str) -> rusqlite::Result<Option<(i64, i64)>> {
    let by = |path: &str| {
        conn.query_row("SELECT id, size_bytes FROM media_files WHERE path = ?1", [path], |r| Ok((r.get(0)?, r.get(1)?)))
            .optional()
    };
    match by(path)? {
        Some(found) => Ok(Some(found)),
        None => match crate::opened::written_otherwise(conn, path)? {
            Some(stored) => by(&stored),
            None => Ok(None),
        },
    }
}

/// Files opened for a film at `path` outside the library, of any size.
fn any_loose(conn: &Connection, path: &str) -> rusqlite::Result<bool> {
    let wanted = crate::library::comparable_here(path);
    let mut stmt = conn.prepare("SELECT DISTINCT film_path FROM subtitle_by_hand WHERE media_file_id IS NULL")?;
    let paths = stmt.query_map([], |r| r.get::<_, String>(0))?;
    for one in paths {
        if crate::library::comparable_here(&one?) == wanted {
            return Ok(true);
        }
    }
    Ok(false)
}

fn size_of(path: &str) -> Option<i64> {
    let film = PathBuf::from(path);
    let look = film.clone();
    patient(&film, crate::files::LOOK_WAIT, move || crate::playback::loose_size(&look)).flatten()
}

/// Which film `path` is. `None` for one outside the library that has nothing
/// remembered (unless `always`), or whose size cannot be read. Blocks: the
/// lock on the library is not held while the drive is asked.
fn film_at(db: &Db, path: &str, always: bool) -> Result<Option<Film>, String> {
    {
        let conn = db.0.lock().map_err(to_string_err)?;
        if let Some((row, size)) = library_row(&conn, path).map_err(to_string_err)? {
            return Ok(Some(Film { path: path.into(), row: Some(row), size }));
        }
        if !always && !any_loose(&conn, path).map_err(to_string_err)? {
            return Ok(None);
        }
    }
    Ok(size_of(path).map(|size| Film { path: path.into(), row: None, size }))
}

/// What is remembered for `film`, the newest first, and what the current
/// profile passed over.
fn kept(conn: &Connection, film: &Film) -> rusqlite::Result<Vec<Kept>> {
    // Opened while the library did not have the film yet: its row's from now on.
    if let Some(row) = film.row {
        for id in loose_ids(conn, film)? {
            conn.execute("UPDATE subtitle_by_hand SET media_file_id = ?1 WHERE id = ?2", [row, id])?;
        }
    }
    let ids = match film.row {
        Some(row) => {
            let mut stmt = conn.prepare("SELECT id FROM subtitle_by_hand WHERE media_file_id = ?1")?;
            let ids = stmt.query_map([row], |r| r.get(0))?.collect::<rusqlite::Result<Vec<i64>>>()?;
            ids
        }
        None => loose_ids(conn, film)?,
    };
    let mut stmt = conn.prepare(
        "SELECT h.id, h.film_path, h.path, p.hand_id IS NOT NULL, p.instead, h.opened_at
           FROM subtitle_by_hand h
           LEFT JOIN subtitle_passed_over p ON p.hand_id = h.id AND p.profile_id = ?2
          WHERE h.id = ?1",
    )?;
    let mut found = Vec::new();
    for id in ids {
        found.push(stmt.query_row([id, crate::profiles::current()], |r| {
            Ok((
                Kept {
                    id: r.get(0)?,
                    film_path: r.get(1)?,
                    path: r.get(2)?,
                    passed: r.get(3)?,
                    instead: r.get(4)?,
                },
                r.get::<_, i64>(5)?,
            ))
        })?);
    }
    found.sort_by_key(|(k, at)| std::cmp::Reverse((*at, k.id)));
    Ok(found.into_iter().map(|(k, _)| k).collect())
}

fn loose_ids(conn: &Connection, film: &Film) -> rusqlite::Result<Vec<i64>> {
    let wanted = crate::library::comparable_here(&film.path);
    let mut stmt =
        conn.prepare("SELECT id, film_path FROM subtitle_by_hand WHERE media_file_id IS NULL AND film_size = ?1")?;
    let rows = stmt.query_map([film.size], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
    let mut ids = Vec::new();
    for one in rows {
        let (id, path) = one?;
        if crate::library::comparable_here(&path) == wanted {
            ids.push(id);
        }
    }
    Ok(ids)
}

/// Which of them is shown: the last opened that this person has not passed
/// over. Decided before the disk is asked: an older one never steps in for
/// one that is gone.
fn chosen(kept: &[Kept]) -> Option<i64> {
    kept.iter().find(|k| !k.passed).map(|k| k.id)
}

/// Remember `subtitle` for `film`, as the last one opened, for everybody.
fn remember(conn: &mut Connection, film: &Film, subtitle: &str, now: i64) -> rusqlite::Result<()> {
    let same = crate::library::comparable_here(subtitle);
    let before = kept(conn, film)?;
    // Not before one already there, whatever a clock put back says.
    let newest: Option<i64> = match before.first() {
        Some(k) => conn
            .query_row("SELECT opened_at FROM subtitle_by_hand WHERE id = ?1", [k.id], |r| r.get(0))
            .optional()?,
        None => None,
    };
    let tx = conn.transaction()?;
    for (at, old) in before.iter().enumerate() {
        if crate::library::comparable_here(&old.path) == same || at as i64 >= PER_FILM {
            tx.execute("DELETE FROM subtitle_by_hand WHERE id = ?1", [old.id])?;
        }
    }
    tx.execute(
        "INSERT INTO subtitle_by_hand (media_file_id, film_path, film_size, path, opened_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![film.row, film.path, film.size, subtitle, newest.map_or(now, |n| now.max(n + 1))],
    )?;
    if film.row.is_none() {
        tx.execute(
            "DELETE FROM subtitle_by_hand WHERE media_file_id IS NULL AND id NOT IN
                (SELECT id FROM subtitle_by_hand WHERE media_file_id IS NULL
                  ORDER BY opened_at DESC, id DESC LIMIT ?1)",
            [LOOSE_KEEP],
        )?;
    }
    tx.commit()
}

/// The current profile chose a track of `film`: one of the files opened by
/// hand (`picked`), or something else (`instead`), and passed the rest over.
fn choose(conn: &mut Connection, film: &Film, picked: Option<&str>, instead: &str) -> rusqlite::Result<()> {
    let picked = picked.map(crate::library::comparable_here);
    let files = kept(conn, film)?;
    let tx = conn.transaction()?;
    for file in files {
        if picked.as_deref() == Some(crate::library::comparable_here(&file.path).as_str()) {
            tx.execute(
                "DELETE FROM subtitle_passed_over WHERE profile_id = ?1 AND hand_id = ?2",
                [crate::profiles::current(), file.id],
            )?;
        } else {
            pass_over(&tx, file.id, instead)?;
        }
    }
    tx.commit()
}

fn pass_over(conn: &Connection, hand: i64, instead: &str) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO subtitle_passed_over (profile_id, hand_id, instead) VALUES (?1, ?2, ?3)
         ON CONFLICT(profile_id, hand_id) DO UPDATE SET instead = excluded.instead",
        params![crate::profiles::current(), hand, instead],
    )?;
    Ok(())
}

/// Where `path` is when what was in the folder `was` is in `now`, by the names
/// below it; the two may be written differently. `None` when it was not there.
fn moved_with(was: &str, now: &str, path: &str) -> Option<String> {
    let root = crate::library::comparable_here(was);
    let split = |c: char| c == '/' || (cfg!(windows) && c == '\\');
    let ends = path.char_indices().filter(|(_, c)| split(*c)).map(|(i, _)| i);
    let at = ends.into_iter().find(|&i| crate::library::comparable_here(&path[..i]) == root)?;
    let names: Vec<&str> = path[at..].split(split).filter(|n| !n.is_empty()).collect();
    (!names.is_empty()).then(|| crate::following::beneath(now, &names))
}

fn folder_of(path: &str) -> Option<String> {
    Some(Path::new(path).parent()?.to_string_lossy().into_owned())
}

/// A library folder is somewhere else now ("It moved"): so are the subtitle
/// files that were in it, whichever film they were opened for.
pub(crate) fn root_moved(tx: &Transaction<'_>, old_root: &str, new_root: &str) -> rusqlite::Result<()> {
    let rows: Vec<(i64, String, String)> = {
        let mut stmt = tx.prepare("SELECT id, film_path, path FROM subtitle_by_hand")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect::<rusqlite::Result<_>>()?
    };
    for (id, film, path) in rows {
        let (new_film, new_path) = (moved_with(old_root, new_root, &film), moved_with(old_root, new_root, &path));
        if new_film.is_some() || new_path.is_some() {
            tx.execute(
                "UPDATE subtitle_by_hand SET film_path = ?2, path = ?3 WHERE id = ?1",
                params![id, new_film.unwrap_or(film), new_path.unwrap_or(path)],
            )?;
        }
    }
    Ok(())
}

/// Two rows for one film become one (`following::absorb_file`): what was
/// opened for either is kept, a file opened for both once, the later.
pub(crate) fn films_joined(tx: &Transaction<'_>, keep: i64, other: i64) -> rusqlite::Result<()> {
    tx.prepare_cached(
        "DELETE FROM subtitle_by_hand
          WHERE media_file_id IN (?1, ?2)
            AND EXISTS (SELECT 1 FROM subtitle_by_hand o
                         WHERE o.media_file_id IN (?1, ?2) AND o.media_file_id <> subtitle_by_hand.media_file_id
                           AND o.path = subtitle_by_hand.path
                           AND (o.opened_at, o.id) > (subtitle_by_hand.opened_at, subtitle_by_hand.id))",
    )?
    .execute([keep, other])?;
    tx.prepare_cached("UPDATE subtitle_by_hand SET media_file_id = ?1 WHERE media_file_id = ?2")?
        .execute([keep, other])?;
    Ok(())
}

/// The files opened by hand for a library file, wherever they are now, for a
/// season's "Find subtitles", which must not fetch what is there.
pub(crate) fn paths_for(conn: &Connection, file_id: i64) -> Vec<String> {
    let read = || -> rusqlite::Result<Vec<String>> {
        let mut stmt = conn.prepare("SELECT path FROM subtitle_by_hand WHERE media_file_id = ?1")?;
        let paths = stmt.query_map([file_id], |r| r.get(0))?.collect();
        paths
    };
    read().unwrap_or_default()
}

/// Look at each file, all at once and for `wait` together: a drive that does
/// not answer holds up neither the film nor the others. `None` for that one,
/// `Some(None)` for one that is gone.
fn look(film: &str, files: &[Kept], wait: Duration) -> Vec<Option<Option<SubtitleFile>>> {
    std::thread::scope(|s| {
        let looks: Vec<_> = files
            .iter()
            .map(|file| {
                s.spawn(move || {
                    // The film and its subtitles may have moved together.
                    let along = folder_of(&file.film_path)
                        .zip(folder_of(film))
                        .and_then(|(was, now)| moved_with(&was, &now, &file.path));
                    let places: Vec<String> = std::iter::once(file.path.clone()).chain(along).collect();
                    let film = film.to_string();
                    patient(Path::new(&file.path), wait, move || {
                        let there = places.iter().find(|p| crate::files::is_file(Path::new(p)))?;
                        Some(read_with_inside(as_opened(there, &film)))
                    })
                })
            })
            .collect();
        looks.into_iter().map(|l| l.join().ok().flatten()).collect()
    })
}

fn by_hand(db: &Db, path: &str, wait: Duration, profile: i64) -> Result<ByHand, String> {
    let Some(film) = film_at(db, path, false)? else { return Ok(ByHand::default()) };
    let files = {
        let conn = db.0.lock().map_err(to_string_err)?;
        crate::profiles::with(profile, || kept(&conn, &film)).map_err(to_string_err)?
    };
    let shown = chosen(&files);
    let instead = if shown.is_some() { None } else { files.first().and_then(|f| f.instead.clone()) };
    let looks = look(path, &files, wait);
    let late = looks.iter().any(Option::is_none);
    let found = files
        .iter()
        .zip(looks)
        .filter_map(|(kept, found)| Some(HandFile { file: found.flatten()?, chosen: Some(kept.id) == shown }))
        .collect();
    Ok(ByHand { files: found, instead: instead.filter(|i| !i.is_empty()), late })
}

/// What was opened by hand for the film at `path` and is there now. `late`
/// waits for a drive that sleeps; without it the film is starting.
#[tauri::command]
pub async fn subtitles_by_hand(app: tauri::AppHandle, path: String, late: bool) -> Result<ByHand, String> {
    use tauri::Manager;
    let profile = crate::profiles::current();
    let wait = if late { crate::files::LOOK_WAIT } else { START_WAIT };
    crate::jobs::off_main(move || by_hand(&app.state::<Db>(), &path, wait, profile)).await
}

fn file_name(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

/// The subtitle file at `path`, for the film at `video`, or why it is none.
fn look_at(path: &str, video: &str) -> Result<SubtitleFile, String> {
    let name = file_name(path).to_string();
    let file = Path::new(path);
    if !is_subtitle(file) {
        return Err(format!("{name} is not a subtitle file Skrin can open."));
    }
    let (at, film) = (file.to_path_buf(), video.to_string());
    let found = patient(file, crate::files::LOOK_WAIT, move || {
        if !crate::files::is_file(&at) {
            return None;
        }
        // A `.sub` with its `.idx` is one subtitle, opened by the `.idx`.
        let index = at.with_extension("idx");
        let is_sub = at.extension().is_some_and(|e| e.eq_ignore_ascii_case("sub"));
        let at = if is_sub && crate::files::is_file(&index) { index } else { at.clone() };
        Some(read_with_inside(as_opened(&at.to_string_lossy(), &film)))
    });
    match found {
        Some(Some(file)) => Ok(file),
        Some(None) => Err(format!("{name} is not there any more.")),
        None => Err(format!("The drive {name} is on does not answer.")),
    }
}

/// Read a file chosen or dropped by hand, before the player is given it.
#[tauri::command]
pub async fn subtitle_file_at(video: String, path: String) -> Result<SubtitleFile, String> {
    crate::jobs::off_main(move || look_at(&path, &video)).await
}

/// The player shows it: remember it for the film.
#[tauri::command]
pub async fn remember_subtitle(app: tauri::AppHandle, video: String, path: String) -> Result<(), String> {
    use tauri::Manager;
    crate::jobs::off_main(move || {
        let db = app.state::<Db>();
        let film = film_at(&db, &video, true)?.ok_or("The film's own drive does not answer.")?;
        let mut conn = db.0.lock().map_err(to_string_err)?;
        remember(&mut conn, &film, &path, now_secs()).map_err(to_string_err)
    })
    .await
}

/// A subtitle track was picked in the player: `path` when it is one of the
/// files opened by hand, else `instead` says what.
#[tauri::command]
pub async fn pick_subtitle(
    app: tauri::AppHandle,
    video: String,
    path: Option<String>,
    instead: String,
) -> Result<(), String> {
    use tauri::Manager;
    let profile = crate::profiles::current();
    crate::jobs::off_main(move || {
        let db = app.state::<Db>();
        let Some(film) = film_at(&db, &video, false)? else { return Ok(()) };
        let mut conn = db.0.lock().map_err(to_string_err)?;
        crate::profiles::with(profile, || choose(&mut conn, &film, path.as_deref(), &instead)).map_err(to_string_err)
    })
    .await
}

/// Subtitles were chosen on a title's page: that is the later choice, for
/// every file of it.
#[tauri::command]
pub fn pass_over_subtitles(db: tauri::State<Db>, title_id: i64) -> Result<(), String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    pass_over_title(&conn, title_id).map_err(to_string_err)
}

pub(crate) fn pass_over_title(conn: &Connection, title_id: i64) -> rusqlite::Result<()> {
    let ids: Vec<i64> = {
        let mut stmt = conn.prepare(
            "SELECT h.id FROM subtitle_by_hand h JOIN media_files m ON m.id = h.media_file_id WHERE m.title_id = ?1",
        )?;
        let ids = stmt.query_map([title_id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        ids
    };
    ids.into_iter().try_for_each(|id| pass_over(conn, id, ""))
}

#[cfg(test)]
#[path = "subtitle_by_hand_tests.rs"]
mod tests;
