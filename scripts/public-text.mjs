#!/usr/bin/env node
/**
 * Which public sentences may a release have made untrue?
 *
 * For every CHANGELOG entry newer than a tag, lists the lines of public text
 * (skrin.org pages, README, user docs) that talk about the same thing and
 * were NOT edited since that tag. A person (or session) reads the list and
 * either fixes the sentence or decides it still holds. It cannot tell true
 * from false; it only makes sure nobody forgets to look.
 *
 * Why: 0.26.0 bundled ffmpeg. CHANGELOG and docs/SETUP.md said so, but
 * site/blu-ray.html kept "ffmpeg, an optional extra installed separately"
 * for a release, and the homepage kept "tried on one TV box" after more
 * boxes were reported. Nothing failed; nobody looked.
 *
 *   node scripts/public-text.mjs ffmpeg codec    every public line naming these
 *                                                 (the writer of a change, same commit)
 *   node scripts/public-text.mjs                 release sweep: since the latest tag
 *   node scripts/public-text.mjs --since v0.25.0 release sweep: everything after 0.25.0
 *
 * The keyword form is the precise one: whoever changes what users get, install
 * or can rely on looks up its subject and fixes every line in the same commit.
 * The sweep is the net at the release gate (skill skrin-release): rough word
 * matching, so most of what it lists still holds; it is read, not obeyed.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });

/** Public text a user reads. Dev docs (DESIGN, GOTCHAS, HISTORY) are history, not promises. */
const PUBLIC = [
  'README.md',
  ...['FEATURES', 'INSTALL', 'PLATFORMS', 'SETUP', 'TROUBLESHOOTING', 'ROADMAP'].map((d) => `docs/${d}.md`),
  ...readdirSync(join(root, 'site')).filter((f) => f.endsWith('.html') && f !== 'results.html' && f !== '404.html').map((f) => `site/${f}`),
];

/** Words too common in Skrin's text to say what an entry is about. */
const STOP = new Set(`skrin kinema with from that this they them when what which where there their than then into onto
  your yours have has had does done doing will would could should can cannot only also just more most less some
  each every other another still again once first last next before after while about over under same like very
  much many being been were was are is it its the and for not now new now no yes all any but own one two three
  says said shows show shown makes made make works work working gets get getting comes come goes go keeps keep
  instead whole part parts thing things way ways time times back side page pages screen screens open opens
  setting settings button buttons file files film films title titles library player play plays playing
  windows linux android version versions release releases skrin's it's isn't doesn't don't can't won't`.split(/\s+/));

const args = process.argv.slice(2);
const keywords = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const since = args.includes('--since') ? args[args.indexOf('--since') + 1] : git('describe', '--tags', '--abbrev=0').trim();
const sinceVer = since.replace(/^v/, '');

/** CHANGELOG entries in sections newer than `since` (and Unreleased). */
function entries() {
  const out = [];
  let section = null;
  let cur = null;
  const flush = () => { if (cur && section) out.push({ section, text: cur.trim() }); cur = null; };
  for (const line of readFileSync(join(root, 'CHANGELOG.md'), 'utf8').split(/\r?\n/)) {
    const h = line.match(/^## \[([^\]]+)\]/);
    if (h) {
      flush();
      if (h[1] === sinceVer) break;
      section = h[1];
      continue;
    }
    if (/^### /.test(line)) { flush(); continue; }
    if (/^- /.test(line)) { flush(); cur = line.slice(2); continue; }
    if (cur !== null && /^\s+\S/.test(line)) cur += ' ' + line.trim();
    else if (cur !== null && line.trim() === '') flush();
  }
  flush();
  return out;
}

/** Rough stem, so "installed", "installs" and "install" meet. */
const stem = (w) => w.replace(/(ations?|ings?|ed|es|s)$/, '').replace(/(.)\1$/, '$1');
const words = (s) => (s.toLowerCase().match(/[a-z0-9][a-z0-9.+-]*[a-z0-9]/g) || [])
  .filter((w) => w.length >= 4 && !STOP.has(w) && !/^\d+(\.\d+)*$/.test(w))
  .map(stem)
  .filter((w) => w.length >= 3 && !STOP.has(w));

/** The lead of an entry: its bold opening if it has one, else its first sentence. */
const lead = (t) => (t.match(/^\*\*(.+?)\*\*/) || t.match(/^(.+?[.!?])(\s|$)/) || [, t])[1];

/** Public lines, without HTML tags, and which of them changed since the tag. */
const lines = [];
for (const file of PUBLIC) {
  let text;
  try { text = readFileSync(join(root, file), 'utf8'); } catch { continue; }
  const changed = new Set();
  for (const m of git('diff', '-U0', since, '--', file).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = +m[1];
    const n = m[2] === undefined ? 1 : +m[2];
    for (let i = start; i < start + n; i++) changed.add(i);
  }
  text.split(/\r?\n/).forEach((raw, i) => {
    if (/"@type"/.test(raw)) return; // structured data repeats the visible FAQ; read once
    const plain = raw.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain.length < 25) return;
    lines.push({ file, n: i + 1, plain, set: new Set(words(plain)), changed: changed.has(i + 1) });
  });
}

/** How many public lines use a word: rare words say more. */
const df = new Map();
for (const l of lines) for (const w of l.set) df.set(w, (df.get(w) || 0) + 1);

if (keywords.length) {
  const res = keywords.map((k) => new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'));
  const hits = lines.filter((l) => res.some((r) => r.test(l.plain)));
  for (const l of hits) console.log(`${l.file}:${l.n}  ${l.plain.slice(0, 160)}`);
  console.log(`\n${hits.length} public lines name ${keywords.join(' / ')}. Each must still be true after your change.`);
  process.exit(0);
}

/** Rare words say more: log(lines / lines using it). */
const idf = (w) => Math.log(lines.length / df.get(w));
const MIN_SCORE = Number(args.includes('--min') ? args[args.indexOf('--min') + 1] : 18);
const PER_ENTRY = 2;

let total = 0;
let shown = 0;
for (const e of entries()) {
  const leadTerms = new Set(words(lead(e.text)));
  const terms = [...new Set(words(e.text))].filter((w) => df.has(w));
  const hits = [];
  for (const l of lines) {
    if (l.changed) continue;
    const shared = terms.filter((w) => l.set.has(w));
    if (shared.length < 2) continue;
    const score = shared.reduce((sum, w) => sum + idf(w) * (leadTerms.has(w) ? 2 : 1), 0);
    if (score >= MIN_SCORE) hits.push({ l, shared, score });
  }
  if (!hits.length) continue;
  hits.sort((a, b) => b.score - a.score);
  shown++;
  console.log(`\n[${e.section}] ${lead(e.text).replace(/\*\*/g, '').slice(0, 110)}`);
  for (const { l, shared, score } of hits.slice(0, PER_ENTRY)) {
    console.log(`  ${score.toFixed(0).padStart(2)}  ${l.file}:${l.n}  (${shared.join(', ')})  ${l.plain.slice(0, 140)}`);
  }
  total += Math.min(hits.length, PER_ENTRY);
}
console.log(total
  ? `\n${total} unedited public lines under ${shown} entries to read (since ${since}). Fix each sentence that no longer holds; the rest stand.`
  : `Nothing to read since ${since}.`);
