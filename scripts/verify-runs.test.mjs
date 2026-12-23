import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STILL_RUNNING, waitForRuns } from './verify-runs.mjs';

let dir;
let said;
const children = [];
const times = { limitMs: 30_000, graceMs: 20_000, pollMs: 50 };

// Real processes on a busy machine: wait for what happened, never a fixed time.
vi.setConfig({ testTimeout: 60_000 });
const until = (what) => vi.waitFor(() => expect(what()).toBe(true), { timeout: 20_000, interval: 50 });
const records = () => readdirSync(dir).filter((f) => f.endsWith('.json'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'verify-runs-'));
  said = [];
  vi.spyOn(console, 'log').mockImplementation((line) => said.push(line));
});
afterEach(() => {
  for (const c of children.splice(0)) c.kill();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

/** A real process keeping a real record, as verify does. */
function run(body) {
  const module = pathToFileURL(join(import.meta.dirname, 'verify-runs.mjs')).href;
  const code = `import { beginRun } from ${JSON.stringify(module)};
    const run = beginRun(${JSON.stringify(dir)}); ${body}`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'ignore' });
  children.push(child);
  return child;
}

it('waits for a run that was only just started, and passes when it passes', async () => {
  run(`run.stepStarted('tsc'); setTimeout(() => { run.stepEnded('tsc'); run.say('All passed'); process.exit(0); }, 700);`);
  expect(await waitForRuns(dir, times)).toBe(0);
  expect(said).toEqual(['All passed']);
});

it('fails when the run fails', async () => {
  run(`setTimeout(() => { run.say('FAILED: tsc'); process.exit(1); }, 300);`);
  expect(await waitForRuns(dir, times)).toBe(1);
  expect(said).toEqual(['FAILED: tsc']);
});

it('waits for both runs, and fails when either does', async () => {
  const go = join(dir, 'go');
  for (const code of [1, 0])
    run(`const { existsSync } = await import('node:fs');
      setInterval(() => existsSync(${JSON.stringify(go)}) && process.exit(${code}), 50);`);
  await until(() => records().length === 2);
  const result = waitForRuns(dir, times); // has seen both runs when this returns
  writeFileSync(go, '');
  expect(await result).toBe(1);
});

it('says what is still going when its time is up', async () => {
  run(`run.stepStarted('playwright'); setTimeout(() => {}, 60_000);`);
  await until(() => records().some((f) => readFileSync(join(dir, f), 'utf8').includes('playwright')));
  expect(await waitForRuns(dir, { ...times, limitMs: 200 })).toBe(STILL_RUNNING);
  expect(said.at(-1)).toMatch(/^STILL RUNNING: playwright \(\d+ s\)/);
});

it('never calls a killed run a pass', async () => {
  const gone = spawn(process.execPath, ['-e', '']);
  await new Promise((r) => gone.on('exit', r));
  const file = join(dir, `1-${gone.pid}.json`);
  writeFileSync(file, JSON.stringify({ pid: gone.pid, started: 1, ended: null, code: null, lines: ['PASS  tsc'], going: {} }));
  const old = new Date(Date.now() - 60_000);
  utimesSync(file, old, old);
  expect(await waitForRuns(dir, { ...times, graceMs: 100 })).toBe(1);
  expect(said.at(-1)).toMatch(/not a pass/);
});

it('says so when there is no run at all', async () => {
  expect(await waitForRuns(dir, { ...times, graceMs: 100 })).toBe(1);
  expect(said).toEqual(['No verify run found in this checkout.']);
});
