# Screenshots

The top of the [README](../../README.md) shows `home` full width with `detail`
and `player` side by side beneath it; `stats` sits beside its "Press `i`" point
and `tv` beside its line about the sofa. [What Skrin does](../FEATURES.md) shows
`detail`, `player`, `tv` and `playback-details`; `settings` is in
[Setting Skrin up](../SETUP.md). The wide ones share one shape (16:9), so that
rows line up.

| File | What it shows |
|---|---|
| `home.jpg` | Home as a library in use: a film at the top, Continue watching beneath it |
| `detail.jpg` | A 4K HDR film's page: badges under the buttons, scores, the cast row |
| `player.jpg` | An episode resumed part way, paused, with the controls up |
| `playback-details.jpg` | The playback details panel (`i` while watching), side to side as it shows on a full screen |
| `stats.png` | One column of the same panel, cut out so that it can be read on a phone |
| `tv.jpg` | The TV layout, with the remote's ring on a film |
| `settings.png` | The Settings section list and search box, cut from a fullscreen shot (older) |

All but `settings` were taken on 2026-12-23 from a small library made only for
pictures: plain file names, a few well-known films and shows, and the open
film *Sintel* (© Blender Foundation, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)).
What has been watched in it is made up, and so is the time of day. Everything
else is what Skrin shows by itself, at the size of a full 1080p screen.

The website uses the same pictures as `site/img/*.webp`; there `stats` is the
whole panel, and `stats-phone` the cut-out column, shown on a narrow screen. `og.jpg`
(1200 × 630), the picture shown with a link, is the top of `home`. The site's
`settings.webp` is a different shot: Picture & sound → Screen, beside the text
about setting the screen up. It still says "Kinema" in its text (2026-11-15):
retake it, 1200 × 843.

When retaking: no viewing history, playlists or device names of your own on
screen. Never show Settings → Library: it lists the library's folder paths.
Check the audio list in `player` too: each track's title is often the file's
release name.

## Choosing the film at the top of Home

Home's top film is the day's pick, which can take months to reach a given film.
For a screenshot, name the film yourself: make a text file called
`home-top.txt` in Skrin's data folder (`%APPDATA%\com.kinema.app\` on Windows,
`~/.local/share/com.kinema.app/` on Linux; Settings → Advanced → Developer
tools → Open log folder opens the `logs` folder inside it), write the film's
name on the first line — `A Film` or, when two share a name, `A Film (2024)` —
and open Skrin. Capitals and punctuation do not matter. Delete the file
afterwards and the day's pick is back. A name that matches nothing is ignored.

Ordinary Windows capture — `Win`+`Shift`+`S` or PrintScreen — picks these up
fine, video included. If the video area comes out black, check where you are in
the file rather than assuming the capture failed: a still taken during an
opening fade is black because the frame is black.

## Keep them reasonable

Full-window, and ideally a few hundred KB each — they load on every visit to the
repository's front page. A backdrop-heavy screen makes a large PNG; JPEG at high
quality is visually identical for photographic content and a tenth of the size.

A library with a few real titles in it looks more honest than a staged one.
