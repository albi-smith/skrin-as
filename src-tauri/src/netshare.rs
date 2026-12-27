//! Network shares Skrin opens itself, over SMB.
//!
//! On Windows and Linux the system connects to a NAS and Skrin sees a folder
//! (`\\NAS\films`, a GNOME network mount). Android does not do that for an
//! app, so there Skrin speaks SMB itself (owner's choice, 2026-10-04: one
//! SMB client, in the core, used by everything that reads files).
//!
//! A file on a share is addressed as `smb://server/share/folder/file.mkv` —
//! with a port after the server (`server:4450`) only where the share is not on
//! SMB's own. The rest of Skrin keeps such a path as text, as it keeps any
//! other; only reading it comes here.
//!
//! One connection per server, opened on first use and kept: the scanner asks
//! for thousands of folders in a row, and signing in each time would be most
//! of the cost. A connection the NAS dropped (asleep, restarted) is opened
//! once more before an error is given.

use smb::resource::Resource;
use smb::{Client, ClientConfig, FileAccessMask, FileCreateArgs, UncPath};
use std::collections::{HashMap, HashSet};
use std::io;
use std::str::FromStr;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

const SCHEME: &str = "smb://";

/// How long a NAS is given to answer. Long, because a sleeping one has to
/// spin its disks up first; the scanner already runs off the interface.
const TIMEOUT: Duration = Duration::from_secs(20);

/// Whether a path is on a share Skrin opens itself.
pub fn is_share_path(path: &str) -> bool {
    path.get(..SCHEME.len()).is_some_and(|s| s.eq_ignore_ascii_case(SCHEME))
}

/// `smb://server[:port]/share/inner/path`, taken apart.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Address {
    pub server: String,
    pub port: Option<u16>,
    pub share: String,
    /// Inside the share, `/`-separated, without a leading or trailing `/`;
    /// empty for the share itself.
    pub inner: String,
}

impl Address {
    pub fn parse(path: &str) -> Option<Address> {
        if !is_share_path(path) {
            return None;
        }
        let rest = &path[SCHEME.len()..];
        // `\` too: a path joined on Windows (`Path::join`) gains one.
        let mut parts = rest.split(['/', '\\']).filter(|p| !p.is_empty());
        // A sign-in written into the address is no part of the server's name.
        let host = parts.next()?;
        let host = host.rsplit_once('@').map_or(host, |(_, server)| server);
        let share = parts.next()?.to_string();
        let inner = parts.collect::<Vec<_>>().join("/");
        let (server, port) = match host.rsplit_once(':') {
            Some((s, p)) if !s.is_empty() => (s.to_string(), Some(p.parse().ok()?)),
            _ => (host.to_string(), None),
        };
        Some(Address { server, port, share, inner })
    }

    /// The server as one name, port included: what a connection is kept under.
    fn host(&self) -> String {
        match self.port {
            Some(p) => format!("{}:{p}", self.server),
            None => self.server.clone(),
        }
    }

    fn share_unc(&self) -> io::Result<UncPath> {
        UncPath::from_str(&format!("//{}/{}", self.server, self.share)).map_err(to_io)
    }

    fn unc(&self) -> io::Result<UncPath> {
        let share = self.share_unc()?;
        Ok(if self.inner.is_empty() { share } else { share.with_path(&self.inner.replace('/', "\\")) })
    }
}

/// A file or folder on a share, as a folder listing gives it.
#[derive(Debug, Clone)]
pub struct Entry {
    pub name: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: SystemTime,
}

#[derive(Clone)]
struct Login {
    user: String,
    password: String,
}

/// A kept connection to one server.
struct Server {
    client: Arc<Client>,
    /// The shares it is signed in to, lower-cased. Locked while one is being
    /// signed in to: two sign-ins at once on one connection crashed inside the
    /// SMB library (a scan and a film starting together would do it).
    shares: Mutex<HashSet<String>>,
}

impl Drop for Server {
    /// Forgetting a server is not enough: the library keeps a dropped client's
    /// connection, and its threads, alive. This runs when the last holder lets
    /// go, so a film still playing on the old connection keeps it; the closing
    /// is done on a thread of its own so no one waits on a server that is gone.
    fn drop(&mut self) {
        let client = self.client.clone();
        std::thread::spawn(move || {
            if let Err(e) = client.close() {
                log::debug!("netshare: closing a forgotten connection: {e}");
            }
        });
    }
}

#[derive(Default)]
struct State {
    logins: HashMap<String, Login>,
    servers: HashMap<String, Arc<Server>>,
}

fn state() -> std::sync::MutexGuard<'static, State> {
    static STATE: std::sync::OnceLock<Mutex<State>> = std::sync::OnceLock::new();
    let m = STATE.get_or_init(Default::default);
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// How many servers are held signed in, for the self-test's leak counts.
pub fn server_count() -> usize {
    state().servers.len()
}

/// The name and password a server (`nas`, or `nas:4450` off SMB's own port)
/// is signed in with. A changed sign-in closes the server's connection, so
/// the next use signs in afresh.
pub fn set_login(server: &str, user: &str, password: &str) {
    let mut s = state();
    s.logins.insert(server.to_string(), Login { user: user.to_string(), password: password.to_string() });
    s.servers.remove(server);
}

/// The name and password a server is signed in with, if any.
pub fn login(server: &str) -> Option<(String, String)> {
    state().logins.get(server).map(|l| (l.user.clone(), l.password.clone()))
}

/// Forgets a server's sign-in and closes its connection.
pub fn forget_login(server: &str) {
    let mut s = state();
    s.logins.remove(server);
    s.servers.remove(server);
}

/// Signs in to a server, to see whether it takes the sign-in set for it:
/// to its `IPC$`, the share every SMB server has for exactly this. A server
/// may keep an account out of that one share and still let it read its
/// films, and a small server may have no such share at all (INBOX 89): the
/// sign-in was good, and that is the question here.
pub fn try_sign_in(server: &str) -> io::Result<()> {
    match connect(&parse(&format!("{SCHEME}{server}/IPC$"))?) {
        // Whatever status it gave. No answer is no `Refused`, and stays a failure.
        Err(e) if refused_at(&e) == Some(Stage::Share) => {
            crate::log!("network: {server} took the sign-in, and not IPC$: {}", status_of(&e));
            Ok(())
        }
        other => other.map(|_| ()),
    }
}

/// Use the same negotiation for the address check, sign-in and reconnects.
/// smb-rs's legacy preamble expects a wildcard reply and rejects servers
/// that select SMB 2.0.2 immediately. A direct SMB2 request still offers
/// every supported SMB 2 and 3 dialect.
fn client_config(port: Option<u16>, timeout: Duration) -> ClientConfig {
    let mut config = ClientConfig::default();
    config.connection.port = port;
    config.connection.timeout = Some(timeout);
    config.connection.smb2_only_negotiate = true;
    // DFS referrals lead to other servers Skrin has no sign-in for.
    config.dfs = false;
    config
}

/// Whether a file server answers at `server` at all — asked before anyone
/// types a user name and password for it (owner, 2026-10-04). Connects and
/// agrees on SMB's version, nothing more; signs in to nothing.
pub fn reachable(server: &str) -> io::Result<()> {
    let addr = parse(&format!("{SCHEME}{server}/IPC$"))?;
    let client = Client::new(client_config(addr.port, Duration::from_secs(5)));
    let answered = client.connect(&addr.server).map(|_| ()).map_err(|e| match e {
        // These errors require a reply. Don't tell the user to turn the NAS on.
        smb::Error::NegotiationError(_)
        | smb::Error::InvalidMessage(_)
        | smb::Error::ReceivedErrorMessage(..)
        | smb::Error::UnexpectedMessageStatus(_) => io::Error::new(io::ErrorKind::InvalidData, e.to_string()),
        _ => to_io(e),
    });
    if let Err(e) = client.close() {
        log::debug!("netshare: closing a check: {e}");
    }
    answered
}

/// For the folder browser's typed address.
#[tauri::command]
pub async fn check_server(server: String) -> Result<(), String> {
    crate::jobs::off_main(move || {
        reachable(&server).map_err(|e| {
            crate::log!("network: checking {server}: {e}");
            if e.kind() == io::ErrorKind::InvalidData {
                return format!(
                    "{server} answered, but Skrin could not agree on an SMB version. Check that the drive supports SMB 2 or 3."
                );
            }
            format!(
                "Nothing answers as a network drive at {server}. Check the address, and that the NAS or computer is on."
            )
        })
    })
    .await
}

/// The shares a server offers that a person would pick: its disk shares,
/// not the hidden ones (srvsvc.rs, which says why Skrin asks itself).
pub fn shares(server: &str) -> io::Result<Vec<String>> {
    use smb::{IoctlBuffer, PipeTransceiveRequest};
    let addr = parse(&format!("{SCHEME}{server}/IPC$"))?;
    let connection = connect(&addr)?;
    let pipe = connection.client.open_pipe(&addr.server, "srvsvc").map_err(to_io)?;
    let transceive = |packet: Vec<u8>| -> io::Result<Vec<u8>> {
        let reply = pipe
            .fsctl_with_options(PipeTransceiveRequest::from(IoctlBuffer::from(packet)), crate::srvsvc::MAX_FRAGMENT as u32)
            .map_err(to_io)?;
        let bytes: &[u8] = (*reply).as_ref();
        Ok(bytes.to_vec())
    };
    let answer = transceive(crate::srvsvc::bind())
        .and_then(|ack| crate::srvsvc::check_bind(&ack))
        .and_then(|_| transceive(crate::srvsvc::share_enum(&addr.server)))
        .and_then(|reply| crate::srvsvc::parse_share_enum(&reply));
    if let Err(e) = pipe.close() {
        log::debug!("netshare: closing srvsvc: {e}");
    }
    answer
}

/// The shares on a server, for the folder browser. Fails in words; the
/// browser then asks for the share's name instead.
#[tauri::command]
pub async fn list_shares(server: String) -> Result<Vec<String>, String> {
    crate::jobs::off_main(move || {
        shares(&server).map_err(|e| {
            let words = no_list_words(&server, &e);
            crate::log!("network: {server} gave no list of its shares: {}", status_of(&e));
            words
        })
    })
    .await
}

/// Why there is no list of shares. A server that let the account in and
/// refuses only the list is not asked to be signed in to again: that led
/// back to the form with the same right password, for good. The browser
/// takes the folder's name instead.
fn no_list_words(server: &str, e: &io::Error) -> String {
    match (refused_at(e), e.kind()) {
        (Some(Stage::SignIn), io::ErrorKind::PermissionDenied) => format!("{server} needs a sign-in first: {e}"),
        (Some(Stage::Share), _) | (None, io::ErrorKind::PermissionDenied) => {
            format!("{server} will not list its shares for this user: {e}")
        }
        _ => format!("Skrin could not ask {server} for its shares: {e}"),
    }
}

/// The kept sign-ins are in memory (share_logins.rs). Until then a sign-in
/// waits, a few seconds at most: a scan started as Skrin opens would
/// otherwise find its shares refusing it.
pub fn logins_loaded() {
    let (ready, signal) = &*LOGINS_LOADED;
    *ready.lock().unwrap_or_else(|e| e.into_inner()) = true;
    signal.notify_all();
}

static LOGINS_LOADED: std::sync::LazyLock<(Mutex<bool>, std::sync::Condvar)> =
    std::sync::LazyLock::new(Default::default);

fn wait_for_logins() {
    let (ready, signal) = &*LOGINS_LOADED;
    let guard = ready.lock().unwrap_or_else(|e| e.into_inner());
    let _ = signal.wait_timeout_while(guard, Duration::from_secs(5), |loaded| !*loaded);
}

/// A connection to the share `addr` is on, signed in, made if need be.
fn connect(addr: &Address) -> io::Result<Arc<Server>> {
    wait_for_logins();
    let host = addr.host();
    let (server, login) = {
        let mut s = state();
        let login = s.logins.get(&host).cloned().unwrap_or(Login { user: String::new(), password: String::new() });
        let server = s
            .servers
            .entry(host)
            .or_insert_with(|| {
                let config = client_config(addr.port, TIMEOUT);
                Arc::new(Server {
                    client: Arc::new(Client::new(config)),
                    shares: Mutex::default(),
                })
            })
            .clone();
        (server, login)
    };
    // Outside the state lock: signing in is a network round trip or several,
    // and other servers need not wait for it.
    let mut shares = server.shares.lock().unwrap_or_else(|e| e.into_inner());
    let share = addr.share.to_lowercase();
    if !shares.contains(&share) {
        server.client.share_connect(&addr.share_unc()?, &login.user, login.password).map_err(sign_in_io)?;
        shares.insert(share);
    }
    drop(shares);
    Ok(server)
}

/// Forgets the connection to `addr`'s server, so the next use opens a new one.
fn drop_connection(addr: &Address) {
    state().servers.remove(&addr.host());
}

/// Runs `op` on a connection, once more on a fresh one if the first failed
/// for any reason but the answer itself (not there, not allowed).
fn with_client<T>(addr: &Address, op: impl Fn(&Arc<Server>, &UncPath) -> io::Result<T>) -> io::Result<T> {
    let unc = addr.unc()?;
    match connect(addr).and_then(|s| op(&s, &unc)) {
        Err(e) if !matches!(e.kind(), io::ErrorKind::NotFound | io::ErrorKind::PermissionDenied) => {
            crate::log!("netshare: {}: {e}; connecting afresh", addr.host());
            drop_connection(addr);
            op(&connect(addr)?, &unc)
        }
        other => other,
    }
}

fn read_access() -> FileCreateArgs {
    FileCreateArgs::make_open_existing(FileAccessMask::new().with_generic_read(true))
}

/// Closes a file or folder on the share when it goes out of use. Without
/// this the server keeps it open, and the library warns in the log.
struct Open(Option<Resource>);

impl Drop for Open {
    fn drop(&mut self) {
        let closed = match self.0.take() {
            Some(Resource::File(f)) => f.close(),
            Some(Resource::Directory(d)) => d.close(),
            Some(Resource::Pipe(p)) => p.close(),
            None => Ok(()),
        };
        if let Err(e) = closed {
            log::debug!("netshare: closing: {e}");
        }
    }
}

/// What is in a folder on a share: its files and folders, without `.`/`..`.
pub fn list(path: &str) -> io::Result<Vec<Entry>> {
    let addr = parse(path)?;
    with_client(&addr, |server, unc| {
        let open = Open(Some(server.client.create_file(unc, &read_access()).map_err(to_io)?));
        let Some(Resource::Directory(dir)) = &open.0 else {
            return Err(io::Error::new(io::ErrorKind::NotADirectory, format!("{path} is not a folder")));
        };
        let mut entries = Vec::new();
        for item in dir.query::<smb::FileDirectoryInformation>("*").map_err(to_io)? {
            let item = item.map_err(to_io)?;
            let name = item.file_name.to_string();
            if name == "." || name == ".." {
                continue;
            }
            entries.push(Entry {
                name,
                is_dir: item.file_attributes.directory(),
                size: item.end_of_file,
                modified: SystemTime::from(item.last_write_time),
            });
        }
        Ok(entries)
    })
}

/// One file or folder on a share.
pub fn stat(path: &str) -> io::Result<Entry> {
    let addr = parse(path)?;
    let name = addr.inner.rsplit('/').next().unwrap_or(&addr.share).to_string();
    with_client(&addr, |server, unc| {
        let open = Open(Some(server.client.create_file(unc, &read_access()).map_err(to_io)?));
        let time = |t| SystemTime::from(smb::binrw_util::file_time::FileTime::from(t));
        Ok(match open.0.as_ref().expect("just opened") {
            Resource::File(f) => {
                use smb::resource::GetLen;
                Entry { name: name.clone(), is_dir: false, size: f.get_len().map_err(to_io)?, modified: time(f.modified()) }
            }
            Resource::Directory(d) => Entry { name: name.clone(), is_dir: true, size: 0, modified: time(d.modified()) },
            Resource::Pipe(_) => return Err(io::Error::new(io::ErrorKind::InvalidInput, format!("{path} is not a file"))),
        })
    })
}

// Without LARGE_MTU (in particular on SMB 2.0.2) a read can use only one
// credit. smb-rs sends the whole buffer length, even above MaxReadSize.
const SINGLE_CREDIT: usize = 64 * 1024;

fn read_size(max_read: u32, large_mtu: bool) -> usize {
    let ceiling = if large_mtu { 1 << 20 } else { SINGLE_CREDIT };
    if max_read == 0 { SINGLE_CREDIT } else { ceiling.min(max_read as usize) }
}

/// What one connection negotiated that decides how much a read may ask for.
#[derive(Clone, Copy)]
struct Negotiated {
    max_read: u32,
    large_mtu: bool,
}

impl Negotiated {
    fn of(info: &smb::connection::connection_info::ConnectionInfo) -> Negotiated {
        Negotiated { max_read: info.negotiation.max_read_size, large_mtu: info.negotiation.caps.large_mtu() }
    }
}

/// A file's read block, from the connection it was opened on. Never kept per
/// server: a reconnect (a NAS that was waking, a router that came back on SMB
/// 2.0.2 after 3.x) negotiates again, and a block from before it either
/// crawls at 64 KiB or asks 2.0.2 for 1 MiB reads it refuses (R26-05).
fn block_of(negotiated: Option<Negotiated>) -> usize {
    negotiated.map_or(SINGLE_CREDIT, |n| read_size(n.max_read, n.large_mtu))
}

/// A file on a share, open for reading anywhere in it.
pub struct RemoteFile {
    open: Open,
    len: u64,
    /// The connection it was opened on, kept while it is open: a fresh
    /// connection made for something else (`with_client`) must not close a
    /// film being played on the old one. After `open`, so the file is closed
    /// first.
    _server: Arc<Server>,
    block: usize,
}

impl RemoteFile {
    pub fn len(&self) -> u64 {
        self.len
    }

    /// Reads into `buf` from `pos`; fewer bytes than asked for only at the end.
    pub fn read_at(&self, buf: &mut [u8], pos: u64) -> io::Result<usize> {
        let Some(Resource::File(f)) = &self.open.0 else { unreachable!("opened as a file") };
        let mut done = 0;
        while done < buf.len() {
            let end = buf.len().min(done + self.block);
            let n = f.read_block(&mut buf[done..end], pos + done as u64, None, false)?;
            if n == 0 {
                break;
            }
            done += n;
        }
        Ok(done)
    }
}

/// Opens a file on a share for reading.
pub fn open(path: &str) -> io::Result<RemoteFile> {
    let addr = parse(path)?;
    with_client(&addr, |server, unc| {
        let open = Open(Some(server.client.create_file(unc, &read_access()).map_err(to_io)?));
        let len = match &open.0 {
            Some(Resource::File(f)) => {
                use smb::resource::GetLen;
                f.get_len().map_err(to_io)?
            }
            _ => return Err(io::Error::new(io::ErrorKind::IsADirectory, format!("{path} is a folder"))),
        };
        let block = match &open.0 {
            Some(Resource::File(f)) => block_of(Some(Negotiated::of(f.handle().conn_info()))),
            _ => block_of(None),
        };
        Ok(RemoteFile { open, len, _server: server.clone(), block })
    })
}

/// A whole small file on a share (an `.nfo`, a subtitle), up to `max` bytes.
pub fn read(path: &str, max: u64) -> io::Result<Vec<u8>> {
    let file = open(path)?;
    if file.len() > max {
        return Err(io::Error::new(io::ErrorKind::InvalidData, format!("{path} is larger than {max} bytes")));
    }
    let mut buf = vec![0; file.len() as usize];
    let n = file.read_at(&mut buf, 0)?;
    buf.truncate(n);
    Ok(buf)
}

fn parse(path: &str) -> io::Result<Address> {
    Address::parse(path).ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, format!("not a share address: {path}")))
}

/// Marker in the text of a refused sign-in that the server answered with a
/// guest session (see `sign_in_io`); errors.ts words it.
const GUEST_REFUSED: &str = "sign-in not accepted: the server offered only a guest session";

/// Marker in the text of a sign-in Skrin itself ended, because the server does
/// not sign its replies and did not call the session a guest's; errors.ts words it.
const NOT_SIGNED: &str = "sign-in stopped by Skrin: the server does not sign its replies";

/// A failed sign-in. A server that does not know the user name may fall back
/// to a guest session, whose replies are unsigned; the library refuses those
/// (`NotSigned`) because Skrin never turns signing off. The server did answer,
/// and what it said is "not you": the same as a wrong password, so it is told
/// apart as a refusal, not as an unreachable server.
///
/// A server that signs for nobody gives the same unsigned reply to a right
/// password. Only the server's own word, the guest flag, tells the two apart;
/// without it nothing is said about the password (INBOX 89).
///
/// Which of the two the server refused, the account or the share, goes with
/// the error (`refused_at`). A guest never gets as far as a share: the
/// library ends such a sign-in before it asks for one. So a refused share
/// means the name and password were right.
fn sign_in_io(e: smb::Error) -> io::Error {
    let (stage, e) = match e {
        smb::Error::TreeConnect(e) => (Stage::Share, *e),
        e => (Stage::SignIn, e),
    };
    if let smb::Error::NotSigned { guest } = e {
        let (kind, stage, text) = if guest {
            (io::ErrorKind::PermissionDenied, Stage::SignIn, GUEST_REFUSED)
        } else {
            (io::ErrorKind::InvalidData, Stage::Unsigned, NOT_SIGNED)
        };
        return io::Error::new(kind, Refused { stage, status: None, text: text.to_string() });
    }
    let status = smb_status(&e);
    let e = to_io(e);
    match status {
        Some(_) => io::Error::new(e.kind(), Refused { stage, status, text: e.to_string() }),
        None => e,
    }
}

/// What was refused while Skrin was connecting to a share.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stage {
    /// The user name and password, or the account.
    SignIn,
    /// The share, after the account was let in.
    Share,
    /// The server, by Skrin: its replies are not signed.
    Unsigned,
}

/// A refusal while connecting, inside the `io::Error` that reports it.
#[derive(Debug)]
struct Refused {
    stage: Stage,
    status: Option<u32>,
    text: String,
}

impl std::fmt::Display for Refused {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.text)
    }
}

impl std::error::Error for Refused {}

fn refusal(e: &io::Error) -> Option<&Refused> {
    e.get_ref()?.downcast_ref()
}

/// Where the server refused, if it was a refusal while connecting.
pub fn refused_at(e: &io::Error) -> Option<Stage> {
    refusal(e).map(|r| r.stage)
}

/// The server's status for the log, or the kind of failure where it gave
/// none. Never the error's own text: that is not known to leave out the user.
pub fn status_of(e: &io::Error) -> String {
    match refusal(e) {
        Some(Refused { status: Some(s), .. }) => format!("status 0x{s:08x}"),
        Some(Refused { stage: Stage::Unsigned, .. }) => "its replies are not signed".to_string(),
        Some(_) => "only a guest session offered".to_string(),
        None => format!("no status ({:?})", e.kind()),
    }
}

fn smb_status(e: &smb::Error) -> Option<u32> {
    match e {
        smb::Error::ReceivedErrorMessage(s, _) | smb::Error::UnexpectedMessageStatus(s) => Some(*s),
        _ => None,
    }
}

/// The library's errors as the kinds the rest of Skrin already tells apart:
/// not there, not allowed, anything else.
fn to_io(e: smb::Error) -> io::Error {
    const NOT_FOUND: &[u32] = &[
        0xC000_000F, // NO_SUCH_FILE
        0xC000_0034, // OBJECT_NAME_NOT_FOUND
        0xC000_003A, // OBJECT_PATH_NOT_FOUND
        0xC000_00CC, // BAD_NETWORK_NAME: no such share
    ];
    const DENIED: &[u32] = &[
        0xC000_0022, // ACCESS_DENIED
        0xC000_006D, // LOGON_FAILURE
        0xC000_006E, // ACCOUNT_RESTRICTION
        0xC000_0072, // ACCOUNT_DISABLED
    ];
    let status = smb_status(&e);
    if let smb::Error::IoError(io) = e {
        return io;
    }
    let kind = match status {
        Some(s) if NOT_FOUND.contains(&s) => io::ErrorKind::NotFound,
        Some(s) if DENIED.contains(&s) => io::ErrorKind::PermissionDenied,
        _ => io::ErrorKind::Other,
    };
    io::Error::new(kind, e.to_string())
}

/// A real share for tests, when one is named: `KINEMA_TEST_SHARE` (an
/// `smb://` folder holding at least one folder and one video), signed in with
/// `KINEMA_TEST_SHARE_USER` and `KINEMA_TEST_SHARE_PASSWORD`. None otherwise,
/// and the test passes without it — CI has no NAS. `scripts/android-bench.sh
/// share` makes one.
#[cfg(test)]
pub(crate) fn test_share() -> Option<String> {
    logins_loaded();
    let root = std::env::var("KINEMA_TEST_SHARE").ok()?;
    let addr = Address::parse(&root).expect("KINEMA_TEST_SHARE is an smb:// address");
    set_login(
        &addr.host(),
        &std::env::var("KINEMA_TEST_SHARE_USER").unwrap_or_default(),
        &std::env::var("KINEMA_TEST_SHARE_PASSWORD").unwrap_or_default(),
    );
    Some(root.trim_end_matches('/').to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn addr_of(path: &str) -> Address {
        Address::parse(path).unwrap()
    }

    #[test]
    fn an_unsigned_guest_reply_is_a_refused_sign_in() {
        let e = sign_in_io(smb::Error::NotSigned { guest: true });
        assert_eq!(e.kind(), io::ErrorKind::PermissionDenied);
        assert_eq!(e.to_string(), GUEST_REFUSED);
        // Other invalid messages stay what they were.
        let other = sign_in_io(smb::Error::InvalidMessage("Message not for this session!".to_string()));
        assert_ne!(other.kind(), io::ErrorKind::PermissionDenied);
    }

    /// INBOX 89: the server never said "guest", so nothing is known about the
    /// password, and the sign-in form is not offered again for it.
    #[test]
    fn an_unsigned_reply_alone_is_not_a_refused_sign_in() {
        let unsigned = || smb::Error::NotSigned { guest: false };
        for e in [unsigned(), smb::Error::TreeConnect(Box::new(unsigned()))] {
            let e = sign_in_io(e);
            assert_eq!((e.kind(), refused_at(&e)), (io::ErrorKind::InvalidData, Some(Stage::Unsigned)));
            assert_eq!(e.to_string(), NOT_SIGNED);
            assert_eq!(status_of(&e), "its replies are not signed");
            assert!(no_list_words("nas", &e).starts_with("Skrin could not ask nas for its shares: "));
        }
    }

    /// A real server's replies with the signatures taken off on the way, as a
    /// small server that never signs sends them. Needs `KINEMA_TEST_SHARE`.
    #[test]
    fn a_real_right_password_on_an_unsigned_server_is_not_called_wrong() {
        use std::io::{Read, Write};
        let Some(root) = test_share() else { return };
        let addr = addr_of(&root);
        let (user, password) = login(&addr.host()).unwrap();
        let target = format!("{}:{}", addr.server, addr.port.unwrap_or(445));
        let relay = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let host = relay.local_addr().unwrap().to_string();
        // What Skrin says of signing in each SESSION_SETUP: 3, enabled and required.
        let (says, said) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            for client in relay.incoming().flatten() {
                let server = std::net::TcpStream::connect(&target).unwrap();
                let (mut from, mut to) = (client.try_clone().unwrap(), server.try_clone().unwrap());
                let says = says.clone();
                std::thread::spawn(move || {
                    let mut size = [0u8; 4];
                    while from.read_exact(&mut size).is_ok() {
                        let mut request = vec![0u8; u32::from_be_bytes(size) as usize];
                        if from.read_exact(&mut request).is_err() {
                            break;
                        }
                        if request.len() > 67 && request.starts_with(b"\xFESMB") && request[12] == 1 {
                            let _ = says.send(request[67]);
                        }
                        if to.write_all(&size).and_then(|_| to.write_all(&request)).is_err() {
                            break;
                        }
                    }
                });
                let (mut from, mut to) = (server, client);
                std::thread::spawn(move || {
                    let mut size = [0u8; 4];
                    while from.read_exact(&mut size).is_ok() {
                        let mut reply = vec![0u8; u32::from_be_bytes(size) as usize];
                        if from.read_exact(&mut reply).is_err() {
                            break;
                        }
                        if reply.len() >= 64 && reply.starts_with(b"\xFESMB") {
                            reply[16] &= !0x08; // SMB2_FLAGS_SIGNED
                            reply[48..64].fill(0); // the signature
                        }
                        if to.write_all(&size).and_then(|_| to.write_all(&reply)).is_err() {
                            break;
                        }
                    }
                });
            }
        });
        set_login(&host, &user, &password);
        let right = try_sign_in(&host).unwrap_err();
        assert_eq!((refused_at(&right), right.to_string().as_str()), (Some(Stage::Unsigned), NOT_SIGNED));
        let said: Vec<u8> = said.try_iter().collect();
        assert!(!said.is_empty() && said.iter().all(|mode| *mode == 3), "{said:?}");
        // A wrong one is still the server's own refusal, signed or not.
        set_login(&host, &user, "wrong");
        let wrong = try_sign_in(&host).unwrap_err();
        assert_eq!((refused_at(&wrong), status_of(&wrong).as_str()), (Some(Stage::SignIn), "status 0xc000006d"));
        // A name the server does not know, where it makes a guest of it.
        set_login(&host, "nobody-by-that-name", "wrong");
        let guest = try_sign_in(&host).unwrap_err();
        assert_eq!(refused_at(&guest), Some(Stage::SignIn), "{guest}");
        forget_login(&host);
        eprintln!("right: {right}\nwrong: {wrong}\nunknown name: {guest}");
    }

    fn refused(status: u32, stage: Stage) -> io::Error {
        let e = smb::Error::UnexpectedMessageStatus(status);
        sign_in_io(match stage {
            Stage::Share => smb::Error::TreeConnect(Box::new(e)),
            _ => e,
        })
    }

    /// INBOX 89: the same status from the account and from the share.
    #[test]
    fn a_refused_share_is_not_a_refused_account() {
        for stage in [Stage::SignIn, Stage::Share] {
            let e = refused(0xC000_0022, stage);
            assert_eq!((e.kind(), refused_at(&e)), (io::ErrorKind::PermissionDenied, Some(stage)));
            assert_eq!(status_of(&e), "status 0xc0000022");
            assert!(e.to_string().contains("(0xc0000022)"), "the status stays in the words: {e}");
        }
        // A guest is refused as an account wherever it shows.
        let unsigned = || smb::Error::NotSigned { guest: true };
        for e in [unsigned(), smb::Error::TreeConnect(Box::new(unsigned()))] {
            let e = sign_in_io(e);
            assert_eq!((refused_at(&e), e.to_string().as_str()), (Some(Stage::SignIn), GUEST_REFUSED));
        }
        // A server with no IPC$, one that does not know the request, one out of
        // resources: any status about the share comes after the account.
        for status in [0xC000_00CC, 0xC000_00BB, 0xC000_0002, 0xC000_009A] {
            assert_eq!(refused_at(&refused(status, Stage::Share)), Some(Stage::Share));
            assert_eq!(refused_at(&refused(status, Stage::SignIn)), Some(Stage::SignIn));
        }
        // No answer is no refusal, at the share as at the account.
        let lost = || smb::Error::ConnectionStopped;
        let gone = || smb::Error::IoError(io::ErrorKind::ConnectionReset.into());
        let late = || smb::Error::OperationTimeout(smb::error::TimedOutTask::ReceiveNextMessage, Duration::from_secs(1));
        for e in [lost(), gone(), late()] {
            assert_eq!(refused_at(&sign_in_io(e)), None);
        }
        for e in [lost(), gone(), late()] {
            assert_eq!(refused_at(&sign_in_io(smb::Error::TreeConnect(Box::new(e)))), None);
        }
    }

    #[test]
    fn only_a_refused_account_is_asked_to_sign_in_again() {
        let words = |e| no_list_words("nas", &e);
        assert!(words(refused(0xC000_006D, Stage::SignIn)).starts_with("nas needs a sign-in first: "));
        assert!(words(refused(0xC000_0022, Stage::Share)).starts_with("nas will not list its shares for this user: "));
        assert!(words(refused(0xC000_00CC, Stage::Share)).starts_with("nas will not list its shares for this user: "));
        // Let in to IPC$, refused the pipe or the list itself.
        let pipe = to_io(smb::Error::UnexpectedMessageStatus(0xC000_0022));
        assert!(words(pipe).starts_with("nas will not list its shares for this user: "));
        assert!(words(to_io(smb::Error::ConnectionStopped)).starts_with("Skrin could not ask nas for its shares: "));
    }

    /// Against a real server that requires signing and maps unknown users to
    /// guest (Samba: `server signing = mandatory`, `map to guest = Bad User`),
    /// named in `KINEMA_TEST_GUEST_SERVER` (`host:port`), with a real user in
    /// `KINEMA_TEST_SHARE_USER` / `KINEMA_TEST_SHARE_PASSWORD`. Passes without it.
    #[test]
    fn a_wrong_user_name_on_a_signing_server_is_a_refused_sign_in() {
        let Ok(server) = std::env::var("KINEMA_TEST_GUEST_SERVER") else { return };
        logins_loaded();
        set_login(&server, "nobody-by-that-name", "wrong");
        let e = try_sign_in(&server).expect_err("a user the server does not know must be refused");
        eprintln!("wrong user: kind {:?}: {e}", e.kind());
        assert_eq!(e.kind(), io::ErrorKind::PermissionDenied, "{e}");
        let user = std::env::var("KINEMA_TEST_SHARE_USER").unwrap_or_default();
        let pass = std::env::var("KINEMA_TEST_SHARE_PASSWORD").unwrap_or_default();
        if !user.is_empty() {
            set_login(&server, &user, &pass);
            try_sign_in(&server).expect("the real user signs in");
        }
    }

    #[test]
    fn reads_fit_the_negotiated_connection() {
        assert_eq!(read_size(1 << 20, false), 65536);
        assert_eq!(read_size(65536, true), 65536);
        assert_eq!(read_size(256 << 10, true), 256 << 10);
        assert_eq!(read_size(8 << 20, true), 1 << 20);
        assert_eq!(read_size(0, true), 65536);
    }

    /// R26-05: each file opened takes the block of the negotiation it was
    /// opened on, on the same server entry, in the order a session meets them.
    #[test]
    fn the_read_block_follows_each_connection_not_the_first() {
        let smb3 = Some(Negotiated { max_read: 8 << 20, large_mtu: true });
        let smb202 = Some(Negotiated { max_read: 1 << 20, large_mtu: false });
        // b: 3.1.1 with LARGE_MTU, then the router restarts and answers 2.0.2.
        let opens: Vec<usize> = [smb3, smb202].into_iter().map(block_of).collect();
        assert_eq!(opens, vec![1 << 20, 64 << 10]);
        // a: the first open had no negotiation to read (the NAS was waking).
        let opens: Vec<usize> = [None, smb3].into_iter().map(block_of).collect();
        assert_eq!(opens, vec![64 << 10, 1 << 20]);
        // Nothing on a server entry can hold a block from an earlier connection.
        let server = Server { client: Arc::new(Client::new(client_config(None, TIMEOUT))), shares: Mutex::default() };
        let Server { client: _, shares: _ } = &server;
    }

    /// An older router (#46) picks 2.0.2 straight away. Exercise the real
    /// client without a NAS, credentials or even a session setup.
    #[test]
    fn address_check_accepts_smb_202_and_still_offers_smb_3() {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let host = listener.local_addr().unwrap().to_string();
        let router = std::thread::spawn(move || {
            let (mut socket, _) = listener.accept().unwrap();
            socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let mut size = [0; 4];
            socket.read_exact(&mut size).unwrap();
            let size = u32::from_be_bytes(size) as usize;
            assert!((100..=65536).contains(&size));
            let mut request = vec![0; size];
            socket.read_exact(&mut request).unwrap();
            assert_eq!(&request[..4], b"\xfeSMB");
            // NEGOTIATE has a 64-byte header, 36 fixed bytes, then dialects.
            let count = u16::from_le_bytes([request[66], request[67]]) as usize;
            let (dialects, _) = request[100..100 + 2 * count].as_chunks::<2>();
            assert!(dialects.contains(&0x0202u16.to_le_bytes()));
            assert!(dialects.contains(&0x0311u16.to_le_bytes()));
            // Signing enabled and required: SambaGo leaves the sign-in unsigned
            // for a client that only says "enabled" (INBOX 89).
            assert_eq!(request[68] & 3, 3);

            let mut reply = [0u8; 128];
            reply[..4].copy_from_slice(b"\xfeSMB");
            reply[4] = 64; // header size
            reply[14] = 1; // one credit
            reply[16] = 1; // server to client
            reply[24..32].copy_from_slice(&request[24..32]); // message id
            reply[64] = 65; // NEGOTIATE response structure size
            reply[66] = 1; // signing enabled
            reply[68..70].copy_from_slice(&0x0202u16.to_le_bytes());
            for limit in reply[92..104].as_chunks_mut::<4>().0 {
                limit.copy_from_slice(&65536u32.to_le_bytes());
            }
            reply[120] = 128; // empty security buffer at the end
            socket.write_all(&(reply.len() as u32).to_be_bytes()).unwrap();
            socket.write_all(&reply).unwrap();
            // Keep the socket alive while the worker delivers the response.
            // The address check closes it without sending any credentials.
            assert_eq!(socket.read(&mut [0]).unwrap(), 0);
        });
        reachable(&host).unwrap();
        router.join().unwrap();
    }

    #[test]
    fn addresses_are_taken_apart() {
        assert_eq!(
            Address::parse("smb://nas/films/Some Film (2001)/film.mkv"),
            Some(Address { server: "nas".into(), port: None, share: "films".into(), inner: "Some Film (2001)/film.mkv".into() })
        );
        assert_eq!(
            Address::parse("SMB://10.0.2.2:4450/films/"),
            Some(Address { server: "10.0.2.2".into(), port: Some(4450), share: "films".into(), inner: String::new() })
        );
        // A server alone is not a place a file can be.
        assert_eq!(Address::parse("smb://nas/films\\A Film\\a.nfo").unwrap().inner, "A Film/a.nfo");
        assert_eq!(Address::parse("smb://nas"), None);
        assert_eq!(Address::parse("smb://nas:x/films"), None);
        assert_eq!(Address::parse("/storage/films"), None);
        assert!(is_share_path("smb://nas/films"));
        assert!(!is_share_path("C:\\films"));
    }

    /// A slow link, made here: a relay to the real share that passes the
    /// server's answers on in pieces, with a pause longer than the SMB
    /// library's 100 ms poll between them. The library lost its place in
    /// the middle of a message like this (an emulator's network did it),
    /// until the patched copy in vendor/.
    #[test]
    fn a_slow_link_loses_nothing() {
        use std::io::{Read, Write};
        use std::net::{TcpListener, TcpStream};
        let Some(root) = test_share() else { return };
        let addr = Address::parse(&root).unwrap();
        let target = format!("{}:{}", addr.server, addr.port.unwrap_or(445));
        let relay = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = relay.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for client in relay.incoming().flatten() {
                let server = TcpStream::connect(&target).unwrap();
                let (mut c_in, mut s_out) = (client.try_clone().unwrap(), server.try_clone().unwrap());
                std::thread::spawn(move || std::io::copy(&mut c_in, &mut s_out));
                let (mut s_in, mut c_out) = (server, client);
                std::thread::spawn(move || {
                    let mut buf = vec![0; 300 * 1024];
                    while let Ok(n) = s_in.read(&mut buf) {
                        if n == 0 || c_out.write_all(&buf[..n]).is_err() {
                            break;
                        }
                        std::thread::sleep(Duration::from_millis(150));
                    }
                });
            }
        });
        let slow_host = format!("127.0.0.1:{port}");
        let (user, password) = {
            let s = state();
            let l = s.logins.get(&addr.host()).cloned().unwrap();
            (l.user, l.password)
        };
        set_login(&slow_host, &user, &password);
        let slow_root = format!("smb://{slow_host}/{}/{}", addr.share, addr.inner);
        let fast_root = root.clone();

        // The first video, and the same 3 MiB of it read both ways.
        let mut dir = (fast_root.clone(), slow_root.clone());
        let (fast, slow) = loop {
            let entries = list(&dir.0).unwrap();
            if let Some(v) = entries.iter().find(|e| !e.is_dir && e.size > 4 << 20) {
                break (format!("{}/{}", dir.0, v.name), format!("{}/{}", dir.1, v.name));
            }
            let sub = &entries.iter().find(|e| e.is_dir).expect("a video over 4 MiB below").name;
            dir = (format!("{}/{sub}", dir.0), format!("{}/{sub}", dir.1));
        };
        let mut expected = vec![0; 3 << 20];
        open(&fast).unwrap().read_at(&mut expected, 1 << 20).unwrap();
        let mut got = vec![0; 3 << 20];
        let n = open(&slow).unwrap().read_at(&mut got, 1 << 20).unwrap();
        assert_eq!(n, got.len());
        assert!(got == expected, "the same bytes over the slow link");
        // And the connection still answers after it.
        assert!(stat(&slow).is_ok());
    }

    /// A file well past 16 MiB, read end to end from a real share and
    /// checked by hash (#44: RouterOS reads over 16 MB). Named by
    /// `KINEMA_TEST_SHARE_BIG` (an `smb://` file) and its SHA-256 in
    /// `KINEMA_TEST_SHARE_BIG_SHA256`; passes without them.
    #[test]
    fn a_real_share_reads_a_big_file_to_the_last_byte() {
        use sha2::{Digest, Sha256};
        let (Some(_), Ok(big), Ok(want)) =
            (test_share(), std::env::var("KINEMA_TEST_SHARE_BIG"), std::env::var("KINEMA_TEST_SHARE_BIG_SHA256"))
        else {
            return;
        };
        let file = open(&big).unwrap();
        assert!(file.len() > 32 << 20, "a file over 32 MiB, not {}", file.len());
        let mut hash = Sha256::new();
        let mut buf = vec![0; std::env::var("KINEMA_TEST_SHARE_BIG_CHUNK").ok().and_then(|v| v.parse().ok()).unwrap_or(1 << 20)];
        let (mut pos, mut tail) = (0u64, Vec::new());
        while pos < file.len() {
            let n = file.read_at(&mut buf, pos).unwrap_or_else(|e| panic!("the read at {pos} failed: {e}"));
            assert!(n > 0, "the read stopped at {pos} of {}", file.len());
            hash.update(&buf[..n]);
            tail = buf[..n].to_vec();
            pos += n as u64;
        }
        assert_eq!(pos, file.len());
        let got: String = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(got, want.to_lowercase(), "the bytes read are the bytes stored");
        // A seek to the last block gives the same bytes as the walk did.
        let at = file.len() - tail.len() as u64;
        let mut again = vec![0; tail.len()];
        assert_eq!(file.read_at(&mut again, at).unwrap(), tail.len());
        assert!(again == tail);
        // And a read straddling 16 MiB.
        let mut across = vec![0; buf.len()];
        assert_eq!(file.read_at(&mut across, (16 << 20) - 512).unwrap(), across.len());
    }

    /// Against a real share, when one is named (`test_share`).
    #[test]
    fn a_real_share_lists_reads_and_says_what_is_missing() {
        let Some(root) = test_share() else { return };
        let root = root.as_str();
        // Several at once on a fresh sign-in: the library's own sign-in
        // crashed when two ran together on one connection.
        let at_once: Vec<_> = (0..8)
            .map(|_| {
                let root = root.to_string();
                std::thread::spawn(move || list(&root).map(|e| e.len()))
            })
            .collect();
        for t in at_once {
            t.join().expect("no crash").unwrap();
        }
        let entries = list(root).unwrap();
        assert!(entries.iter().any(|e| e.is_dir), "{entries:?}");

        // The first video anywhere below, by walking down.
        let mut dir = root.to_string();
        let video = loop {
            let entries = list(&dir).unwrap();
            if let Some(v) = entries.iter().find(|e| !e.is_dir && crate::scanner::is_video(std::path::Path::new(&e.name))) {
                break format!("{dir}/{}", v.name);
            }
            let sub = entries.iter().find(|e| e.is_dir).expect("a folder with a video below it");
            dir = format!("{dir}/{}", sub.name);
        };
        let found = stat(&video).unwrap();
        assert!(!found.is_dir && found.size > 0);
        assert!(found.modified > SystemTime::UNIX_EPOCH);

        let file = open(&video).unwrap();
        assert_eq!(file.len(), found.size);
        let mut head = vec![0; 4];
        assert_eq!(file.read_at(&mut head, 0).unwrap(), 4);
        // A video's first bytes say what it is (Matroska: 1A 45 DF A3).
        assert_ne!(head, [0; 4]);
        // Past the end, nothing; across it, what there is.
        assert_eq!(file.read_at(&mut head, found.size).unwrap(), 0);
        assert_eq!(file.read_at(&mut head, found.size - 2).unwrap(), 2);

        // Read by several at once, as a player opening a film does (the
        // start and the end of it): every byte as it is in the file.
        let whole = read(&video, 1 << 30).unwrap();
        let readers: Vec<_> = (0..4)
            .map(|i| {
                let video = video.clone();
                std::thread::spawn(move || {
                    let file = open(&video).unwrap();
                    let mut out = vec![0; file.len() as usize];
                    let mut pos = (i * 1_000_003) as u64 % file.len();
                    for _ in 0..2 {
                        while pos < file.len() {
                            let end = (pos as usize + (1 << 20)).min(out.len());
                            let n = file.read_at(&mut out[pos as usize..end], pos).unwrap();
                            pos += n as u64;
                        }
                        pos = 0;
                    }
                    out
                })
            })
            .collect();
        for r in readers {
            assert!(r.join().expect("no crash") == whole, "the same bytes");
        }

        // A server that is there answers the check; a port with nothing on it does not.
        assert!(reachable(&addr_of(root).host()).is_ok());
        assert!(reachable("127.0.0.1:9").is_err());

        // The server names its shares, the test share among them.
        let share_list = shares(&addr_of(root).host()).unwrap();
        assert!(share_list.contains(&addr_of(root).share), "{share_list:?}");
        assert!(!share_list.iter().any(|s| s.ends_with('$')), "{share_list:?}");

        assert_eq!(stat(&format!("{root}/no such file.mkv")).unwrap_err().kind(), io::ErrorKind::NotFound);
        assert_eq!(list(&format!("{root}/no such folder")).unwrap_err().kind(), io::ErrorKind::NotFound);
    }
}
