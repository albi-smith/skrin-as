#!/usr/bin/env node
/**
 * Writes the list "What leaves your computer" into site/privacy.html from
 * src/trust/whatLeaves.json, the same words Settings → Privacy shows.
 *
 * The list is plain HTML in the page, between the two `whatLeaves` comments,
 * so it can be read without scripts, saved or searched. Everything outside the
 * comments is written by hand and left alone. `src/trust/whatLeaves.test.ts`
 * fails when the page is behind the JSON.
 *
 *   node scripts/privacy-page.mjs           write the list into the page
 *   node scripts/privacy-page.mjs --check   fail if the page is out of date
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const START = '<!--whatLeaves: written by scripts/privacy-page.mjs-->';
const END = '<!--/whatLeaves-->';

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function list(data) {
  const out = [`  <h2 id="title">${esc(data.title)}</h2>`, `  <p>${esc(data.intro)}</p>`, `  <p>${esc(data.keep)}</p>`];
  const line = (label, html) => out.push(`  <p class="line"><b>${label}:</b> ${html}</p>`);
  for (const s of data.services) {
    out.push(`  <h3 id="${esc(s.id)}">${esc(s.name)}</h3>`);
    if (s.hosts.length) line('Hosts', s.hosts.map((h) => `<code>${esc(h)}</code>`).join(' '));
    line('What it sends', esc(s.sends));
    line('When', esc(s.when));
    line('What stops it', esc(s.stop));
  }
  out.push('  <h3 id="links">Links that open in your browser</h3>', `  <p>${esc(data.links.intro)}</p>`);
  for (const h of data.links.hosts) out.push(`  <p class="line"><code>${esc(h.host)}</code>: ${esc(h.for)}</p>`);
  out.push(`  <p>${esc(data.local)}</p>`);
  return out.join('\n');
}

/** The page with the list as `data` has it. Keeps the page's own line endings. */
export function build(data, page) {
  const crlf = page.includes('\r\n');
  const text = page.replace(/\r\n/g, '\n');
  const from = text.indexOf(START);
  const to = text.indexOf(END);
  if (from < 0 || to < from) throw new Error('site/privacy.html has lost its whatLeaves comments');
  const html = `${text.slice(0, from + START.length)}\n${list(data)}\n  ${text.slice(to)}`;
  return crlf ? html.replace(/\n/g, '\r\n') : html;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const file = join(root, 'site/privacy.html');
  const have = readFileSync(file, 'utf8');
  const want = build(JSON.parse(readFileSync(join(root, 'src/trust/whatLeaves.json'), 'utf8')), have);
  if (!process.argv.includes('--check')) {
    writeFileSync(file, want);
    console.log('wrote site/privacy.html');
  } else if (have !== want) {
    console.error('site/privacy.html is out of date: node scripts/privacy-page.mjs');
    process.exit(1);
  } else {
    console.log('site/privacy.html is up to date');
  }
}
