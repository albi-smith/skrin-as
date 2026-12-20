#!/usr/bin/env node
// "The first evening": a cold first run, timed, on a library copy.
//
//   node scripts/first-evening.mjs --movies <dir> [--shows <dir>] [--runs 3]
//        [--mode scan|midscan|startup|folderadd] [--new <dir>] [--new-shows <dir>] [--net open|black|refused] [--label <text>]
//        (--movies / --shows take several folders separated by |)
//        [--exe <skrin.exe>] [--max-min 25] [--out <file.json>] [--done-after 3000]
//
// What it does, per run: starts the test exe (the same way scripts/mcp/
// kinema-mcp.mjs does: a self-test "interactive" plan, WebView2's debugging
// port, muted) on an EMPTY data folder, so Skrin is on its first run and the
// owner's library is never read or written. It then does what a person does:
// "On a computer" -> "Scan my library" (the folders are added through the app's
// own addLibraryRoot, standing in for the folder picker), and "Go to my
// library", and takes the times of what happens, every 250 ms, from two sides:
//   - the database (library.db, read-only): files seen, names read, titles
//     linked, pictures cached, files looked inside;
//   - the screen: the setup page, how many cards Home shows, the top bar's
//     scan stage.
// Modes:
//   scan     nothing is played while the pipeline runs; when it is done, the
//            first title is played (a first frame with the machine idle).
//   midscan  the first title is played the moment Home shows one, while the
//            pipeline is still going (first frame, dropped frames, how far the
//            pipeline got meanwhile); the player is closed, a second title is
//            played while analysis is still running; the app is restarted and
//            the first one is played again to see that it resumes.
//   startup  (needs --new <dir>, a folder of films, and may have --new-shows) a first run on --movies
//            to the end, then the app is stopped, the new films are put in a
//            folder the library already holds, and the app is started again
//            with the startup scan on (plan `startupScan`): the time until
//            Home shows the new title, against the time the scan ends.
//   folderadd  the same first run, then the app is started again (no startup
//            scan), --new is added as a folder (addLibraryRoot, standing in
//            for the system's folder window) and scanned with Settings ->
//            Scan now; Home is opened at once and the time until it shows the
//            new title is taken, against the time the scan ends.
// Measures only: nothing here changes what Skrin does. Self-test mode itself
// skips the startup scan and Skiptro (src-tauri/src/detect.rs), which is
// why the first-run path (the Scan button) is what is timed; `startup` turns
// the startup scan on with the plan's `startupScan` flag (src/selftest.ts).
//
// Silent: mpv's ao is set to null before every play and checked after
// (skrin-test-app rule 1); WebView2 is muted by --mute-audio. No input device
// is used: keys and clicks go in through the debugging port.
// Caveats: a build from source has no built-in TMDB key (VITE_TMDB_API_KEY), so
// titles are named through the fallback services and the details / artwork
// steps do almost nothing; a release build's numbers will differ. Folders just
// copied sit in the disk cache, so file reading is faster than on a first
// evening. Other programs on the PC move the later stages by tens of seconds.
// Not in `npm run verify`: it takes minutes and reads real files.

import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// ------------------------------------------------------------------ arguments

const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  if (next === undefined || next.startsWith('--')) args.set(a.slice(2), true);
  else {
    args.set(a.slice(2), next);
    i++;
  }
}
const movies = args.get('movies');
const shows = args.get('shows');
if (!movies && !shows) {
  console.error('usage: node scripts/first-evening.mjs --movies <dir> [--shows <dir>] [--runs 3] [--mode scan|midscan]');
  process.exit(2);
}
const RUNS = Number(args.get('runs') ?? 3);
const MODE = String(args.get('mode') ?? 'scan');
const NET = String(args.get('net') ?? 'open');
const LABEL = String(args.get('label') ?? `${MODE}-${NET}`);
const MAX_MS = Number(args.get('max-min') ?? 25) * 60_000;
const DONE_AFTER = Number(args.get('done-after') ?? 3000);
const work = join(tmpdir(), 'first-evening');
const exe = resolve(
  args.get('exe') ??
    [join(root, 'src-tauri', 'target', 'fast', 'release', 'skrin.exe'), join(root, 'src-tauri', 'target', 'release', 'skrin.exe')].find(existsSync) ??
    ''
);
if (!existsSync(exe)) {
  console.error(`no exe at ${exe}; npm run app:build:test first`);
  process.exit(2);
}

// ---------------------------------------------------------------- the debugging port

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

async function pageSocketUrl(port, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = pages.find((p) => p.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch {
      // not up yet
    }
    await sleep(100);
  }
  throw new Error('the page did not appear');
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = () => fail(new Error('could not open the debugging socket'));
  });
  const state = { socket, next: 1, waiting: new Map(), closed: false };
  socket.onmessage = (message) => {
    const reply = JSON.parse(message.data);
    if (reply.method) state.onEvent?.(reply);
    const pending = reply.id && state.waiting.get(reply.id);
    if (!pending) return;
    state.waiting.delete(reply.id);
    if (reply.error) pending.fail(new Error(reply.error.message));
    else pending.done(reply.result);
  };
  socket.onclose = () => {
    state.closed = true;
    for (const pending of state.waiting.values()) pending.fail(new Error('the app closed'));
    state.waiting.clear();
  };
  return state;
}

// ------------------------------------------------------------------ one app run

/** Starts the app on `dataParent`/data and returns the handle. */
async function launch(runDir, { net, blackhole, startupScan = false }) {
  mkdirSync(runDir, { recursive: true });
  const planFile = join(runDir, 'plan.json');
  writeFileSync(planFile, JSON.stringify({ interactive: true, startupScan, path: '', fileId: null, titleId: null, seconds: 0 }));
  mkdirSync(join(runDir, 'data'), { recursive: true });
  const library = join(runDir, 'data', 'library.db');
  // An empty file is a new database: the app builds its schema on it, and the
  // self-test seed (a copy of the real library) is skipped because one exists.
  if (!existsSync(library)) writeFileSync(library, '');
  const port = await freePort();
  const browserArgs = [`--remote-debugging-port=${port}`, '--mute-audio'];
  const env = { ...process.env, WEBVIEW2_USER_DATA_FOLDER: join(runDir, 'webview'), KINEMA_SELFTEST: planFile };
  if (net !== 'open') {
    // Every service Skrin asks goes to a proxy that is not there (refused) or
    // that takes the connection and never answers (black): what an unplugged
    // cable and a dropped firewall look like from the app.
    const proxy = `http://127.0.0.1:${net === 'black' ? blackhole : 9}`;
    Object.assign(env, { HTTPS_PROXY: proxy, HTTP_PROXY: proxy, ALL_PROXY: proxy, NO_PROXY: '' });
    browserArgs.push(`--proxy-server=${proxy}`);
  }
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = browserArgs.join(' ');
  const t0 = performance.now();
  const child = spawn(exe, [], { cwd: dirname(exe), env, stdio: 'ignore', windowsHide: false });
  const app = { child, t0, runDir, library, port, cdp: null, marks: {}, exited: false };
  child.on('exit', () => (app.exited = true));
  app.at = () => Math.round(performance.now() - t0);
  app.mark = (name, extra) => {
    if (!(name in app.marks)) app.marks[name] = extra === undefined ? app.at() : { ms: app.at(), ...extra };
  };
  app.cdp = await connect(await pageSocketUrl(port, 60_000));
  app.mark('window');
  return app;
}

function send(app, method, params = {}) {
  const cdp = app.cdp;
  const id = cdp.next++;
  return new Promise((done, fail) => {
    cdp.waiting.set(id, { done, fail });
    cdp.socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(app, expression) {
  const result = await send(app, 'Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.exceptionDetails) {
    const ex = result.exceptionDetails;
    throw new Error(ex.exception?.description ?? ex.text ?? 'the expression threw');
  }
  return result.result.value;
}

async function stopApp(app) {
  try {
    await evaluate(app, "window.__TAURI_INTERNALS__.invoke('selftest_finish', { report: { interactive: true } })").catch(() => {});
    for (let i = 0; i < 40 && !app.exited; i++) await sleep(250);
  } finally {
    if (!app.exited) app.child.kill();
    try {
      app.cdp.socket.close();
    } catch {
      // closed already
    }
  }
}

async function pressEscape(app) {
  const base = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27, modifiers: 0 };
  await send(app, 'Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await send(app, 'Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

// ------------------------------------------------------------------ what is looked at

const STAGE_WORDS = [
  ['Looking for files', 'scanning'],
  ['Reading file names', 'parsing'],
  ['Finding the titles', 'matching'],
  ['Getting details', 'details'],
  ['Getting pictures', 'artwork'],
  ['Reading matched names again', 'rereading'],
  ['Looking inside the files', 'examining'],
  ['Finding intros and credits', 'detecting'],
  ['Measuring each picture', 'measuring'],
];

const SCREEN = `(() => {
  const bar = document.querySelector('.nav-count')?.textContent ?? '';
  const stage = ${JSON.stringify(STAGE_WORDS)}.find(([w]) => bar.includes(w))?.[1] ?? null;
  return {
    step: document.querySelector('.first-start')?.dataset.step ?? null,
    cards: document.querySelectorAll('.card').length,
    reading: !!document.querySelector('.first-scan'),
    player: !!document.querySelector('.player'),
    nav: !!document.querySelector('.top-nav'),
    stage,
  };
})()`;

function openDb(path) {
  try {
    return new DatabaseSync(path, { readOnly: true });
  } catch {
    return null;
  }
}

function readDb(db) {
  const one = (sql) => {
    try {
      return db.prepare(sql).get();
    } catch {
      return null;
    }
  };
  const n = (sql) => Object.values(one(sql) ?? { n: null })[0];
  return {
    files: n('SELECT count(*) FROM media_files WHERE missing = 0'),
    parsed: n('SELECT count(*) FROM media_files WHERE parsed_at IS NOT NULL'),
    linked: n('SELECT count(*) FROM media_files WHERE title_id IS NOT NULL'),
    titles: n('SELECT count(DISTINCT title_id) FROM media_files WHERE title_id IS NOT NULL AND missing = 0'),
    unsettled: n("SELECT count(*) FROM media_files WHERE match_status IN ('unparsed','parsed')"),
    art: n('SELECT count(*) FROM artwork_cache'),
    probed: n('SELECT count(*) FROM media_probe'),
    markers: n('SELECT (SELECT count(*) FROM skip_markers) + (SELECT count(*) FROM analysed_segments)'),
  };
}

/** Looks every 250 ms until `done(snapshot)` or the time is up; marks what first happens. */
async function watch(app, db, done, { timeout = MAX_MS } = {}) {
  const until = performance.now() + timeout;
  let last = null;
  while (performance.now() < until && !app.exited) {
    const [screen, rows] = await Promise.all([evaluate(app, SCREEN).catch(() => null), Promise.resolve(db ? readDb(db) : null)]);
    if (screen && rows) {
      last = { screen, rows };
      if (rows.files > 0) app.mark('db_first_file');
      if (rows.parsed > 0) app.mark('db_first_parsed');
      if (rows.titles > 0) app.mark('db_first_title', { titles: rows.titles });
      if (rows.files > 0 && rows.unsettled === 0) app.mark('db_all_settled', { titles: rows.titles });
      if (rows.art > 0) app.mark('db_first_art');
      if (rows.probed > 0) app.mark('db_first_probe');
      if (rows.markers > 0) app.mark('db_first_marker');
      if (screen.cards > 0) app.mark('home_first_card', { cards: screen.cards, titlesInDb: rows.titles });
      if (app.base) {
        // A run on a library that already has titles (startup, folderadd):
        // what counts is the first one more than there were.
        if (rows.titles > app.base.titles) app.mark('new_title_in_db', { titles: rows.titles });
        if (screen.nav && !screen.player && screen.cards > app.base.cards) app.mark('new_card_on_home', { cards: screen.cards, titlesInDb: rows.titles });
      }
      if (screen.stage) {
        app.mark(`stage_${screen.stage}`);
        app.sawStage = true;
        app.stageGone = 0;
        app.lastStage = screen.stage;
      } else if (app.sawStage && screen.nav) {
        app.stageGone = (app.stageGone ?? 0) + 1;
        if (app.stageGone >= 4) app.mark('pipeline_done');
      }
      app.series ??= [];
      const tick = `${screen.cards}/${rows.titles}`;
      if (app.series.at(-1)?.tick !== tick) app.series.push({ ms: app.at(), tick, cards: screen.cards, titles: rows.titles, stage: screen.stage });
    }
    if (last && (await done(last))) return last;
    await sleep(250);
  }
  return last;
}

async function click(app, selector, text) {
  const hit = await evaluate(
    app,
    `(() => {
      const items = [...document.querySelectorAll(${JSON.stringify(selector)})];
      const el = items.find((e) => ${text ? `e.textContent.includes(${JSON.stringify(text)})` : 'true'});
      if (!el) return false;
      el.click();
      return true;
    })()`
  );
  if (!hit) throw new Error(`nothing to click for ${selector} ${text ?? ''}`);
}

async function until(app, test, timeout, what) {
  const stop = performance.now() + timeout;
  while (performance.now() < stop) {
    if (await evaluate(app, test).catch(() => false)) return;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

// ------------------------------------------------------------------ playing

async function mpvText(app, name) {
  return evaluate(app, `window.__kinemaSelfTest.probe([${JSON.stringify(name)}]).then((r) => r[${JSON.stringify(name)}])`);
}

/**
 * Plays a library file through the player screen. Silent first (ao=null,
 * checked after), then the time to a first frame and the frames dropped over
 * `seconds` of playing. Returns what was seen; closes nothing.
 */
async function playOne(app, file, seconds, label, viaContinue = false) {
  // mpv may not be up yet; ao has to be set on a running one.
  for (let i = 0; i < 50; i++) {
    const ok = await evaluate(
      app,
      `window.__TAURI_INTERNALS__.invoke('plugin:libmpv|command', { name: 'set', args: ['ao', 'null'], windowLabel: 'main' }).then(() => true, () => false)`
    );
    if (ok) break;
    await sleep(200);
  }
  const started = performance.now();
  // viaContinue: the Continue watching card, as a person presses it (resumes
  // by itself); otherwise the player is opened on the file from the start.
  if (viaContinue) await click(app, '.continue-body');
  else await evaluate(app, `window.__kinemaSelfTest.play({ path: ${JSON.stringify(file.path)}, fileId: ${file.id}, titleId: ${file.title_id}, label: 'first evening' }); true`);
  let frameAt = null;
  let position = null;
  while (performance.now() - started < 60_000) {
    const [pos, vw, idle] = await Promise.all([mpvText(app, 'time-pos'), mpvText(app, 'video-out-params/w'), mpvText(app, 'core-idle')]);
    if (vw && pos !== null && idle === 'no') {
      frameAt = Math.round(performance.now() - started);
      position = Number(pos);
      break;
    }
    await sleep(40);
  }
  // Silence is a hard check, not a note.
  await sleep(2000);
  const ao = await mpvText(app, 'current-ao');
  if (ao !== 'null') throw new Error(`SILENCE CHECK FAILED: current-ao is ${ao}`);
  const before = { drop: Number(await mpvText(app, 'frame-drop-count')), dec: Number(await mpvText(app, 'decoder-frame-drop-count')), delayed: Number(await mpvText(app, 'vo-delayed-frame-count')) };
  const played0 = Number(await mpvText(app, 'time-pos'));
  await sleep(seconds * 1000);
  const played1 = Number(await mpvText(app, 'time-pos'));
  const after = { drop: Number(await mpvText(app, 'frame-drop-count')), dec: Number(await mpvText(app, 'decoder-frame-drop-count')), delayed: Number(await mpvText(app, 'vo-delayed-frame-count')) };
  return {
    label,
    firstFrameMs: frameAt,
    resumedAtSeconds: position,
    playedSeconds: Math.round((played1 - played0) * 10) / 10,
    droppedVo: after.drop - before.drop,
    droppedDecoder: after.dec - before.dec,
    delayedVo: after.delayed - before.delayed,
    ao,
  };
}

async function closePlayer(app) {
  await pressEscape(app);
  await until(app, '!document.querySelector(".player")', 10_000, 'the player to close').catch(() => {});
  await sleep(800); // the resume point is written as it closes
}

function pickFile(db, nth = 0) {
  return db
    .prepare(
      `SELECT f.id, f.path, f.title_id FROM media_files f WHERE f.title_id IS NOT NULL AND f.missing = 0 ORDER BY f.id LIMIT 1 OFFSET ${nth}`
    )
    .get();
}

// ------------------------------------------------------------------ one run

async function oneRun(index, blackhole) {
  const runDir = join(work, `${LABEL}-${index}`);
  rmSync(runDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const result = { run: index, label: LABEL, marks: {}, plays: [], notes: [] };
  let app = await launch(runDir, { net: NET, blackhole });
  try {
    await until(app, '!!window.__kinemaSelfTest', 30_000, 'the self-test hooks');
    app.mark('hooks');
    await until(app, "!!document.querySelector('.first-start')", 30_000, 'the setup page');
    app.mark('setup_shown');
    // The folders, as the picker would add them, a moment before the click
    // that carries on: Home reads the folders only when it loads again.
    // Several folders of a kind: separate them with | .
    const roots = [...(movies ? String(movies).split('|').map((d) => [d, 'movies']) : []), ...(shows ? String(shows).split('|').map((d) => [d, 'tv']) : [])];
    for (const [path, kind] of roots) {
      await evaluate(app, `window.__kinemaSelfTest.call('addLibraryRoot', [${JSON.stringify(path)}, ${JSON.stringify(kind)}])`);
    }
    app.mark('folders_added');
    await click(app, '.fs-seat', 'On a computer');
    await until(app, "document.querySelector('.first-start')?.dataset.step === 'videos'", 10_000, 'the folders page');
    await sleep(500);
    const db = openDb(app.library);
    if (!db) throw new Error('library.db could not be opened');
    app.mark('folders_page');
    await click(app, 'button', 'Scan my library');
    app.mark('scan_clicked');
    let playedFirst = false;
    let finishedSeen = false;
    let closing = false;
    const end = await watch(app, db, async (snap) => {
      // A person reads the last setup page for a moment, then goes to the library.
      if (!closing && snap.screen.step === 'found') app.mark('found_page');
      if (!closing && app.marks.found_page && app.at() - ms(app.marks.found_page) >= DONE_AFTER) {
        closing = true;
        await click(app, 'button', 'Go to my library').catch(() => click(app, '.btn-primary'));
        app.mark('setup_closed');
      }
      if (MODE === 'midscan' && !playedFirst && snap.screen.cards > 0 && snap.rows.titles > 0) {
        playedFirst = true;
        const file = pickFile(db, 0);
        result.pipelineAtFirstPlay = { stage: snap.screen.stage, ...snap.rows, atMs: app.at() };
        const p = await playOne(app, file, 40, 'mid-scan (first title visible)');
        p.pipelineStageAtEnd = (await evaluate(app, SCREEN)).stage;
        result.plays.push({ ...p, file: { id: file.id, title_id: file.title_id } });
        result.firstPlayed = { id: file.id, title_id: file.title_id, path: file.path };
        await closePlayer(app);
        app.mark('first_player_closed');
      }
      if (MODE === 'midscan' && playedFirst && !result.heldPlay && ['examining', 'detecting', 'measuring'].includes(snap.screen.stage)) {
        // Analysis is going: another title plays, and a second pipeline run
        // is asked for (the outcome says whether a late folder would wait).
        result.heldPlay = true;
        const file = pickFile(db, 1) ?? pickFile(db, 0);
        const p = await playOne(app, file, 15, `during ${snap.screen.stage}`);
        result.plays.push({ ...p, file: { id: file.id, title_id: file.title_id } });
        await closePlayer(app);
        const again = await evaluate(app, "window.__kinemaSelfTest.call('runScanPipeline', []).then((o) => o.status + (o.reason ? ':' + o.reason : ''))");
        result.secondPipelineWhileRunning = again;
      }
      if (app.marks.pipeline_done) finishedSeen = true;
      return finishedSeen;
    });
    result.finalRows = end?.rows ?? null;
    result.finished = !!app.marks.pipeline_done;
    if (!result.finished) result.notes.push(`pipeline not finished after ${Math.round(MAX_MS / 60000)} min`);

    // What a person is looking at when it ends, in words (no titles are kept:
    // the first lines of the page are headings and notices).
    result.endScreen = await evaluate(app, "document.body.innerText.slice(0, 400).replace(/\\s+/g, ' ')").catch(() => null);
    result.endRows = end?.rows ?? null;
    if (MODE === 'scan' && result.finished) {
      const file = pickFile(db, 0);
      if (!file) result.notes.push('no file is linked to a title: nothing to play from Home');
      else {
      const p = await playOne(app, file, 10, 'after the pipeline (idle)');
      result.plays.push({ ...p, file: { id: file.id, title_id: file.title_id } });
      await closePlayer(app);
      }
    }
    result.series = app.series;
    result.marks = app.marks;
    db.close();
    await stopApp(app);

    if (MODE === 'midscan' && result.firstPlayed) {
      // Restart on the same data folder: Home should offer the film, and playing
      // it should go on from where it stopped.
      const db2 = openDb(app.library);
      const row = db2.prepare('SELECT position_secs, completed FROM playback_state WHERE file_id = ?').get(result.firstPlayed.id);
      result.savedResume = row ? { position_secs: row.position_secs, completed: row.completed } : null;
      db2.close();
      app = await launch(runDir, { net: NET, blackhole });
      await until(app, '!!window.__kinemaSelfTest', 30_000, 'the hooks after restart');
      await until(app, "document.querySelectorAll('.card').length > 0", 60_000, 'Home after restart');
      const home = await evaluate(app, "({ cards: document.querySelectorAll('.card').length, progress: document.querySelectorAll('.card-progress').length, continueCards: document.querySelectorAll('.continue-card').length, setup: !!document.querySelector('.first-start') })");
      const p = await playOne(app, result.firstPlayed, 5, 'after restart (resume)', home.continueCards > 0);
      p.viaContinueCard = home.continueCards > 0;
      result.afterRestart = { home, play: p };
      await closePlayer(app);
      await stopApp(app);
    }
  } catch (e) {
    result.error = String(e);
    result.marks = app.marks;
    result.series = app.series;
    await stopApp(app).catch(() => {});
  }
  return result;
}

// ------------------------------------------------------------------ growth runs

const NEW_DIR = args.get('new');
const NEW_SHOWS = args.get('new-shows');

/** Puts a folder's files in `dest` as links where the disk allows (no copying time), else copies. */
function bringIn(src, dest) {
  mkdirSync(dest, { recursive: true });
  for (const name of readdirSync(src)) {
    const from = join(src, name);
    const to = join(dest, name);
    if (statSync(from).isDirectory()) bringIn(from, to);
    else {
      try {
        linkSync(from, to);
      } catch {
        copyFileSync(from, to);
      }
    }
  }
}

/**
 * A folder added while Skrin is open, then scanned from Settings -> Scan now.
 * The folder is added through the app's own addLibraryRoot, standing in for
 * the system's folder window and the question where it goes (neither can be
 * driven from outside: the window is the system's, and the IPC function the
 * page calls it through is read-only); the scan is the real button, its code
 * and the page's reading of the library after it are the app's own.
 */
async function addAndScanNow(app, folders) {
  for (const [path, kind] of folders) await evaluate(app, `window.__kinemaSelfTest.call('addLibraryRoot', [${JSON.stringify(path)}, ${JSON.stringify(kind)}])`);
  await click(app, '.top-nav button', 'Settings');
  const scanButton = "[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Scan now')";
  for (let i = 0; i < 30 && !(await evaluate(app, scanButton)); i++) {
    if (i === 10) await click(app, 'button:not(.top-nav button)', 'Library').catch(() => {});
    await sleep(200);
  }
  await until(app, scanButton, 10_000, 'the Scan now button');
  app.mark('add_clicked');
  await click(app, 'button', 'Scan now');
}

async function growthRun(index, blackhole) {
  if (!NEW_DIR) throw new Error(`--mode ${MODE} needs --new <folder of films to add>`);
  const runDir = join(work, `${LABEL}-${index}`);
  rmSync(runDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const incoming = join(runDir, 'incoming');
  const incomingShows = join(runDir, 'incoming-shows');
  mkdirSync(incoming, { recursive: true });
  mkdirSync(incomingShows, { recursive: true });
  const result = { run: index, label: LABEL, marks: {}, plays: [], notes: [] };
  // A first run to the end: this is the library the new title is added to.
  let app = await launch(runDir, { net: NET, blackhole });
  let db = null;
  try {
    await until(app, '!!window.__kinemaSelfTest', 30_000, 'the self-test hooks');
    await until(app, "!!document.querySelector('.first-start')", 30_000, 'the setup page');
    const roots = [...String(movies).split('|').map((d) => [d, 'movies']), ...(MODE === 'startup' ? [[incoming, 'movies'], ...(NEW_SHOWS ? [[incomingShows, 'tv']] : [])] : [])];
    for (const [path, kind] of roots) await evaluate(app, `window.__kinemaSelfTest.call('addLibraryRoot', [${JSON.stringify(path)}, ${JSON.stringify(kind)}])`);
    await click(app, '.fs-seat', 'On a computer');
    await until(app, "document.querySelector('.first-start')?.dataset.step === 'videos'", 10_000, 'the folders page');
    await sleep(500);
    db = openDb(app.library);
    await click(app, 'button', 'Scan my library');
    let closing = false;
    const end = await watch(app, db, async (snap) => {
      if (!closing && snap.screen.step === 'found') app.mark('found_page');
      if (!closing && app.marks.found_page && app.at() - ms(app.marks.found_page) >= DONE_AFTER) {
        closing = true;
        await click(app, 'button', 'Go to my library').catch(() => click(app, '.btn-primary'));
      }
      return !!app.marks.pipeline_done;
    });
    if (!app.marks.pipeline_done) throw new Error('the first run did not finish');
    await sleep(1500);
    const base = { titles: readDb(db).titles, cards: (await evaluate(app, SCREEN)).cards };
    result.firstRun = { pipelineDoneMs: ms(app.marks.pipeline_done), ...base };
    db.close();
    await stopApp(app);

    // The new films arrive: in a folder the library holds already (startup),
    // or in one that is added next (folderadd).
    const added = join(runDir, 'added');
    const addedShows = join(runDir, 'added-shows');
    bringIn(NEW_DIR, MODE === 'startup' ? incoming : added);
    if (NEW_SHOWS) bringIn(NEW_SHOWS, MODE === 'startup' ? incomingShows : addedShows);

    app = await launch(runDir, { net: NET, blackhole, startupScan: MODE === 'startup' });
    app.base = base;
    await until(app, '!!window.__kinemaSelfTest', 30_000, 'the hooks after restart');
    await until(app, "document.querySelectorAll('.card').length > 0", 60_000, 'Home after restart');
    db = openDb(app.library);
    if (MODE === 'startup') {
      // The scan is already on its way: the page being up is the start.
      app.mark('scan_clicked');
    } else {
      await addAndScanNow(app, [[added, 'movies'], ...(NEW_SHOWS ? [[addedShows, 'tv']] : [])]);
      app.marks.scan_clicked = app.marks.add_clicked;
      await click(app, '.top-nav button', 'Home');
      app.mark('home_opened');
    }
    await watch(app, db, async () => !!app.marks.pipeline_done);
    result.finished = !!app.marks.pipeline_done;
    if (!result.finished) result.notes.push(`pipeline not finished after ${Math.round(MAX_MS / 60000)} min`);
    if (!app.marks.new_card_on_home) result.notes.push('the new title never showed on Home');
    result.series = app.series;
    result.marks = app.marks;
    db.close();
    await stopApp(app);
  } catch (e) {
    result.error = String(e);
    result.marks = app.marks;
    result.series = app.series;
    result.endScreen = await evaluate(app, "document.body.innerText.slice(0, 600).replace(/\\s+/g, ' ')").catch(() => null);
    try {
      db?.close();
    } catch {
      // closed
    }
    await stopApp(app).catch(() => {});
  }
  return result;
}

// ------------------------------------------------------------------ the numbers

const median = (xs) => {
  const s = xs.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const ms = (mark) => (typeof mark === 'number' ? mark : mark?.ms);

function summarise(results) {
  const names = new Set(results.flatMap((r) => Object.keys(r.marks ?? {})));
  const rows = [];
  for (const name of names) {
    const fromLaunch = results.map((r) => ms(r.marks?.[name]));
    const fromScan = results.map((r) => (ms(r.marks?.[name]) != null && ms(r.marks?.scan_clicked) != null ? ms(r.marks[name]) - ms(r.marks.scan_clicked) : undefined));
    const seen = fromLaunch.filter((x) => typeof x === 'number');
    rows.push({
      mark: name,
      n: seen.length,
      launch: { median: median(fromLaunch), min: Math.min(...seen), max: Math.max(...seen) },
      sinceScan: { median: median(fromScan), min: Math.min(...fromScan.filter((x) => typeof x === 'number')), max: Math.max(...fromScan.filter((x) => typeof x === 'number')) },
    });
  }
  rows.sort((a, b) => (a.launch.median ?? 0) - (b.launch.median ?? 0));
  return rows;
}

// ------------------------------------------------------------------ main

mkdirSync(work, { recursive: true });
let blackhole = 0;
let hole = null;
if (NET === 'black') {
  const held = [];
  hole = createServer((s) => held.push(s));
  await new Promise((done) => hole.listen(0, '127.0.0.1', done));
  blackhole = hole.address().port;
}
console.log(`first evening: ${LABEL}, ${RUNS} run(s), exe ${exe}`);
const results = [];
for (let i = 1; i <= RUNS; i++) {
  console.log(`run ${i}/${RUNS} ...`);
  const r = MODE === 'startup' || MODE === 'folderadd' ? await growthRun(i, blackhole) : await oneRun(i, blackhole);
  results.push(r);
  console.log(r.error ? `  failed: ${r.error}` : `  done: first card ${ms(r.marks.home_first_card)} ms, new card ${ms(r.marks.new_card_on_home) ?? '-'} ms, pipeline done ${ms(r.marks.pipeline_done) ?? 'not finished'} ms`);
}
hole?.close();
const summary = summarise(results);
const out = {
  label: LABEL,
  mode: MODE,
  net: NET,
  exe,
  when: new Date().toISOString(),
  library: { movies: movies ? 'given' : null, shows: shows ? 'given' : null },
  note: 'ms since the exe was started; sinceScan is ms since "Scan my library" was pressed',
  summary,
  runs: results,
};
const outFile = String(args.get('out') ?? join(work, `result-${LABEL}.json`));
writeFileSync(outFile, JSON.stringify(out, null, 2));
console.log(`\nmark                    n   median(launch)  range              median(since scan)`);
for (const r of summary) {
  console.log(
    `${r.mark.padEnd(22)} ${String(r.n).padStart(2)}  ${String(r.launch.median).padStart(10)} ms  ${`${r.launch.min}-${r.launch.max}`.padEnd(16)} ${String(r.sinceScan.median).padStart(10)} ms`
  );
}
console.log(`\nwritten: ${outFile}`);
process.exit(results.some((r) => r.error) ? 1 : 0);
