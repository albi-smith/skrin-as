/**
 * What `npm run verify` is doing, written down, so that another command can
 * wait for it: `npm run verify -- --wait`.
 *
 * Each run keeps one small file, .verify/runs/<start>-<pid>.json, with the
 * lines it has printed and the steps still going. A run that is killed cannot
 * say so, so it also touches its file every few seconds: a file that is no
 * longer touched, from a process that is gone, is a run that never finished,
 * and that is never reported as a pass.
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BEAT_MS = 5_000;
const DEAD_MS = 30_000;
const KEEP = 20;

export const STILL_RUNNING = 2;

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const minutes = (ms) => (ms < 90_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);
const clock = (ms) => new Date(ms).toTimeString().slice(0, 5);

/** Starts the record of this run. Everything said through it is printed too. */
export function beginRun(dir) {
  mkdirSync(dir, { recursive: true });
  for (const old of readdirSync(dir).filter((f) => f.endsWith('.json')).sort().slice(0, -KEEP))
    rmSync(join(dir, old), { force: true });

  const state = { pid: process.pid, started: Date.now(), ended: null, code: null, lines: [], going: {} };
  const file = join(dir, `${state.started}-${process.pid}.json`);
  const save = () => {
    // Written beside and moved into place: a reader never sees half a file.
    // The record must never fail the run, and Windows refuses the move while
    // another program has the file open.
    try {
      writeFileSync(`${file}.tmp`, JSON.stringify(state));
      renameSync(`${file}.tmp`, file);
    } catch {}
  };
  save();
  setInterval(() => {
    try {
      utimesSync(file, new Date(), new Date());
    } catch {}
  }, BEAT_MS).unref();
  process.on('exit', (code) => {
    state.ended = Date.now();
    state.code = code;
    // The verdict is the one write that must land.
    for (let i = 0; i < 50; i++) {
      save();
      try {
        if (JSON.parse(readFileSync(file, 'utf8')).ended) break;
      } catch {}
    }
  });

  return {
    say(text) {
      console.log(text);
      state.lines.push(text);
      save();
    },
    stepStarted(name) {
      state.going[name] = Date.now();
      save();
    },
    stepEnded(name) {
      delete state.going[name];
      save();
    },
  };
}

function readRuns(dir) {
  let names = [];
  try {
    names = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  } catch {}
  const runs = [];
  for (const name of names) {
    try {
      const file = join(dir, name);
      const run = JSON.parse(readFileSync(file, 'utf8'));
      const quiet = Date.now() - statSync(file).mtimeMs;
      const status = run.ended ? 'ended' : quiet > DEAD_MS && !alive(run.pid) ? 'killed' : 'running';
      runs.push({ ...run, name, status });
    } catch {}
  }
  return runs;
}

function report(run) {
  for (const line of run.lines) console.log(line);
  if (run.status === 'killed') {
    console.log('STOPPED before it finished: not a pass. Run it again.');
    return 1;
  }
  return run.code ?? 1;
}

/**
 * Waits for the runs going in this checkout and prints what they printed.
 * Returns the exit code: 0 passed, 1 failed or stopped, 2 still running.
 *
 * @param {string} dir where the runs are
 * @param {{ limitMs: number, graceMs?: number, pollMs?: number }} times
 *   graceMs: how long a run just started in the background has to show up
 */
export async function waitForRuns(dir, { limitMs, graceMs = 20_000, pollMs = 1_000 }) {
  const t0 = Date.now();
  let going = [];
  for (;;) {
    const runs = readRuns(dir);
    going = runs.filter((r) => r.status === 'running').map((r) => r.name);
    const last = runs.at(-1);
    if (going.length || (last?.ended && t0 - last.ended < 15_000)) break;
    if (Date.now() - t0 >= graceMs) break;
    await pause(Math.min(pollMs, graceMs));
  }

  if (!going.length) {
    const last = readRuns(dir).at(-1);
    if (!last) {
      console.log('No verify run found in this checkout.');
      return 1;
    }
    const ended = last.ended ? ` and ended ${minutes(Date.now() - last.ended)} ago` : '';
    console.log(`No run is going. The last one started ${clock(last.started)}${ended}:`);
    return report(last);
  }

  for (;;) {
    const mine = readRuns(dir).filter((r) => going.includes(r.name));
    const left = mine.filter((r) => r.status === 'running');
    if (!left.length) return mine.map(report).reduce((a, b) => Math.max(a, b ? 1 : 0), mine.length ? 0 : 1);
    if (Date.now() - t0 >= limitMs) {
      for (const run of mine) {
        for (const line of run.lines) console.log(line);
        const steps = Object.entries(run.going).map(([n, at]) => `${n} (${minutes(Date.now() - at)})`);
        if (run.status === 'running') console.log(`STILL RUNNING: ${steps.join(', ') || 'starting'}. Wait again.`);
      }
      return STILL_RUNNING;
    }
    await pause(pollMs);
  }
}
