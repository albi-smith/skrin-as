//! Sign-ins to network shares, kept between runs, for the shares Skrin
//! opens itself (netshare.rs).
//!
//! The password is kept locked: on Android with a key held by the system's
//! key store (`NetworkPlugin.kt`), which never leaves the device — a copy of
//! the library, a safety copy included, does not carry a usable password.
//! A system without a key store keeps a sign-in for the session only; none
//! needs one yet, since Windows and Linux open shares themselves.
//!
//! The kept sign-ins are unlocked into memory when Skrin starts (`load`),
//! rather than read when a share is first used: a share can be read while
//! the library's connection is held (a resume point checking its file), and
//! reading the sign-in there would wait on that same connection forever.

use crate::library::Db;
use crate::netshare;
use crate::util::to_string_err;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::Manager;

/// Each sign-in is one setting: `share_login:<server>`.
const PREFIX: &str = "share_login:";

#[derive(Serialize, Deserialize)]
struct Kept {
    user: String,
    /// The password, locked by the key store.
    sealed: String,
}

#[cfg(target_os = "android")]
static PLUGIN: std::sync::OnceLock<tauri::plugin::PluginHandle<tauri::Wry>> = std::sync::OnceLock::new();

/// The Android half (the key store; finding servers), registered under the
/// name it is called by. Nothing on a computer.
pub fn register(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    #[cfg(desktop)]
    return builder;
    #[cfg(mobile)]
    builder.plugin(
        tauri::plugin::Builder::<tauri::Wry>::new("network")
            .setup(|_app, api| {
                #[cfg(target_os = "android")]
                {
                    let handle = api.register_android_plugin("com.kinema.app", "NetworkPlugin")?;
                    let _ = PLUGIN.set(handle);
                }
                #[cfg(not(target_os = "android"))]
                let _ = api;
                Ok(())
            })
            .build(),
    )
}

/// Locks (`seal`) or unlocks (`unseal`) a password with the key store.
pub(crate) fn key_store(command: &str, text: &str) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        #[derive(Deserialize)]
        struct Answer {
            text: String,
        }
        let plugin = PLUGIN.get().ok_or("the key store is not ready")?;
        plugin
            .run_mobile_plugin::<Answer>(command, serde_json::json!({ "text": text }))
            .map(|a| a.text)
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (command, text);
        Err("this system has no key store for Skrin".into())
    }
}

/// Unlocks the kept sign-ins into memory, once the library is open. On a
/// thread of its own: each is a call into Android. netshare waits for it
/// before it signs in anywhere.
pub fn load(app: &tauri::AppHandle) {
    let rows: Vec<(String, String)> = {
        let db = app.state::<Db>();
        let conn = db.0.lock().unwrap_or_else(|e| e.into_inner());
        let mut stmt = match conn.prepare("SELECT key, value FROM settings WHERE key LIKE 'share\\_login:%' ESCAPE '\\'") {
            Ok(s) => s,
            Err(e) => {
                crate::log!("network: could not read the kept sign-ins: {e}");
                netshare::logins_loaded();
                return;
            }
        };
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .map(|rows| rows.flatten().collect())
            .unwrap_or_default()
    };
    std::thread::spawn(move || {
        for (key, value) in rows {
            let server = &key[PREFIX.len()..];
            let unlocked = serde_json::from_str::<Kept>(&value)
                .map_err(|e| e.to_string())
                .and_then(|kept| key_store("unseal", &kept.sealed).map(|password| (kept.user, password)));
            match unlocked {
                Ok((user, password)) => netshare::set_login(server, &user, &password),
                // Skrin reinstalled, or its data cleared: the key is gone.
                // The share asks again when it is next used.
                Err(e) => crate::log!("network: the sign-in for {server} could not be unlocked: {e}"),
            }
        }
        netshare::logins_loaded();
    });
}

#[derive(Serialize)]
pub struct SavedLogin {
    server: String,
    user: String,
}

/// The servers Skrin keeps a sign-in for, for Settings.
#[tauri::command]
pub fn share_logins(db: tauri::State<Db>) -> Result<Vec<SavedLogin>, String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    let kept = read_kept(&conn).map_err(to_string_err)?;
    Ok(kept.into_iter().map(|(server, user)| SavedLogin { server, user }).collect())
}

/// Every server with a kept sign-in and the account used there, for a report
/// to leave them out (report.rs).
pub(crate) fn servers_and_users(conn: &rusqlite::Connection) -> Vec<(String, String)> {
    read_kept(conn).unwrap_or_default()
}

fn read_kept(conn: &rusqlite::Connection) -> rusqlite::Result<Vec<(String, String)>> {
    let mut stmt =
        conn.prepare("SELECT key, value FROM settings WHERE key LIKE 'share\\_login:%' ESCAPE '\\' ORDER BY key")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    Ok(rows
        .flatten()
        .filter_map(|(key, value)| {
            let kept = serde_json::from_str::<Kept>(&value).ok()?;
            Some((key[PREFIX.len()..].to_string(), kept.user))
        })
        .collect())
}

#[derive(Serialize)]
pub struct Saved {
    /// Kept for next time; false where this system cannot lock it, and it
    /// lasts until Skrin closes.
    kept: bool,
}

/// The sign-in a server had, put back unless the new one is kept: a mistyped
/// password, or a fault while connecting, leaves the one that worked as it was.
struct Before<'a> {
    server: &'a str,
    login: Option<(String, String)>,
    kept: bool,
}

impl Drop for Before<'_> {
    fn drop(&mut self) {
        if self.kept {
            return;
        }
        match self.login.take() {
            Some((user, password)) => netshare::set_login(self.server, &user, &password),
            None => netshare::forget_login(self.server),
        }
    }
}

/// Signs in to `server` and leaves the sign-in in use if the server takes it.
/// The error names what was refused by its status, which errors.ts words.
fn sign_in(server: &str, user: &str, password: &str) -> Result<(), String> {
    let mut before = Before { server, login: netshare::login(server), kept: false };
    netshare::set_login(server, user, password);
    netshare::try_sign_in(server).map_err(|e| {
        let refused = netshare::refused_at(&e);
        let stage = match refused {
            Some(netshare::Stage::SignIn) => "the account was refused",
            Some(netshare::Stage::Share) => "the account was let in, IPC$ failed",
            Some(netshare::Stage::Unsigned) => "stopped by Skrin",
            None => "no answer to the sign-in",
        };
        crate::log!("network: signing in to {server}: {stage}, {}", netshare::status_of(&e));
        match refused {
            Some(netshare::Stage::SignIn) => format!("{server} refused the sign-in: {e}"),
            _ => format!("Could not reach {server}: {e}"),
        }
    })?;
    before.kept = true;
    Ok(())
}

/// Signs in to a server (`nas`, or `nas:4450` off SMB's own port) and, if it
/// accepts the name and password, keeps them.
#[tauri::command]
pub async fn save_share_login(
    app: tauri::AppHandle,
    server: String,
    user: String,
    password: String,
) -> Result<Saved, String> {
    let server = server.trim().to_string();
    let user = user.trim().to_string();
    // The SMB library cannot finish a guest's sign-in yet (it waits for a
    // last step a guest never gets); said plainly rather than as its error.
    if user.is_empty() {
        return Err("Skrin cannot connect as a guest yet. Enter a user name and password.".into());
    }
    {
        let named = server.clone();
        let (server, user, password) = (server.clone(), user.clone(), password.clone());
        crate::jobs::off_main(move || sign_in(&server, &user, &password))
        .await
        // A fault in Skrin while connecting (it is in the log): said as
        // that, so nobody retypes a password that was never the problem.
        .map_err(|e| {
            if e.starts_with("Something went wrong inside Skrin") {
                format!(
                    "Connecting to {named} failed because of a fault in Skrin, not your user name or password. What happened is in its log; Settings → Advanced → Developer tools → Send a report packs it for a bug report."
                )
            } else {
                e
            }
        })?;
    }
    let sealed = match key_store("seal", &password) {
        Ok(s) => s,
        Err(e) => {
            crate::log!("network: the sign-in for {server} is kept until Skrin closes: {e}");
            return Ok(Saved { kept: false });
        }
    };
    let value = serde_json::to_string(&Kept { user, sealed }).map_err(to_string_err)?;
    let db = app.state::<Db>();
    let conn = db.0.lock().map_err(to_string_err)?;
    crate::settings::store(&conn, &format!("{PREFIX}{server}"), &value)?;
    Ok(Saved { kept: true })
}

/// Forgets a server's sign-in, kept and in memory.
#[tauri::command]
pub fn forget_share_login(db: tauri::State<Db>, server: String) -> Result<(), String> {
    let conn = db.0.lock().map_err(to_string_err)?;
    conn.execute("DELETE FROM settings WHERE key = ?1", params![format!("{PREFIX}{server}")])
        .map_err(to_string_err)?;
    netshare::forget_login(&server);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Nothing answers: the sign-in from before stays, and none stays none.
    #[test]
    fn a_failed_sign_in_leaves_the_one_before() {
        netshare::logins_loaded();
        let closed = std::net::TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().to_string();
        assert!(sign_in(&closed, "new", "wrong").unwrap_err().starts_with(&format!("Could not reach {closed}: ")));
        assert_eq!(netshare::login(&closed), None);
        netshare::set_login(&closed, "before", "right");
        assert!(sign_in(&closed, "new", "wrong").is_err());
        assert_eq!(netshare::login(&closed), Some(("before".into(), "right".into())));
        netshare::forget_login(&closed);
    }

    /// Real refusals (INBOX 89), from a server that denies an account `IPC$`
    /// alone and shares `one` and `two` with it: `KINEMA_TEST_NO_IPC`
    /// (`host:port`), with the account in `KINEMA_TEST_SHARE_USER` /
    /// `KINEMA_TEST_SHARE_PASSWORD` and a switched-off one with the same
    /// password in `KINEMA_TEST_DISABLED_USER`. Passes without them.
    #[test]
    fn a_real_server_s_refusals_are_told_apart() {
        let Ok(server) = std::env::var("KINEMA_TEST_NO_IPC") else { return };
        let var = |name: &str| std::env::var(name).unwrap();
        let (user, password) = (var("KINEMA_TEST_SHARE_USER"), var("KINEMA_TEST_SHARE_PASSWORD"));
        netshare::logins_loaded();
        sign_in(&server, &user, &password).expect("a working account, whatever it may list");
        let list = tauri::async_runtime::block_on(netshare::list_shares(server.clone())).unwrap_err();
        assert!(list.starts_with(&format!("{server} will not list its shares for this user: ")), "{list}");
        let wrong = sign_in(&server, &user, "wrong").unwrap_err();
        assert!(wrong.starts_with(&format!("{server} refused the sign-in: ")) && wrong.contains("(0xc000006d)"), "{wrong}");
        let off = sign_in(&server, &var("KINEMA_TEST_DISABLED_USER"), &password).unwrap_err();
        assert!(off.contains("0xc0000072"), "{off}");
        // The one that worked is still in use, and both folders open by name.
        assert_eq!(netshare::login(&server), Some((user, password)));
        for share in ["one", "two"] {
            assert!(!netshare::list(&format!("smb://{server}/{share}")).unwrap().is_empty());
        }
        eprintln!("list: {list}\nwrong: {wrong}\noff: {off}");
    }
}
