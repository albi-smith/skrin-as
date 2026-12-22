//! A program run for at most so long.
//!
//! The limit is for a read that hangs: a share that dropped out, a drive that
//! stopped answering. So once the limit has passed nothing here may wait for
//! the program again, not even for its end:
//!
//! - **It may not end when killed.** One stuck inside a read of a dead drive
//!   ends only when that read does.
//! - **Another may hold its pipes.** An `ffprobe` that is a small wrapper (as
//!   package managers install it) is killed alone; the real one lives on, with
//!   the pipes open.
//!
//! Both are left to threads of their own.

use std::io::Read;
use std::process::{Child, Command, Output, Stdio};
use std::sync::mpsc::{channel, Receiver};
use std::time::{Duration, Instant};

/// At least this long after the program's end for the last of its words to be
/// read, should it end just as the limit passes.
const LAST_WORDS: Duration = Duration::from_secs(1);

/// Why there is no output.
#[derive(Debug)]
pub enum Failed {
    /// It could not be started or asked.
    Run(std::io::Error),
    /// It had not ended at the limit, and was killed.
    Late,
}

/// `Command::output`, given up at `limit`.
pub fn output(command: &mut Command, limit: Duration) -> Result<Output, Failed> {
    let child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(Failed::Run)?;
    finish(child, limit)
}

/// The rest of [`output`], for a program that has started: never takes longer
/// than `limit` and [`LAST_WORDS`], whatever the program does.
fn finish(mut child: Child, limit: Duration) -> Result<Output, Failed> {
    let deadline = Instant::now() + limit;
    // Read on the side: a full pipe would stop the program before it ends.
    let stdout = read(child.stdout.take());
    let stderr = read(child.stderr.take());
    let status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
            other => {
                let _ = child.kill();
                std::thread::spawn(move || child.wait());
                return Err(other.err().map_or(Failed::Late, Failed::Run));
            }
        }
    };
    // A program it left running can hold the pipes for as long as that one lives.
    let until = deadline.max(Instant::now() + LAST_WORDS);
    Ok(Output { status, stdout: all_of(&stdout, until), stderr: all_of(&stderr, until) })
}

/// Everything `pipe` says, piece by piece as it comes; closed at its end.
fn read(pipe: Option<impl Read + Send + 'static>) -> Receiver<Vec<u8>> {
    let (send, recv) = channel();
    if let Some(mut pipe) = pipe {
        std::thread::spawn(move || {
            let mut piece = [0; 64 * 1024];
            loop {
                match pipe.read(&mut piece) {
                    Ok(n @ 1..) if send.send(piece[..n].to_vec()).is_ok() => {}
                    Err(e) if e.kind() == std::io::ErrorKind::Interrupted => {}
                    _ => break,
                }
            }
        });
    }
    recv
}

/// What was read, to the end of the pipe or for as long as `until`.
fn all_of(pieces: &Receiver<Vec<u8>>, until: Instant) -> Vec<u8> {
    let mut all = Vec::new();
    while let Ok(piece) = pieces.recv_timeout(until.saturating_duration_since(Instant::now())) {
        all.extend(piece);
    }
    all
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A program that does nothing for 30 s; behind a wrapper, one that starts it.
    fn sleeper(wrapped: bool) -> Command {
        let line: &[&str] = match (cfg!(windows), wrapped) {
            (true, false) => &["ping", "-n", "30", "127.0.0.1"],
            (true, true) => &["cmd", "/c", "echo started& ping -n 30 127.0.0.1"],
            (false, false) => &["sleep", "30"],
            (false, true) => &["sh", "-c", "echo started; sleep 30; true"],
        };
        let mut command = Command::new(line[0]);
        command.args(&line[1..]);
        crate::ffmpeg::no_window(&mut command);
        command
    }

    /// Started, with its clock not yet running: how long the system takes to
    /// start a program is not what the limit is about.
    fn started(mut command: Command) -> Child {
        command.stdout(Stdio::piped()).stderr(Stdio::piped()).stdin(Stdio::null()).spawn().unwrap()
    }

    /// R27-04: a read that never ends is given up at the limit.
    #[test]
    fn a_read_that_never_ends_is_killed() {
        let child = started(sleeper(false));
        let clock = Instant::now();
        let result = finish(child, Duration::from_millis(300));
        assert!(matches!(result, Err(Failed::Late)));
        assert!(clock.elapsed() < Duration::from_secs(5), "{:?}", clock.elapsed());
    }

    /// Killing a wrapper leaves the program it started, which holds the pipes.
    #[test]
    fn a_wrapper_whose_program_lives_on_does_not_hold_us() {
        let mut child = started(sleeper(true));
        // The inner program is on its way: the wrapper has got that far.
        let mut first = [0; 7];
        child.stdout.as_mut().unwrap().read_exact(&mut first).unwrap();
        assert_eq!(&first, b"started");
        let clock = Instant::now();
        let result = finish(child, Duration::from_millis(1500));
        assert!(matches!(result, Err(Failed::Late)));
        assert!(clock.elapsed() < Duration::from_secs(10), "{:?}", clock.elapsed());
    }

    #[test]
    fn what_a_program_says_is_all_there() {
        let mut command = if cfg!(windows) {
            let mut c = Command::new("cmd");
            c.args(["/c", "for /L %i in (1,1,3000) do @echo a line of forty characters or thereabouts %i"]);
            c
        } else {
            let mut c = Command::new("sh");
            c.args(["-c", "i=0; while [ $i -lt 3000 ]; do i=$((i+1)); echo a line of forty characters or thereabouts $i; done"]);
            c
        };
        crate::ffmpeg::no_window(&mut command);
        let output = output(&mut command, Duration::from_secs(120)).unwrap();
        assert!(output.status.success());
        // More than a pipe holds: read while it ran.
        let text = String::from_utf8(output.stdout).unwrap();
        assert_eq!(text.lines().count(), 3000);
        assert!(text.trim_end().ends_with("3000"));
    }
}
