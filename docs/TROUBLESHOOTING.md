# When something goes wrong

Back to the [README](../README.md). Where the logs are, how to report a problem, and how to give feedback.

**Settings → Advanced → Developer tools → Send a report** makes one file for a
[bug report](https://github.com/basswaves/skrin/issues/new?template=bug_report.yml).
On a computer it is a zip in your Downloads folder, and you attach it to the form.
On an Android TV, Skrin shows a QR code: scan it with a phone on the same network, or
type the address under it on a computer, and save the report from the page that
opens. The browser may call the download not secure, because it comes from your TV
and not from a website; choose Keep. **Other ways** on the TV hands the file to an app
there instead, as on an Android phone or tablet. (Up to version 0.27 the button is
called Share the log, and sends only the log of the current start.) Skrin sends
nothing itself.

- **The page does not open on the phone?** It must be on the same network as the TV:
  not on mobile data, and not on a guest network. Some routers keep devices on Wi-Fi
  apart. The code ends when you close it, and after ten minutes.

- **You can send it afterwards** (from version 0.28.0). The report holds this session
  and up to 20 before it, so it does not matter if Skrin has been restarted since the
  fault. In 0.27 and earlier, send it before you start Skrin again if you can: it
  holds two sessions on a computer, and only the current one on Android.
- **Your names stay with you** (from version 0.28.0). Films, folders, servers,
  accounts and network addresses are replaced by stand-ins such as `name3`, the
  same one all through the report. What is kept is how a name is built, the file
  type, the season and episode, and marks like `2160p` and `HDR`. Your screens,
  sound devices and graphics card are named, as faults hang on them. The files are
  plain text, if you want to look.

So if Skrin took a film for another one, write the file's name in the report
yourself: it is not in the logs you send.

The logs themselves are in `%APPDATA%\com.kinema.app\logs\` on Windows and
`~/.local/share/com.kinema.app/logs/` on Linux (**Open log folder**, in the same
place). There, names are not replaced:

- **`app.log`** — the app's own messages. The window's own console is
  invisible from outside the app, so this is where its errors go.
- **`mpv.log`** — the player's. This is the authority on anything about video:
  it records what actually happened in the render pipeline, not what was asked
  for. Android has none: its player writes in `app.log`.

A report is the most useful thing you can send, and most problems here produce no
visible error at all — only a log line. Say which system, which device or
graphics card, and where the media is (a local disk, a USB drive or a NAS).

On Linux, Skrin is built to work the same everywhere rather than tested on
every desktop, version and driver — there are too many for one person. It
uses the shared standards first and falls back safely: where it cannot ask a
desktop to switch the screen, or a driver offers no HDR, the film still
plays. If your setup still misbehaves, a bug report with the logs, your
distribution, desktop and graphics card is how it gets fixed.

## Testing it and giving feedback

Skrin is tested on a small number of setups, and it is built to fall back
safely where it cannot test, so reports from other equipment are what shapes
what comes next. A question, or a story about how it went, is welcome in
[Discussions](https://github.com/basswaves/skrin/discussions). Three kinds of
report are welcome through
[Issues](https://github.com/basswaves/skrin/issues/new/choose):

- **A bug**, with the logs — [bug report](https://github.com/basswaves/skrin/issues/new?template=bug_report.yml).
- **"I tried it on this device"**, whether it worked or not — especially an
  Android TV box, a different TV or receiver, another Linux desktop,
  or a very large library —
  [device report](https://github.com/basswaves/skrin/issues/new?template=device_report.yml).
  A report that says "works" is as useful as one that says "broken".
- **An idea**, as a [feature request](https://github.com/basswaves/skrin/issues/new?template=feature_request.yml).
  Read the settled decisions in [CONTRIBUTING.md](../CONTRIBUTING.md) first: some
  things are deliberately not done, and the reasons are written down.

Code and documentation changes are welcome too; [CONTRIBUTING.md](../CONTRIBUTING.md)
says how to build, check and submit one. Anything exploitable goes to
[SECURITY.md](../SECURITY.md), not a public issue.

## If your library is damaged or an upgrade went wrong

Skrin keeps **safety copies** of your library: what you have watched, where
you stopped, profiles and the matches you corrected by hand. Your films are
never part of it, and never touched.

- **When:** once a week (the last four are kept) and before every upgrade
  (the last three). A copy is only kept once it is complete and checked, so a
  copy cut short by a crash or a full disk is never offered.
- **Putting one back:** Settings → Advanced → Safety copies → **Restore**.
  Skrin closes; start it again and the library is as the copy was. The library
  it replaced is kept among the copies as "Before a restore" (the last three
  are), so a restore can be undone. If Skrin cannot keep it, because the disk is
  full for example, it does not restore, and says so.
- **If Skrin cannot open the library at all** (after a crash, or after going
  back to an older version), it says why when it starts and offers the newest
  good copy, or the one made before the upgrade.
- **Not in a copy:** the sign-ins to Trakt, SIMKL and OpenSubtitles, and your
  own TMDB or OMDb key. Sign in again after a restore, and after undoing one.
  Copies that Skrin 0.27.1 and older made could still hold them; 0.28.0 takes
  them out, half a minute after it starts.
- **"Damaged library, as it was":** if the library a restore replaces is too
  damaged to be copied properly, Skrin keeps the file itself, for a rescue. It
  cannot be restored, and it is the one kind of copy that may still hold your
  sign-ins, so do not pass it on.
- **Where they are:** the `backups` folder next to the logs
  (`%APPDATA%\com.kinema.app\backups\` on Windows,
  `~/.local/share/com.kinema.app/backups/` on Linux). They are on the same disk
  as Skrin: to survive a broken disk, copy that folder somewhere else now and
  then. To move everything to another device, Settings → Advanced →
  **Receive a library** is the easier way.
