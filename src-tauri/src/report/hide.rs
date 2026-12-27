//! What a report leaves out: which films someone has, and whose home it is.
//!
//! A log names films, folders, servers, accounts and addresses on almost every
//! line, and people were asked to read it through before sending it. Now each
//! is replaced by a stand-in, the same one for the same thing all through one
//! report (`name3`, `server1`), so a line can still be followed from file to
//! file. What a fault can hang on is kept: the separators, the drive letter,
//! how a name is built (`<x.x.####.2160p.HDR>`), the season and episode, the
//! file type. `D:\/name1\name2<x (####)>.mkv` still shows the doubled
//! separator that broke GitHub #88.
//!
//! Names are found two ways, as neither is enough alone: by where they stand
//! (a path, an address, mpv's track and tag lines, Skrin's own sentences about
//! a network drive), which also catches films that have left the library and
//! drives that never let Skrin in; and by the library's own list, for a title
//! in the middle of a sentence. When it is not clear where a name ends, more is
//! hidden rather than less.

use std::collections::{HashMap, HashSet};
use std::path::Path;

/// File types that end a name.
const MEDIA: &[&str] = &[
    "mkv", "mp4", "m4v", "avi", "mov", "wmv", "ts", "m2ts", "mts", "webm", "mpg", "mpeg", "flv", "ogm", "vob", "iso",
    "bdmv", "mpls", "3gp", "divx", "ogv", "strm", "srt", "ass", "ssa", "sub", "idx", "sup", "vtt", "nfo", "jpg", "jpeg",
    "rmvb", "png", "webp", "tbn", "mp3", "flac", "ogg", "opus", "m4a", "aac", "wav", "mka", "mks", "edl", "part",
];

/// Codes for how a film is stored, which are no title: kept wherever they stand.
const CODES: &[&str] = &[
    "uhd", "hdr", "hdr10", "hdr10plus", "hdr10p", "sdr", "hlg", "dv", "dovi", "hevc", "avc", "x264", "x265", "h264", "h265", "av1", "vc1", "mpeg2",
    "xvid", "divx", "10bit", "8bit", "12bit", "4k", "8k", "3d", "sbs", "hsbs", "fsbs", "hou", "htab", "bluray", "bdrip", "brrip", "bdremux", "remux",
    "webrip", "webdl", "hdtv", "dvd", "dvdrip", "atmos", "truehd", "dts", "dtshd", "dtsx", "hd", "dd", "ddp", "dd2", "ddp2", "dd5", "ddp5", "dd7", "ddp7",
    "ac3", "eac3", "aac", "aac2", "aac5", "flac", "pcm", "lpcm", "mp3", "subs", "vobsub", "vobsubs", "sdh", "pgs", "srt", "subrip", "opensubtitles",
];

/// Ordinary words for how a library is laid out. Each could be in a title, or be one, so they are kept only where the whole name is made of them.
const LAYOUT: &[&str] = &[
    "season", "episode", "chapter", "part", "disc", "disk", "cd", "special", "specials", "extras", "featurettes", "trailer", "trailers", "sample",
    "movies", "movie", "films", "film", "filmer", "tv", "shows", "show", "series", "serier", "media", "video", "videos", "plex", "jellyfin", "emby", "kodi",
    "library", "users", "downloads", "download", "documents", "desktop", "storage", "emulated", "sdcard", "stream", "bdmv", "playlist", "backup",
    "clipinf", "certificate", "poster", "fanart", "backdrop", "banner", "logo", "folder", "tvshow", "theme", "sub", "subtitle", "subtitles", "web",
];

/// The same for a track's name, and for what follows the film's name in a subtitle file.
const TRACK: &[&str] = &[
    "dolby", "vision", "digital", "plus", "with", "ma", "hra", "opus", "stereo", "mono", "surround", "audio", "sound", "track", "forced", "cc", "ass", "signs",
    "songs", "and", "full", "commentary", "default", "multi", "dual", "core", "original", "for", "the", "hearing", "impaired", "non",
    "en", "eng", "english", "no", "nor", "nob", "norwegian", "norsk", "sv", "swe", "swedish", "da", "dan", "danish", "fi", "fin", "finnish", "de",
    "ger", "deu", "german", "fr", "fre", "fra", "french", "es", "spa", "spanish", "it", "ita", "italian", "pt", "por", "portuguese", "nl", "dut",
    "nld", "dutch", "pl", "pol", "polish", "ru", "rus", "russian", "ja", "jpn", "japanese", "ko", "kor", "korean", "zh", "chi", "zho", "chinese",
    "hi", "hin", "hindi", "ar", "ara", "arabic", "tr", "tur", "turkish", "und", "latin", "american", "brazilian", "canadian", "european",
    "simplified", "traditional",
];

/// Languages a subtitle file is named by alone (`English.srt`, `2_English.srt`).
const LANGUAGES: &[&str] = &[
    "english", "norwegian", "norsk", "swedish", "danish", "finnish", "german", "french", "spanish", "italian", "portuguese", "dutch", "polish",
    "russian", "japanese", "korean", "chinese", "hindi", "arabic", "turkish",
];

/// File types that are subtitles.
const SUBTITLES: &[&str] = &["srt", "ass", "ssa", "sub", "idx", "sup", "vtt"];

/// Addresses Skrin itself asks (src/trust/whatLeaves.json); any other host is somebody's own.
const SERVICES: &[&str] = &[
    "themoviedb.org", "tmdb.org", "tvmaze.com", "wikidata.org", "wikipedia.org", "wikimedia.org", "imdb.com", "imdbws.com", "omdbapi.com",
    "theintrodb.org", "introdb.app", "opensubtitles.com", "opensubtitles.org", "simkl.com", "simkl.in", "trakt.tv", "github.com", "githubusercontent.com", "youtube.com",
    "youtube-nocookie.com", "youtu.be", "ytimg.com", "skrin.org", "localhost", "w3.org",
];

/// Query values that name no film.
const KEPT_QUERIES: &[&str] = &[
    "language", "languages", "page", "append_to_response", "include_image_language", "include_adult", "external_source", "type", "order_by",
    "order_direction", "embed",
];

/// Account names that are nobody's in particular; hiding them would only maim the text.
const COMMON_ACCOUNTS: &[&str] = &["admin", "administrator", "user", "guest", "root", "public", "owner", "anonymous", "test"];

/// Words the log is built of, and the summary read by (report.rs). A drive of
/// such a name is hidden where a sentence or a path names it, not elsewhere.
const LOG_WORDS: &[&str] =
    &["skrin", "kinema", "rust", "error", "warn", "started", "closed", "shown", "the", "network", "netshare", "server"];

/// What a sentence of Skrin's names.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Named {
    Server,
    Person,
    /// Several, with ", " between them.
    People,
    Folder,
    Path,
}

/// Sentences that name something after the first text and before one of the
/// others; with none, up to where that part of the line ends.
/// From netshare.rs, share_logins.rs, import_watched.rs, errors.ts and the SMB
/// library. A drive that refused the sign-in is known from these alone (INBOX
/// 102). Tests below read those files: a new sentence has to be told here.
const NAMED: &[(Named, &str, &[&str])] = &[
    (Named::Server, "network: checking ", &[": "]),
    (Named::Server, "network: signing in to ", &[": "]),
    (Named::Server, "network: the sign-in for ", &[" could not be unlocked", " is kept until Skrin closes"]),
    (Named::Server, "network: ", &[" took the sign-in, and not IPC$", " gave no list of its shares"]),
    (Named::Server, "netshare: ", &[": "]),
    (Named::Server, "Nothing answers as a network drive at ", &[". Check the address"]),
    (Named::Server, "Skrin could not ask ", &[" for its shares"]),
    (Named::Server, "Could not reach ", &[": "]),
    (Named::Server, "Couldn’t reach ", &[". Check the connection"]),
    (Named::Server, "Connecting to ", &[" failed because of a fault in Skrin"]),
    (Named::Server, "Invalid address: ", &[]),
    (Named::Server, "That user is switched off on ", &[". Use another user"]),
    (Named::Server, "That user is locked on ", &[" after too many"]),
    (Named::Server, "That user’s password on ", &[" has to be changed"]),
    (Named::Server, "That folder or file is not on ", &[" any more"]),
    (Named::Server, "Another program on ", &[" has that file open"]),
    (Named::Person, "The server has no user called ", &[".\n"]),
    (Named::People, "The server has several users (", &["): type whose history"]),
    (Named::Folder, " has no shared folder called “", &["”"]),
    (Named::Path, "ResourceHandle for '", &["' ("]),
    // The other device's own name, from copying.rs.
    (Named::Server, "copy: received a library from ", &[" ("]),
    (Named::Server, "copy: a wrong code from ", &[", "]),
    (Named::Server, "copy: took in the library of ", &[": "]),
];

/// The problems of the scan at start, as Browse.tsx writes them: a list of
/// texts, most of them a film's or a show's title and then what went wrong.
/// The film may have left the library since.
const SCAN_PROBLEMS: &str = "startup scan problems: [";
/// Those that begin with something else.
const NO_TITLE_FIRST: &[&str] = &[
    "files unread: ", "could not read: ", "videos gone: ", "folder now empty: ", "reading files: ", "measuring pictures: ",
    "intro detection: ", "Worth a look: ", "Error: ", "TypeError: ",
];
/// How what went wrong begins. A title can hold ": " itself.
const REASONS: &[&str] =
    &["TMDB", "TVmaze", "OMDb", "IMDb", "Skrin", "HTTP", "Could ", "could ", "Error", "error ", "Failed", "failed", "TypeError"];

/// How much of a scan's problem is the title before it.
fn title_of_problem(problem: &str) -> Option<usize> {
    if NO_TITLE_FIRST.iter().any(|p| problem.starts_with(p)) {
        return None;
    }
    let ends = || problem.match_indices(": ").map(|(i, _)| i);
    ends().find(|i| REASONS.iter().any(|r| problem[i + 2..].starts_with(r))).or_else(|| ends().last())
}

/// `\\n` as JSON writes a new line, where a path begins right after it: it ends
/// the path before it, and the `n` is no part of the next one.
fn escaped_line_end(text: &str) -> bool {
    let Some(next) = text.strip_prefix("\\n") else { return false };
    let mut chars = next.chars();
    let (first, second, third) = (chars.next(), chars.next(), chars.next());
    next.starts_with('/')
        || next.starts_with("\\\\")
        || (first.is_some_and(|c| c.is_ascii_alphabetic()) && second == Some(':') && third.is_some_and(|c| "/\\".contains(c)))
        || ["smb://", "nfs://", "file://", "ftp://", "sftp://"].iter().any(|s| next.starts_with(s))
}

/// Sentences that begin with a server's name, by what follows it.
const SERVER_FIRST: &[&str] = &[
    " refused the sign-in: ",
    " needs a sign-in first: ",
    " will not list its shares",
    " answered, but Skrin could not agree on an SMB version",
    " answered, but it does not sign its replies",
    " let Skrin in, but ",
    " has no shared folder ",
    " did not accept that user name and password",
    " does not let that user sign in",
    " closed the connection. Try again",
    " refused with an error Skrin has no words for",
];

/// What those sentences say where they know no name.
const NO_NAME: &[&str] = &["the network drive", "the server", "the service"];

/// Folders of the system or of programs: what is in them is wanted.
const SYSTEM_WINDOWS: &[&str] = &["windows", "program files", "program files (x86)", "programdata"];
const SYSTEM_UNIX: &[&str] =
    &["usr", "etc", "lib", "lib64", "proc", "sys", "dev", "opt", "bin", "sbin", "var", "tmp", "system", "vendor", "product", "apex", "data", "app", "nix", "snap"];
/// Where Linux and Android put people's own files.
const MEDIA_UNIX: &[&str] = &["home", "mnt", "media", "run", "storage", "sdcard", "srv", "volumes", "root"];

#[derive(Default)]
pub struct Hider {
    /// The home folder, in each way it is written.
    homes: Vec<String>,
    /// Skrin's own folder, with the home folder already replaced.
    own: Option<String>,
    /// Stand-ins given so far: kind and what it stands for → number.
    given: HashMap<(&'static str, String), usize>,
    count: HashMap<&'static str, usize>,
    /// Whole paths the library knows, in [`plain`]'s form.
    paths: HashSet<String>,
    /// Names from the library by their first word, longest first.
    titles: HashMap<String, Vec<String>>,
    /// Single words that name a computer or a person, lower case.
    words: HashMap<String, &'static str>,
}

impl Hider {
    pub fn new(home: Option<&Path>, own: Option<&Path>) -> Self {
        let mut hider = Hider::default();
        if let Some(home) = home {
            let home = home.to_string_lossy();
            let home = home.trim_end_matches(['/', '\\']);
            if home.len() >= 3 {
                hider.homes = vec![home.replace('\\', "\\\\"), home.to_string(), home.replace('\\', "/")];
                hider.homes.dedup();
                if let Some(user) = home.rsplit(['/', '\\']).next() {
                    hider.know_word(user, "person");
                }
            }
        }
        if let Some(own) = own {
            let own = hider.without_home(&own.to_string_lossy());
            hider.own = Some(plain(&own));
        }
        hider
    }

    /// A folder or file of the library.
    pub fn know_path(&mut self, path: &str) {
        if let Some(server) = server_of(path) {
            self.know_word(server, "server");
        }
        let path = self.without_home(path);
        self.paths.insert(plain(path.trim_end_matches(['/', '\\'])));
    }

    /// A film, a show, an episode, a file's name.
    pub fn know_title(&mut self, title: &str) {
        let title = title.trim();
        let Some(first) = first_word(title) else { return };
        if title.chars().count() < 2 {
            return;
        }
        let title = &title[title.find(first).unwrap_or(0)..];
        let all = self.titles.entry(first.to_string()).or_default();
        if !all.iter().any(|t| t == title) {
            all.push(title.to_string());
            all.sort_by_key(|t| std::cmp::Reverse(t.len()));
        }
    }

    /// One word naming a computer (`server`) or somebody (`person`).
    pub fn know_word(&mut self, word: &str, kind: &'static str) {
        let word = word.trim().to_lowercase();
        let word = word.split(':').next().unwrap_or("").trim_end_matches('.');
        let short = word.chars().count() < 3;
        if !short && !common_word(word) && !LOG_WORDS.contains(&word) && !COMMON_ACCOUNTS.contains(&word) && word.parse::<std::net::IpAddr>().is_err() && !is_service(word) {
            self.words.entry(word.to_string()).or_insert(kind);
        }
    }

    /// The servers and people a log names, before any log is hidden: one named
    /// in an old session only can stand by itself in a newer one.
    pub fn learn(&mut self, log: &str) {
        for mark in ["smb://", "\\\\"] {
            for (at, _) in log.match_indices(mark) {
                let rest = log[at + mark.len()..].trim_start_matches('\\');
                let end = rest.find(|c: char| !(c.is_alphanumeric() || "-_.:@".contains(c))).unwrap_or(rest.len());
                // As in `known_thing`: `\\n` in quoted code is no server.
                if end > 0 && rest[end..].starts_with(['/', '\\']) {
                    self.know_word(rest[..end].rsplit('@').next().unwrap_or(""), "server");
                }
            }
        }
        for line in log.lines() {
            // As `line` is given it, without the time.
            let line = line.split_once("][").map_or(line, |(_, rest)| rest);
            for (from, to, what) in names_in_sentences(line) {
                match what {
                    Named::Server => self.know_word(&line[from..to], "server"),
                    Named::Person => self.know_word(&line[from..to], "person"),
                    Named::People => line[from..to].split(", ").for_each(|n| self.know_word(n, "person")),
                    Named::Folder | Named::Path => {}
                }
            }
        }
    }

    /// What is said for a name that stands at `from..to` of a sentence.
    fn named(&mut self, what: Named, name: &str) -> String {
        match what {
            Named::Server => self.host(name),
            Named::Person => self.word("person", name),
            Named::People => name.split(", ").map(|n| self.word("person", n)).collect::<Vec<_>>().join(", "),
            Named::Folder => self.name(name),
            Named::Path => self.hidden_path(name),
        }
    }

    /// A name's stand-in, of the kind it is known as elsewhere.
    fn word(&mut self, kind: &'static str, name: &str) -> String {
        let kind = self.words.get(&name.to_lowercase()).copied().unwrap_or(kind);
        self.stand_in(kind, name)
    }

    /// The same stand-in for the same thing, whatever its case.
    fn stand_in(&mut self, kind: &'static str, what: &str) -> String {
        let key = (kind, what.to_lowercase());
        let n = match self.given.get(&key) {
            Some(n) => *n,
            None => {
                let next = self.count.entry(kind).or_insert(0);
                *next += 1;
                self.given.insert(key, *next);
                *next
            }
        };
        format!("{kind}{n}")
    }

    /// One line of a log.
    pub fn line(&mut self, line: &str) -> String {
        // Shader code and what the graphics card said: no name is ever in it, and
        // it is full of `/*pos*/`.
        if line.contains("/libplacebo] ") {
            return self.without_home(line);
        }
        let line = self.without_home(line);
        let line = self.players_words(&line);
        let line = self.scan(&line);
        self.loose_files(&line)
    }

    fn without_home(&self, text: &str) -> String {
        let mut text = text.to_string();
        for home in &self.homes {
            text = replace_folder(&text, home, "~");
        }
        text
    }

    // ---- mpv's lines that say a name by where it stands

    fn players_words(&mut self, line: &str) -> String {
        let after = |mark: &str| line.find(mark).map(|at| at + mark.len());
        if let Some(at) = after("+ segment uid ") {
            return format!("{}(left out)", &line[..at]);
        }
        for mark in ["| + title: ", "|  + Name: "] {
            if let Some(at) = after(mark) {
                return format!("{}{}", &line[..at], self.track(&line[at..]));
            }
        }
        if line.contains("][mkv] Chapter ") {
            if let Some(at) = after(", ") {
                return format!("{}{}", &line[..at], self.track(&line[at..]));
            }
        }
        if let Some(tag) = after("[display-tags]  ") {
            if let Some(value) = line[tag..].find(": ").map(|i| tag + i + 2) {
                return format!("{}{}", &line[..value], self.track(&line[value..]));
            }
        }
        if ["--vid=", "--aid=", "--sid="].iter().any(|t| line.contains(t)) {
            if let (Some(from), Some(to)) = (line.find('\''), line.rfind('\'')) {
                if from < to {
                    return format!("{}'{}'{}", &line[..from], self.track(&line[from + 1..to]), &line[to + 1..]);
                }
            }
        }
        // `title="…"` of a command, `media-title=… -> 1` of a property.
        for (mark, end) in [("title=\"", "\""), ("title=", " -> "), ("title\", value=\"", "\"")] {
            if let Some(from) = after(mark) {
                if let Some(to) = line[from..].find(end).map(|i| from + i) {
                    return format!("{}{}{}", &line[..from], self.track(&line[from..to]), &line[to..]);
                }
            }
        }
        line.to_string()
    }

    // ---- everything else, from left to right

    fn scan(&mut self, line: &str) -> String {
        let mut out = String::with_capacity(line.len());
        let mut at = 0;
        let mut before: Option<char> = None;
        let mut named = names_in_sentences(line).into_iter().peekable();
        while at < line.len() {
            let rest = &line[at..];
            // One inside a path went with the path.
            while named.next_if(|(from, ..)| *from < at).is_some() {}
            if let Some((_, to, what)) = named.next_if(|(from, ..)| *from == at) {
                out.push_str(&self.named(what, &line[at..to]));
                before = line[at..to].chars().next_back();
                at = to;
                continue;
            }
            if before != Some('\\') && escaped_line_end(rest) {
                out.push_str("\\n");
                before = Some('\n');
                at += 2;
                continue;
            }
            let c = rest.chars().next().unwrap_or(' ');
            let starts = !before.is_some_and(|b| b.is_alphanumeric() || b == '_');
            if let Some((used, said)) = self.known_thing(line, at, before, c, starts) {
                out.push_str(&said);
                before = rest[..used].chars().next_back();
                at += used;
                continue;
            }
            // Past a whole word at once: nothing starts in the middle of one.
            let word = if c.is_alphanumeric() { word_len(rest) } else { c.len_utf8() };
            out.push_str(&rest[..word]);
            before = rest[..word].chars().next_back();
            at += word;
        }
        out
    }

    /// Something to hide that begins at `at`: how much of the line it is, and what is said instead.
    fn known_thing(&mut self, line: &str, at: usize, before: Option<char>, c: char, starts: bool) -> Option<(usize, String)> {
        let rest = &line[at..];
        if c == '~' && rest[1..].starts_with(['/', '\\']) {
            return Some(self.path(rest, before));
        }
        // `\\nas\films`, and with every backslash doubled as JSON has it. Not `\\.\DISPLAY1`.
        if c == '\\' && before != Some('\\') {
            let slashes = rest.bytes().take_while(|b| *b == b'\\').count();
            if (slashes == 2 || slashes == 4) && rest[slashes..].starts_with(char::is_alphanumeric) {
                let name = &rest[slashes..];
                let end = name.find(|c: char| !(c.is_alphanumeric() || "-_.".contains(c))).unwrap_or(name.len());
                // Only with a share after it: `\\n` in quoted code is no server.
                if name[end..].starts_with('\\') {
                    return Some(self.path(rest, before));
                }
            }
        }
        if c == '/' && before.is_none_or(|b| b.is_whitespace() || "\"'(=:,[`".contains(b)) {
            let first = rest[1..].split(['/', ' ', '"', '\'', '?', ':', ')']).next().unwrap_or("").to_lowercase();
            if first.is_empty() {
                return None;
            }
            let files = SYSTEM_UNIX.contains(&first.as_str()) || MEDIA_UNIX.contains(&first.as_str());
            if files || self.known_prefix(rest).is_some() || media_end(rest).is_some() {
                return Some(self.path(rest, before));
            }
            // `-Dprefix=/build/…`, how mpv was built.
            if before == Some('=') {
                return None;
            }
            // `TMDB /movie/123?…`: part of a web address.
            let end = rest.find(|c: char| c.is_whitespace() || "\"'():,".contains(c)).unwrap_or(rest.len());
            return Some((end, self.web_path(&rest[..end], false)));
        }
        if !starts {
            return None;
        }
        if c.is_ascii_alphabetic() {
            if rest[1..].starts_with(":\\") || (rest[1..].starts_with(":/") && !rest[1..].starts_with("://")) {
                return Some(self.path(rest, before));
            }
            if let Some(scheme) = rest.find("://").filter(|i| *i <= 6 && rest[..*i].bytes().all(|b| b.is_ascii_alphabetic())) {
                return Some(match &rest[..scheme] {
                    "http" | "https" | "ws" | "wss" => self.web_address(rest, scheme + 3),
                    "smb" | "file" | "nfs" | "bd" | "dvd" | "ftp" | "sftp" => self.path(rest, before),
                    _ => return None,
                });
            }
        }
        if c.is_ascii_hexdigit() || c == ':' {
            let end = rest.find(|c: char| !(c.is_ascii_hexdigit() || ".:-".contains(c))).unwrap_or(rest.len());
            let token = rest[..end].trim_end_matches(['.', ':', '-']);
            let whole = !rest[token.len()..].starts_with(|c: char| c.is_alphanumeric() || c == '_');
            if whole {
                if let Some(said) = self.address(token) {
                    return Some((token.len(), said));
                }
            }
        }
        if !c.is_alphanumeric() {
            return None;
        }
        let word = &rest[..word_len(rest)];
        if let Some(found) = self.email(rest) {
            return Some(found);
        }
        if let Some(found) = self.title(rest, word, before) {
            return Some(found);
        }
        // A computer's name can hold `-` and `.`: the longest that is known,
        // so `attic-nas` is found in `attic-nas.local` too.
        if !self.words.is_empty() {
            let mut end = rest.find(|c: char| !(c.is_alphanumeric() || "-_.".contains(c))).unwrap_or(rest.len());
            while end >= word.len() {
                let candidate = &rest[..end];
                if let Some(kind) = self.words.get(&candidate.to_lowercase()).copied() {
                    return Some((end, self.stand_in(kind, candidate)));
                }
                end = candidate.rfind(['-', '_', '.']).unwrap_or(0);
            }
        }
        let digits = word.bytes().all(|b| b.is_ascii_digit());
        let id = (word.len() >= 8 && word.starts_with("tt") && word[2..].bytes().all(|b| b.is_ascii_digit()))
            || (word.len() >= 5 && word.starts_with('Q') && word[1..].bytes().all(|b| b.is_ascii_digit()))
            || (digits && word.len() >= 2 && names_an_id(&line[..at]));
        if id {
            return Some((word.len(), self.stand_in("id", word)));
        }
        let long = word.len() >= 28 && word.is_ascii() && !digits && word.bytes().any(|b| b.is_ascii_digit());
        long.then(|| (word.len(), self.stand_in("code", word)))
    }

    /// An address on a network. A home's own and the internet's are told apart, as faults hang on it.
    fn address(&mut self, token: &str) -> Option<String> {
        let (host, port) = match token.rsplit_once(':') {
            Some((host, port)) if !host.contains(':') && !port.is_empty() => (host, format!(":{port}")),
            _ => (token, String::new()),
        };
        if let Ok(v4) = host.parse::<std::net::Ipv4Addr>() {
            if v4.is_loopback() || v4.is_unspecified() || v4.is_broadcast() {
                return None;
            }
            let kind = if v4.is_private() || v4.is_link_local() { "home-address" } else { "internet-address" };
            return Some(self.stand_in(kind, host) + &port);
        }
        let pairs = |sep: char| {
            let parts: Vec<&str> = token.split(sep).collect();
            parts.len() == 6 && parts.iter().all(|p| p.len() == 2 && p.bytes().all(|b| b.is_ascii_hexdigit()))
        };
        if pairs(':') || pairs('-') {
            return Some(self.stand_in("hardware-address", token));
        }
        if token.matches(':').count() >= 2 && token.bytes().any(|b| b.is_ascii_digit()) {
            if let Ok(v6) = token.parse::<std::net::Ipv6Addr>() {
                if !v6.is_loopback() && !v6.is_unspecified() {
                    let near = matches!(v6.segments()[0] & 0xfe00, 0xfc00 | 0xfe00);
                    return Some(self.stand_in(if near { "home-address" } else { "internet-address" }, token));
                }
            }
        }
        None
    }

    fn email(&mut self, rest: &str) -> Option<(usize, String)> {
        let end = rest.find(|c: char| !(c.is_alphanumeric() || "._%+-@".contains(c))).unwrap_or(rest.len());
        let token = rest[..end].trim_end_matches(['.', '-']);
        let (local, domain) = token.split_once('@')?;
        let (_, last) = domain.rsplit_once('.')?;
        let real = local.chars().any(char::is_alphabetic) && last.len() >= 2 && last.chars().all(char::is_alphabetic);
        real.then(|| (token.len(), self.stand_in("email", token)))
    }

    /// A name from the library's own list. One word alone ("Heat") is also a
    /// word of our own sentences, so it counts only where it stands as a name.
    fn title(&mut self, rest: &str, word: &str, before: Option<char>) -> Option<(usize, String)> {
        let found = self.titles.get(word)?.iter().find(|t| {
            let Some(after) = rest.strip_prefix(t.as_str()) else { return false };
            let next = after.chars().next();
            if next.is_some_and(char::is_alphanumeric) {
                return false;
            }
            let several = t.chars().count() >= 6 && t.contains([' ', '.', '_', '-']);
            several
                || (before.is_some_and(|b| "\"'‘“«".contains(b))
                    && next.is_none_or(|n| "\"'’”»:".contains(n) || after.starts_with(" (")))
        })?;
        let found = found.clone();
        let said = if media_end(&found) == Some(found.len()) { self.name(&found) } else { self.stand_in("title", &found) };
        Some((found.len(), said))
    }

    // ---- web addresses

    fn web_address(&mut self, rest: &str, host_at: usize) -> (usize, String) {
        let end = rest.find(|c: char| c.is_whitespace() || "\"'<>),;]}`".contains(c)).unwrap_or(rest.len());
        let address = &rest[..end];
        let host_end = address[host_at..].find(['/', '?', '#']).map_or(end, |i| host_at + i);
        // A name and password can stand before the host.
        let host = address[host_at..host_end].rsplit('@').next().unwrap_or("");
        let path = &address[host_end..];
        let mut out = address[..host_at].to_string();
        if host.starts_with("asset.localhost") {
            let real = percent_decoded(path.trim_start_matches('/'));
            let real = self.without_home(&real);
            out.push_str("asset.localhost/");
            out.push_str(&self.path(&real, Some('"')).1);
            return (end, out);
        }
        out.push_str(&self.host(host));
        // The page's own scripts, for a stack trace, and Skrin's releases.
        if host.contains("tauri.localhost") || host.ends_with("github.com") || path.is_empty() {
            out.push_str(path);
            return (end, out);
        }
        let pages = ["wikipedia.org", "imdb.com", "youtu.be", "youtube.com", "trakt.tv", "simkl.com"].iter().any(|h| host.ends_with(h));
        out.push_str(&self.web_path(path, pages));
        (end, out)
    }

    fn host(&mut self, host: &str) -> String {
        // `user:password@server`: neither may be read.
        if let Some((_, server)) = host.rsplit_once('@') {
            return format!("login@{}", self.host(server));
        }
        // `[fe80::1]:445`: the colons inside are not a port's.
        if let Some((inner, port)) = host.strip_prefix('[').and_then(|h| h.split_once(']')) {
            let said = self.address(inner).unwrap_or_else(|| self.stand_in("home-address", inner));
            return format!("[{said}]{port}");
        }
        if host.matches(':').count() > 1 {
            return self.address(host).unwrap_or_else(|| self.stand_in("home-address", host));
        }
        let name = host.split(':').next().unwrap_or("");
        if is_service(name) || name == "127.0.0.1" {
            return host.to_string();
        }
        if let Some(said) = self.address(host) {
            return said;
        }
        let port = &host[name.len()..];
        format!("{}{port}", self.word("server", name.trim_end_matches('.')))
    }

    /// `/3/movie/550?query=…`: what was asked is kept, about which film is not.
    fn web_path(&mut self, path: &str, pages: bool) -> String {
        let (path, query) = path.split_once('?').map_or((path, None), |(p, q)| (p, Some(q)));
        let mut out = String::new();
        for (n, part) in path.split('/').enumerate() {
            if n > 0 {
                out.push('/');
            }
            let (stem, end) = match part.rsplit_once('.') {
                Some((s, e)) if MEDIA.contains(&e) => (s, &part[s.len()..]),
                _ => (part, ""),
            };
            let digits = stem.bytes().any(|b| b.is_ascii_digit());
            let size = stem.len() <= 5 && stem.starts_with(['w', 'h', 'v']) && stem[1..].bytes().all(|b| b.is_ascii_digit());
            let plain = (!digits && stem.len() <= 24 && !stem.contains('%')) || size || stem.len() == 1;
            if stem.is_empty() || (plain && !(pages && n > 1)) {
                out.push_str(part);
            } else {
                out.push_str(&self.stand_in("id", stem));
                out.push_str(end);
            }
        }
        if let Some(query) = query {
            for (n, pair) in query.split('&').enumerate() {
                out.push(if n == 0 { '?' } else { '&' });
                match pair.split_once('=') {
                    Some((key, value)) if !KEPT_QUERIES.contains(&key) && !value.is_empty() && value != "…" => {
                        out.push_str(key);
                        out.push('=');
                        out.push_str(&self.stand_in("asked", value));
                    }
                    _ => out.push_str(pair),
                }
            }
        }
        out
    }

    // ---- paths

    /// The longest start of `rest` the library knows as a path.
    fn known_prefix(&self, rest: &str) -> Option<usize> {
        if self.paths.is_empty() {
            return None;
        }
        let mut limit = rest.len().min(1000);
        while !rest.is_char_boundary(limit) {
            limit -= 1;
        }
        let mut ends: Vec<usize> = rest[..limit].char_indices().filter(|(_, c)| !c.is_alphanumeric()).map(|(i, _)| i).collect();
        ends.push(limit);
        ends.into_iter().rev().find(|end| *end > 1 && self.paths.contains(&plain(&rest[..*end])))
    }

    fn path(&mut self, rest: &str, before: Option<char>) -> (usize, String) {
        let end = self.path_end(rest, before);
        (end, self.hidden_path(&rest[..end]))
    }

    /// Where a path that begins `rest` ends. Names hold spaces, commas and
    /// brackets, so a quote is trusted first, then the library, then a file
    /// type, and last the punctuation of a sentence.
    fn path_end(&self, rest: &str, before: Option<char>) -> usize {
        let closing = match before {
            Some('"') => Some('"'),
            Some('“') => Some('”'),
            Some('«') => Some('»'),
            Some('‘') => Some('’'),
            Some('`') => Some('`'),
            _ => None,
        };
        if let Some(end) = closing.and_then(|c| rest.find(c)) {
            return end;
        }
        let known = self.known_prefix(rest);
        if let Some(end) = known.filter(|end| !rest[*end..].starts_with(['/', '\\'])) {
            return end;
        }
        // The next thing in the line that cannot be in this path.
        let mut stop = rest.len();
        for mark in ["\"", "; ", " -> ", " → ", " | ", ": ", "\t"] {
            if let Some(i) = rest.get(3..).and_then(|r| r.find(mark)).map(|i| i + 3) {
                stop = stop.min(i);
            }
        }
        if let Some((i, _)) = rest[..stop].match_indices("\\n").find(|(i, _)| !rest[..*i].ends_with('\\') && escaped_line_end(&rest[*i..])) {
            stop = i;
        }
        let mut open = 0i32;
        for (i, c) in rest[..stop].char_indices() {
            match c {
                '(' | '[' | '{' => open += 1,
                ')' | ']' | '}' if open == 0 => {
                    stop = i;
                    break;
                }
                ')' | ']' | '}' => open -= 1,
                _ => {}
            }
        }
        if let Some(end) = media_end(&rest[..stop]) {
            return end;
        }
        if before == Some('\'') {
            if let Some((i, _)) = rest[..stop]
                .match_indices('\'')
                .find(|(i, _)| !rest[i + 1..].starts_with(|c: char| c.is_alphanumeric() || c == ' '))
            {
                return i;
            }
        }
        rest[..stop].trim_end_matches([':', ',', '.', ' ']).len()
    }

    fn hidden_path(&mut self, path: &str) -> String {
        let form = plain(path);
        if let Some(own) = &self.own {
            if form.strip_prefix(own.as_str()).is_some_and(|r| r.is_empty() || r.starts_with('/')) {
                return path.to_string();
            }
        }
        let media = media_end(path) == Some(path.len());
        let mut parts = form.split('/').filter(|p| !p.is_empty());
        let (first, second) = (parts.next().unwrap_or(""), parts.next().unwrap_or(""));
        let drive = first.len() == 2 && first.ends_with(':');
        let system = (drive && SYSTEM_WINDOWS.contains(&second))
            || (first == "~" && ["appdata", ".local", ".config", ".cache", ".var"].contains(&second))
            || (form.starts_with('/') && !form.starts_with("//") && SYSTEM_UNIX.contains(&first) && !(first == "data" && second == "media"));
        if system && !media {
            return path.to_string();
        }
        let mut out = String::with_capacity(path.len());
        let mut left = path;
        // `/home`, `/mnt`, `/storage/emulated`: where, not what.
        if form.starts_with('/') && !form.starts_with("//") && (MEDIA_UNIX.contains(&first) || first == "data") {
            let at = 1 + path[1..].find('/').unwrap_or(path.len() - 1);
            out.push_str(&left[..at]);
            left = &left[at..];
            if first == "storage" && left.starts_with("/emulated/0") {
                out.push_str("/emulated/0");
                left = &left["/emulated/0".len()..];
            }
        }
        if let Some(at) = left.find("://") {
            out.push_str(&left[..at + 3]);
            left = &left[at + 3..];
            let end = left.find(['/', '\\']).unwrap_or(left.len());
            if path.starts_with("smb") || path.starts_with("nfs") || path.contains("ftp") {
                let host = left[..end].rsplit('@').next().unwrap_or("");
                out.push_str(&self.host(host));
                self.know_word(host, "server");
                left = &left[end..];
            }
        } else if left.starts_with("\\\\") || left.starts_with("//") {
            let slashes = left.find(|c| c != '\\' && c != '/').unwrap_or(left.len());
            out.push_str(&left[..slashes]);
            left = &left[slashes..];
            let end = left.find(['/', '\\']).unwrap_or(left.len());
            out.push_str(&self.host(&left[..end]));
            self.know_word(&left[..end], "server");
            left = &left[end..];
        }
        while !left.is_empty() {
            let part = left.find(['/', '\\']).unwrap_or(left.len());
            let name = &left[..part];
            let drive = name.len() == 2 && name.ends_with(':');
            if name.is_empty() || drive || name == "~" || name == "." || name == ".." || (system && kept_part(name)) {
                out.push_str(name);
            } else {
                out.push_str(&self.name(name));
            }
            left = &left[part..];
            let slashes = left.find(|c| c != '\\' && c != '/').unwrap_or(left.len());
            out.push_str(&left[..slashes]);
            left = &left[slashes..];
        }
        out
    }

    /// A film's or folder's name: a stand-in and how the name is built.
    fn name(&mut self, name: &str) -> String {
        let (stem, end) = match name.rsplit_once('.') {
            Some((stem, end)) if MEDIA.contains(&end.to_lowercase().as_str()) && !stem.is_empty() => (stem, &name[stem.len()..]),
            _ => (name, ""),
        };
        let subtitle = end.get(1..).is_some_and(|e| SUBTITLES.contains(&e.to_lowercase().as_str()));
        self.built_name(name, stem, end, if subtitle { Place::Subtitle } else { Place::File })
    }

    /// A track's, chapter's or tag's name.
    fn track(&mut self, name: &str) -> String {
        self.built_name(name, name, "", Place::Track)
    }

    fn built_name(&mut self, name: &str, stem: &str, end: &str, place: Place) -> String {
        match built(stem, place) {
            None => name.to_string(),
            Some(shape) => {
                let stand_in = self.stand_in("name", stem.trim());
                if shape == "x" { format!("{stand_in}{end}") } else { format!("{stand_in}<{shape}>{end}") }
            }
        }
    }

    /// A file named without its folder ("after opening Some.Film.mkv") that
    /// the library no longer knows: hidden back to where the sentence begins.
    fn loose_files(&mut self, line: &str) -> String {
        let mut out = String::with_capacity(line.len());
        let mut left = line;
        while let Some(end) = media_end_where(left, |stem| stem.ends_with(|c: char| !c.is_whitespace() && c != '>' && c != '*') && !said_already(stem)) {
            let after = |mark: &str| left[..end].rfind(mark).map(|i| i + mark.len());
            // After these comes the whole name, whatever is in it.
            let from = ["opening ", "could not add "].iter().filter_map(|m| after(m)).max().unwrap_or_else(|| {
                let mut from = 0;
                for mark in [": ", "] ", "\"", "'", "“", "‘", "(", "=", "/", "\\"] {
                    // `Name (1995).mkv`: closed again, it is in the name.
                    if let Some(i) = after(mark).filter(|i| mark != "(" || !left[*i..end].contains(')')) {
                        from = from.max(i);
                    }
                }
                from
            });
            out.push_str(&left[..from]);
            out.push_str(&self.name(&left[from..end]));
            left = &left[end..];
        }
        out.push_str(left);
        out
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Place {
    File,
    Subtitle,
    Track,
}

/// How a name is built, `None` when nothing in it says which film it is.
/// Every word is an `x` however long it was, and every digit a `#`, so the
/// name cannot be guessed back.
fn built(stem: &str, place: Place) -> Option<String> {
    let mut parts: Vec<(&str, Kept)> = Vec::new();
    let mut before = String::new();
    let mut at = 0;
    while at < stem.len() {
        let rest = &stem[at..];
        let c = rest.chars().next().unwrap_or(' ');
        if !c.is_alphanumeric() {
            parts.push((&rest[..c.len_utf8()], Kept::Always));
            at += c.len_utf8();
            continue;
        }
        let after_digit = stem[..at].ends_with(|c: char| c.is_ascii_digit());
        let channels = !after_digit
            && ["1.0", "2.0", "2.1", "5.1", "6.1", "7.1"]
                .iter()
                .any(|n| rest.starts_with(n) && !rest[3..].starts_with(|c: char| c.is_ascii_digit()));
        if channels {
            parts.push((&rest[..3], Kept::Always));
            at += 3;
            continue;
        }
        let word = &rest[..word_len(rest)];
        let lower = word.to_lowercase();
        let digits = word.bytes().all(|b| b.is_ascii_digit());
        // `Season 2`, and the second half of `DDP5.1`.
        let numbered = digits && word.len() <= 3 && ["season", "episode"].contains(&before.as_str());
        let half = digits && word.len() == 1 && before.starts_with(['a', 'd']) && is_code(&before) && stem[..at].ends_with('.');
        // `Film.en.forced.srt`: the language is not the film.
        let ending = place == Place::Subtitle && at > 0 && stem[..at].ends_with(['.', '_', '-']) && TRACK.contains(&lower.as_str());
        let kept = if is_code(&lower) || numbered || half || ending {
            Kept::Always
        } else if LAYOUT.contains(&lower.as_str())
            || (place == Place::Track && TRACK.contains(&lower.as_str()))
            || (place == Place::Subtitle && LANGUAGES.contains(&lower.as_str()))
            || (digits && word.len() <= 3 && ["chapter", "part", "disc", "disk", "cd", "track"].contains(&before.as_str()))
        {
            Kept::AmongOthers
        } else {
            Kept::Never
        };
        if numbered {
            // The word before the number, too.
            if let Some(word) = parts.iter_mut().rev().find(|(p, _)| p.starts_with(char::is_alphanumeric)) {
                word.1 = Kept::Always;
            }
        }
        parts.push((word, kept));
        before = lower;
        at += word.len();
    }
    if parts.iter().all(|(_, kept)| *kept != Kept::Never) {
        return None;
    }
    let mut out = String::new();
    for (part, kept) in parts {
        if kept == Kept::Always {
            out.push_str(part);
        } else if part.bytes().all(|b| b.is_ascii_digit()) {
            out.extend(std::iter::repeat_n('#', part.len().min(6)));
        } else {
            out.push(if part.is_ascii() { 'x' } else { 'ü' });
        }
    }
    Some(out)
}

#[derive(Clone, Copy, PartialEq)]
enum Kept {
    Always,
    AmongOthers,
    Never,
}

/// [`CODES`], resolutions, and seasons with episodes.
fn is_code(word: &str) -> bool {
    if CODES.contains(&word) {
        return true;
    }
    if let Some(lines) = word.strip_suffix(['p', 'i']) {
        return (3..=4).contains(&lines.len()) && lines.bytes().all(|b| b.is_ascii_digit());
    }
    // s01, e02, s01e02, s01e02e03
    let mut numbers = 0;
    let mut left = word;
    while let Some(rest) = left.strip_prefix(['s', 'e']) {
        let n = rest.bytes().take_while(u8::is_ascii_digit).count();
        if n == 0 || n > 4 {
            return false;
        }
        left = &rest[n..];
        numbers += 1;
    }
    numbers > 0 && left.is_empty()
}

/// A word our own sentences use.
fn common_word(word: &str) -> bool {
    is_code(word) || LAYOUT.contains(&word) || TRACK.contains(&word)
}

fn kept_part(name: &str) -> bool {
    let name = name.to_lowercase();
    SYSTEM_UNIX.contains(&name.as_str()) || SYSTEM_WINDOWS.contains(&name.as_str())
}

fn is_service(host: &str) -> bool {
    let host = host.to_lowercase();
    SERVICES.iter().any(|s| host == *s || host.strip_suffix(s).is_some_and(|h| h.ends_with('.')))
}

/// Whether the number that follows `before` is a film's number at a service.
fn names_an_id(before: &str) -> bool {
    let from = before.char_indices().rev().nth(17).map_or(0, |(i, _)| i);
    let near = before[from..].to_lowercase();
    ["tmdb", "imdb", "tvdb", "tvmaze"].iter().any(|s| {
        near.rfind(s).is_some_and(|i| !near[i..].contains("http") && near[i + s.len()..].chars().all(|c| "_-:=\" (idsome#".contains(c)))
    }) || near.ends_with("fetched subtitle ")
}

/// Where a sentence of Skrin's names a server, a person or a folder: from, to
/// and which, in order. A server named once is found again further on in the
/// line, however short or ordinary its name.
fn names_in_sentences(line: &str) -> Vec<(usize, usize, Named)> {
    let mut found: Vec<(usize, usize, Named)> = Vec::new();
    // mpv's own log says none of them, and is by far the longest.
    if line.starts_with('[') {
        return found;
    }
    let mut add = |from: usize, to: usize, what: Named| {
        let name = &line[from..to];
        let placeholder = NO_NAME.contains(&name.to_lowercase().as_str());
        if !name.trim().is_empty() && !placeholder && !found.iter().any(|(f, t, _)| from < *t && *f < to) {
            found.push((from, to, what));
        }
    };
    if let Some(at) = line.find(SCAN_PROBLEMS) {
        let mut at = at + SCAN_PROBLEMS.len();
        while let Some(from) = line[at..].find('"').map(|i| at + i + 1) {
            let mut escaped = false;
            let to = line[from..]
                .find(|c| {
                    let ends = c == '"' && !escaped;
                    escaped = c == '\\' && !escaped;
                    ends
                })
                .map_or(line.len(), |i| from + i);
            if let Some(title) = title_of_problem(&line[from..to]) {
                add(from, from + title, Named::Folder);
            }
            at = (to + 1).min(line.len());
        }
    }
    for (what, mark, ends) in NAMED {
        for (at, _) in line.match_indices(mark) {
            let from = at + mark.len();
            let rest = &line[from..];
            let to = match *ends {
                [] => Some(rest.find([';', ',', ')', '"']).unwrap_or(rest.trim_end().len())),
                // The end of the line, and its full stop.
                [".\n"] => Some(rest.trim_end().trim_end_matches('.').len()),
                _ => ends.iter().filter_map(|e| rest.find(e)).min(),
            };
            if let Some(to) = to {
                add(from, from + to, *what);
            }
        }
    }
    for mark in SERVER_FIRST {
        for (to, _) in line.match_indices(mark) {
            let from = [": ", "] ", ". ", "; ", "(", "“", "\""].iter().filter_map(|b| line[..to].rfind(b).map(|i| i + b.len())).max();
            add(from.unwrap_or(0), to, Named::Server);
        }
    }
    let servers: Vec<(usize, &str)> = found.iter().filter(|f| f.2 == Named::Server).map(|f| (f.1, &line[f.0..f.1])).collect();
    for (end, name) in servers {
        let name = name.split(':').next().unwrap_or(name);
        for (i, _) in line[end..].match_indices(name).filter(|_| !name.is_empty()) {
            let (from, to) = (end + i, end + i + name.len());
            let whole = !line[..from].ends_with(char::is_alphanumeric) && !line[to..].starts_with(char::is_alphanumeric);
            if whole && !found.iter().any(|(f, t, _)| from < *t && *f < to) {
                found.push((from, to, Named::Server));
            }
        }
    }
    found.sort_by_key(|f| f.0);
    found
}

fn server_of(path: &str) -> Option<&str> {
    let rest = path.strip_prefix("smb://").or_else(|| path.strip_prefix("\\\\"))?;
    rest.split(['/', '\\']).next().filter(|s| !s.is_empty() && !s.starts_with(['?', '.']))
}

/// A path to compare: forward slashes, one at a time, in lower case. A
/// server's two at the front stay.
fn plain(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    for c in path.chars() {
        let c = if c == '\\' { '/' } else { c };
        if c == '/' && out.ends_with('/') && out.len() > 1 {
            continue;
        }
        out.extend(c.to_lowercase());
    }
    out
}

fn first_word(text: &str) -> Option<&str> {
    let from = text.find(char::is_alphanumeric)?;
    Some(&text[from..from + word_len(&text[from..])])
}

/// Bytes of the letters and digits `text` begins with.
fn word_len(text: &str) -> usize {
    text.find(|c: char| !c.is_alphanumeric()).unwrap_or(text.len())
}

/// Where the first file name in `text` ends: after a file type nothing more of a name follows.
fn media_end(text: &str) -> Option<usize> {
    media_end_where(text, |_| true)
}

fn media_end_where(text: &str, wanted: impl Fn(&str) -> bool) -> Option<usize> {
    text.match_indices('.').find_map(|(dot, _)| {
        let word = word_len(&text[dot + 1..]);
        let end = dot + 1 + word;
        let ends = !text[end..].starts_with(['.', '-', '_', '/', '\\', '[', '(']);
        (word > 0 && word <= 5 && ends && MEDIA.contains(&text[dot + 1..end].to_ascii_lowercase().as_str()) && wanted(&text[..dot]))
            .then_some(end)
    })
}

/// `stem` ends in a stand-in, or in a file of Skrin's own named by a number.
fn said_already(stem: &str) -> bool {
    // `(name3)` is one, `Heat (1995)` is not: a number alone only as a whole name.
    let stem = stem.trim_end_matches([')', ']', '}', '\'', '"']);
    let from = stem.rfind(|c: char| !c.is_alphanumeric()).map_or(0, |i| i + stem[i..].chars().next().map_or(1, char::len_utf8));
    let letters = stem[from..].trim_end_matches(|c: char| c.is_ascii_digit());
    match letters {
        "" => stem[..from].is_empty() || stem[..from].ends_with(['/', '\\']),
        _ => ["name", "title", "id"].contains(&letters),
    }
}

/// `folder` in `text` replaced by `with` where a whole folder of that name stands.
fn replace_folder(text: &str, folder: &str, with: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut from = 0;
    let bytes = text.as_bytes();
    let needle = folder.as_bytes();
    let mut at = 0;
    while at + needle.len() <= bytes.len() {
        let here = &bytes[at..at + needle.len()];
        let same = if cfg!(windows) { here.eq_ignore_ascii_case(needle) } else { here == needle };
        if same && text.is_char_boundary(at) && text.is_char_boundary(at + needle.len()) && !text[at + needle.len()..].starts_with(|c: char| c.is_alphanumeric() || "-_".contains(c)) {
            out.push_str(&text[from..at]);
            out.push_str(with);
            at += needle.len();
            from = at;
        } else {
            at += 1;
        }
    }
    out.push_str(&text[from..]);
    out
}

fn percent_decoded(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let hex = bytes.get(at + 1..at + 3).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        match (bytes[at], hex) {
            (b'%', Some(byte)) => {
                out.push(byte);
                at += 3;
            }
            (byte, _) => {
                out.push(byte);
                at += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hider() -> Hider {
        let mut h = Hider::new(Some(Path::new(r"C:\Users\Someone")), Some(Path::new(r"C:\Users\Someone\AppData\Roaming\com.kinema.app")));
        h.know_path(r"D:\Media\A Quiet Film, Again (1999)");
        h.know_path(r"\\attic\stuff");
        h.know_title("A Quiet Film");
        h.know_title("Quiet");
        h
    }

    fn hide(line: &str) -> String {
        hider().line(line)
    }

    #[test]
    fn a_path_keeps_its_build_and_loses_its_names() {
        assert_eq!(
            hide(r"file-loaded for D:\Movies\Some Film (1999)\Some.Film.1999.2160p.HDR-GRP.mkv, not D:\/Movies\Some Film (1999)\x.mkv: left alone"),
            r"file-loaded for D:\Movies\name1<x x (####)>\name2<x.x.####.2160p.HDR-x>.mkv, not D:\/Movies\name1<x x (####)>\name3.mkv: left alone"
        );
        assert_eq!(hide(r"open D:\TV\Great Show\Season 2\Great Show S02E05.mkv"), r"open D:\TV\name1<x x>\Season 2\name2<x x S02E05>.mkv");
    }

    /// The list of a scan's problems is JSON: its line ends are a backslash and an n.
    #[test]
    fn every_unread_file_of_a_scan_is_hidden() {
        for (a, b) in [
            ("/mnt/m/Anna/a.mp4", "/mnt/m/Berit Wedding/b.mp4"),
            ("smb://nas/m/Anna/a.mp4", "smb://nas/m/Berit Wedding/b.mp4"),
            ("D:\\\\m\\\\Anna\\\\a.mp4", "D:\\\\m\\\\Berit Wedding\\\\b.mp4"),
            ("/mnt/m/Anna/a.mp4", "/mnt/m/Heat (1995)/Heat (1995)"),
        ] {
            let line = format!("WARN] startup scan problems: [\"files unread: 3 :: {a}\\n{b}\\n{a}\"]");
            let out = Hider::default().line(&line);
            for name in ["Anna", "Berit", "Wedding", "Heat"] {
                assert!(!out.contains(name), "{out}");
            }
            assert!(out.starts_with("WARN] startup scan problems: [\"files unread: 3 :: "), "{out}");
        }
    }

    /// Titles there are hidden by where they stand: the library may not have them any more.
    #[test]
    fn a_title_a_scan_had_trouble_with_is_hidden_without_the_library() {
        let line = r#"WARN] startup scan problems: ["Secret Film: TMDB could not be reached: timeout","Secret: The Return: TMDB said 500","Secret \"Two\": odd","12: error sending request","videos gone: 3 :: D:\\Films","reading files: nothing"]"#;
        let out = Hider::default().line(line);
        assert!(!out.contains("Secret") && !out.contains("Return") && !out.contains("Two"), "{out}");
        for kept in ["TMDB could not be reached: timeout", "TMDB said 500", "error sending request", "videos gone: 3 :: ", "reading files: nothing"] {
            assert!(out.contains(kept), "{kept} is gone from {out}");
        }
    }

    #[test]
    fn the_other_device_of_a_copy_is_hidden() {
        for line in [
            "RUST] copy: received a library from ANNA-LAPTOP (5 bytes)",
            "RUST] copy: a wrong code from ANNA-LAPTOP, 2 tries left",
            "RUST] copy: took in the library of ANNA-LAPTOP: Report { titles: 3 }",
        ] {
            let out = Hider::default().line(line);
            assert!(!out.contains("ANNA") && out.contains("server1"), "{out}");
        }
    }

    #[test]
    fn a_loose_name_that_ends_in_a_year_is_hidden() {
        for name in ["Heat (1995).mkv", "Heat's Night: Part 'Two'.mkv", "Heat 1995.mkv", "Heat.1995.mkv", "Heat [1995].mkv", "Heat - 12.mkv"] {
            let out = Hider::default().line(&format!("INFO] player: first picture 420 ms after opening {name}"));
            assert!(!out.contains("Heat") && !out.contains("1995"), "{out}");
            assert!(!out.contains("Part") && !out.contains("Two"), "{out}");
            assert!(out.contains("first picture 420 ms after opening "), "{out}");
        }
    }

    #[test]
    fn a_password_in_a_servers_address_is_hidden() {
        for line in [
            "RUST] network: checking alice:ExamplePass@cellar-nas: not a share address: x",
            "RUST] network: checking alice:Example@Pass@cellar-nas:4450: not a share address: x",
            "opening smb://alice:ExamplePass@cellar-nas/Films/a.mkv",
        ] {
            let out = Hider::default().line(line);
            for word in ["alice", "Example", "Pass", "cellar"] {
                assert!(!out.contains(word), "{out}");
            }
        }
    }

    /// A type the scanner takes and this does not know leaves a film's name readable.
    #[test]
    fn every_video_type_ends_a_name() {
        for kind in crate::scanner::VIDEO_EXTENSIONS {
            assert!(MEDIA.contains(kind), "{kind}");
        }
    }

    /// Every one of these is a film, and every word of it an ordinary one.
    #[test]
    fn a_title_of_ordinary_words_is_hidden_too() {
        for name in ["Signs (2002).mkv", "It (2017)", "The Movie (2014)", "Run.2020.1080p.mkv", "Film.1965.mkv", "1917.mkv", "300", "Up", "Opus.mkv"] {
            let out = hide(&format!(r"open 'D:\Movies\{name}'"));
            let stem = name.split(['.', ' ']).next().unwrap();
            assert!(!out[r"open 'D:\Movies\".len()..].contains(stem), "{out}");
        }
        assert_eq!(hide(r"open D:\Movies\Signs\Subs\Signs.en.forced.srt"), r"open D:\Movies\name1\Subs\name2<x.en.forced>.srt");
        assert_eq!(hide("/storage/emulated/0/Movies/Signs/Disc 1/a.mkv"), "/storage/emulated/0/Movies/name1/Disc 1/name2.mkv");
        assert_eq!(hide("/home/somebody/Videos/Signs.mkv"), "/home/name1/Videos/name2.mkv");
    }

    #[test]
    fn a_name_with_commas_and_no_file_type_is_hidden_whole() {
        // Known to the library, so its end is known too.
        assert_eq!(hide(r"scan: could not read D:\Media\A Quiet Film, Again (1999), going on"), r"scan: could not read D:\Media\name1<x x x, x (####)>, going on");
        // Not known: more is hidden rather than less.
        let out = hide(r"scan: could not read D:\Media\Another, Longer (2001): denied");
        assert!(out.ends_with(": denied") && !out.contains("Another") && !out.contains("Longer"), "{out}");
    }

    #[test]
    fn quoted_and_doubled_paths() {
        assert_eq!(
            hide(r#"Run command: loadfile, args=[url="D:\\Movies\\Bob's Film (Cut).mkv", flags=""]"#),
            r#"Run command: loadfile, args=[url="D:\\Movies\\name1<x'x x (x)>.mkv", flags=""]"#
        );
        assert_eq!(hide(r"at 'D:\x y\Bob's Film', now"), r"at 'D:\name1<x x>\name2<x'x x>', now");
    }

    #[test]
    fn servers_shares_and_addresses() {
        let out = hide(r"markers for smb://192.168.1.6/Users/someb1/Downloads/Movie/Hero [2026]/Hero [2026].mkv: intro from none");
        assert_eq!(out, "markers for smb://home-address1/Users/name1/Downloads/Movie/name2<x [####]>/name2<x [####]>.mkv: intro from none");
        assert_eq!(hide(r"tree \\192.168.1.6\Users: timed out"), r"tree \\home-address1\Users: timed out");
        assert_eq!(hide(r"\\attic\stuff\a.mkv and attic: refused"), r"\\server1\name1\name2.mkv and server1: refused");
        assert_eq!(hide("from 81.2.3.4:445 and fe80::1c2:3 and aa:bb:cc:00:11:22"), "from internet-address1:445 and home-address1 and hardware-address1");
        assert_eq!(hide("to me.too@example.com"), "to email1");
    }

    /// Hub of round 23, INBOX 102: a drive that refused the sign-in is in no list.
    #[test]
    fn a_drive_that_never_let_skrin_in_is_hidden() {
        // One can be short, or an ordinary word, or hold a port, `-` and `.`.
        for name in ["cellar-nas", "cellar.home.lan", "pi", "media", "server", "Cellar_2", "cellar-nas:4450", "my cellar", "[fe80::1c2:3]:445", "10.0.0.7"] {
            let alone = hide(&format!("network: checking {name}: refused"));
            let stand_in = alone.strip_prefix("network: checking ").unwrap().strip_suffix(": refused").unwrap();
            assert_ne!(stand_in, name);
            for line in [
                "RUST] network: signing in to <>: the account was refused, status 0xc000006d",
                "network: checking <>: Transport error: Invalid address: <>",
                "network: <> gave no list of its shares: x",
                "shown to the user: <> did not accept that user name and password.",
            ] {
                assert_eq!(hide(&line.replace("<>", name)), line.replace("<>", stand_in));
            }
        }
        for line in [
            "shown to the user: The network drive did not accept that user name and password.",
            "shown to the user: Couldn’t reach the service. Check the connection and try again.",
            "network: keep everything on this computer on (IMDb ratings on, list of titles off)",
            "network: could not read the kept sign-ins: no such table",
        ] {
            assert_eq!(hide(line), line);
        }
    }

    #[test]
    fn a_drive_named_in_one_session_is_hidden_in_every_other() {
        let mut h = Hider::default();
        h.learn("[1798320000][RUST] network: signing in to cellar-nas: the account was refused, status 0x1\n[1798320000][RUST] opened smb://me@loft-nas:445/films/a.mkv and \\\\shed-nas\\films\n");
        assert_eq!(h.line("RUST] cellar-nas is back, Cellar-NAS.local too"), "RUST] server1 is back, server1.local too");
        assert_eq!(h.line("loft-nas and shed-nas"), "server2 and server3");
        assert_eq!(h.line("RUST] network: checking CELLAR-NAS: refused"), "RUST] network: checking server1: refused");
        assert_eq!(h.line(r"\\cellar-nas\films\x.mkv"), r"\\server1\films\name1.mkv");
        // A drive called as the log's own words breaks no line of it.
        h.learn("network: checking skrin: refused\nnetwork: checking error: refused\n");
        assert_eq!(h.line("ERROR] --- Skrin 0.28.0 started ---"), "ERROR] --- Skrin 0.28.0 started ---");
    }

    #[test]
    fn accounts_and_folders_in_a_servers_answer() {
        assert_eq!(hide("shown to the user: The server has no user called Ola N. Mann."), "shown to the user: The server has no user called person1.");
        assert_eq!(
            hide("The server has several users (kari, ola): type whose history to bring in."),
            "The server has several users (person1, person2): type whose history to bring in."
        );
        assert_eq!(
            hide("cellar has no shared folder called “Holidays”. Pick one of the folders it shares, or share the folder on cellar first."),
            "server1 has no shared folder called “name1”. Pick one of the folders it shares, or share the folder on server1 first."
        );
        assert_eq!(hide(r"smb::resource: ResourceHandle for 'Holidays\Ola' (1|2) is being dropped"), r"smb::resource: ResourceHandle for 'name1\name2' (1|2) is being dropped");
    }

    /// Every sentence in the sources that names a server, tried with a name.
    #[test]
    fn every_sentence_about_a_server_is_known() {
        let files = [
            (include_str!("../../../src/ui/errors.ts"), '`', "${", &["${server}", "${host}", "${signingIn(raw)}"][..]),
            (include_str!("../netshare.rs"), '"', "{", &["{server}"][..]),
            (include_str!("../share_logins.rs"), '"', "{", &["{server}", "{named}"][..]),
        ];
        let mut tried = 0;
        for (source, quote, open, names) in files {
            let source = source.split("#[cfg(test)]\nmod tests").next().unwrap().replace("\r\n", "\n");
            for text in source.lines().filter(|l| !l.trim_start().starts_with("//")).filter_map(|l| {
                let from = l.find(quote)?;
                let to = l.rfind(quote)?;
                (from < to).then(|| &l[from + 1..to])
            }) {
                if !names.iter().any(|n| text.contains(n)) || !text.contains(' ') || text.contains("FROM settings") {
                    continue;
                }
                let mut said = names.iter().fold(text.to_string(), |t, n| t.replace(n, "cellar-nas"));
                while let Some(from) = said.find(open) {
                    let to = said[from..].find('}').map_or(said.len(), |i| from + i + 1);
                    said.replace_range(from..to, "0x1");
                }
                let out = hide(&format!("shown to the user: {said}"));
                let alone = hide(&said);
                assert!(!out.contains("cellar") && !alone.contains("cellar"), "not hidden: {out}");
                tried += 1;
            }
        }
        assert!(tried >= 25, "only {tried} sentences were found");
    }

    #[test]
    fn what_a_fault_needs_is_left_alone() {
        for line in [
            r"display: \\.\DISPLAY4 3840×2160@23.976 HDR On (signal 10-bit YCbCr 4:2:2)",
            r"equipment: gpu Some Graphics 3080, driver 32.0.15.6094",
            r"[   2.283][d][mkv] |  + Name: TrueHD 7.1 Atmos",
            r"[   2.352][i][cplayer] ○ Audio  --aid=3  --alang=en  'DDP 5.1' (ac3 6ch 48000 Hz)",
            r"[   2.285][d][mkv] Chapter 0 from 00:00:00.000000000 to 00:03:15.987458333, Chapter 01",
            r"start: 4280 ms: drawn; 127.0.0.1:1420, 12:34:56",
            r"   3: skrin::report::tests::ab at src/report.rs:42",
            r"at s.onerror (http://tauri.localhost/assets/index-DxS6u89n.js:62:76742)",
            r"loaded C:\Windows\System32\nvwgf2umx.dll",
            r"library: weekly safety copy made: /data/user/0/com.kinema.app/backups/library-auto-v27-1792858854.db",
            r"audio: devices auto, wasapi/{49cc6aa8-ec44-420d-9dd9-42db2751dcac}",
            r"Set property: sub-pos=81 -> 1",
            r"[   9.6][d][vo/gpu-next/libplacebo] [ 30] vec2 pos = /*pos*/_3a, pt = /*pt*/_3b",
            r"mpv v0.42.0-222-g09cf7a11f; FFmpeg N-129219-g359c82515",
        ] {
            assert_eq!(hide(line), line);
        }
        let own = r"at path: C:\Users\Someone\AppData\Roaming\com.kinema.app\artwork\1167.png";
        assert_eq!(hide(own), r"at path: ~\AppData\Roaming\com.kinema.app\artwork\1167.png");
    }

    #[test]
    fn web_addresses_keep_the_question_and_lose_the_film() {
        let out = hide("error for url (https://api.themoviedb.org/3/search/movie?api_key=…&query=Some+Film&year=2017)");
        assert_eq!(out, "error for url (https://api.themoviedb.org/3/search/movie?api_key=…&query=asked1&year=asked2)");
        assert_eq!(hide("TMDB /movie/1083381: no answer from api.themoviedb.org"), "TMDB /movie/id1: no answer from api.themoviedb.org");
        assert_eq!(hide("using https://image.tmdb.org/t/p/original/dBa8FXmgDJ.png"), "using https://image.tmdb.org/t/p/original/id1.png");
        assert_eq!(hide("proxy: http://me:secret@box.example:8080"), "proxy: http://server1:8080");
        assert_eq!(hide("OMDb score for tt0113277: x, tmdb_id: Some(949)"), "OMDb score for id1: x, tmdb_id: Some(id2)");
        let asset = hide("logo did not load: http://asset.localhost/D%3A%5CMovies%5CSome%20Film%5Cshot.png");
        assert_eq!(asset, r"logo did not load: http://asset.localhost/D:\Movies\name1<x x>\name2.png");
    }

    #[test]
    fn mpvs_names() {
        assert_eq!(hide("[2.3][i][display-tags]  Title: Some.Film.2021.2160p-GRP"), "[2.3][i][display-tags]  Title: name1<x.x.####.2160p-x>");
        assert_eq!(hide("[2.3][i][cplayer] ● Video  --vid=1  'Some Film' (hevc 3840x2160)"), "[2.3][i][cplayer] ● Video  --vid=1  'name1<x x>' (hevc 3840x2160)");
        assert_eq!(hide("[2.2][d][mkv] Chapter 3 from 00:01:00.0 to 00:02:00.0, The End of It"), "[2.2][d][mkv] Chapter 3 from 00:01:00.0 to 00:02:00.0, name1<x x x x>");
        assert_eq!(hide("[2.2][d][mkv] | + segment uid 6f 7f cb"), "[2.2][d][mkv] | + segment uid (left out)");
        assert_eq!(hide("Set property: force-media-title=Some Film -> 1"), "Set property: force-media-title=name1<x x> -> 1");
    }

    #[test]
    fn titles_from_the_library() {
        assert_eq!(hide("could not match A Quiet Film (1999)"), "could not match title1 (1999)");
        assert_eq!(hide(r#"problems: ["Quiet: TMDB said no"]"#), r#"problems: ["title1: TMDB said no"]"#);
        // A word of our own sentence is no title.
        assert_eq!(hide("Quiet for 4 s"), "Quiet for 4 s");
        assert_eq!(hide("first picture 1141 ms after opening Gone.From.Library.2016-GRP.mkv"), "first picture 1141 ms after opening name1<x.x.x.####-x>.mkv");
        assert_eq!(hide("signed in as Someone"), "signed in as person1");
    }

    #[test]
    fn the_same_thing_has_the_same_name_all_through() {
        let mut h = hider();
        let one = h.line(r"open D:\a\Some Film.mkv");
        assert_eq!(h.line(r"open D:\a\some film.mkv"), one);
        assert_ne!(h.line(r"open D:\a\Other Film.mkv"), one);
    }

    /// A new service in whatLeaves.json must be told here too, or a report hides it as somebody's own server.
    #[test]
    fn every_service_skrin_asks_is_known() {
        let all = include_str!("../../../src/trust/whatLeaves.json");
        let hosts = all.split(|c: char| !(c.is_ascii_alphanumeric() || ".-".contains(c))).filter(|w| {
            [".org", ".com", ".tv", ".app", ".in", ".be"].iter().any(|t| w.ends_with(t)) && w.contains('.')
        });
        let unknown: Vec<&str> = hosts.filter(|h| !is_service(h)).collect();
        assert!(unknown.is_empty(), "{unknown:?}");
    }

    /// Any text at all: never a panic, whatever is cut in the middle of a letter.
    #[test]
    fn odd_text_is_survived() {
        for line in ["", "~", "/", "\\\\", "D:\\", "é:\\ü", "'D:\\", "smb://", "http://", "title=", "ß.mkv", "D:\\ü\\é ’.mkv’", "a@b.", "%C3", "/ü", "~ü", "…=…"] {
            hide(line);
        }
    }
}
