#!/usr/bin/env node
/**
 * Writes the parts several pages of skrin.org share into the pages themselves,
 * as plain HTML between comments, so everything can be read without scripts:
 *
 *   top, foot          the menu and the end of the page, on every page
 *   formats:short/full the table of formats, from site/formats.json
 *   roadmap, released  roadmap.html, from docs/ROADMAP.md and CHANGELOG.md
 *
 * Everything outside the comments is written by hand and left alone.
 * site/results.html takes its menu from file-names.html (results-page.mjs), so
 * run this first. pages.yml runs it at every publish: the public roadmap page
 * follows the two files by itself.
 *
 *   node scripts/site-pages.mjs           write the pages
 *   node scripts/site-pages.mjs --check   fail if a page is out of date (the
 *                                         roadmap page is not checked: it is
 *                                         written again at every publish)
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'https://github.com/basswaves/skrin';
const LOGO = '<svg viewBox="80 125 350 262" aria-hidden="true"><circle cx="311" cy="256" r="104" fill="#FF5A00"/><rect x="97" y="140" width="210" height="232" rx="24" fill="#F3EBDD"/></svg>';
const MENU = [
  ['Picture and sound', 'picture-and-sound.html'],
  ['How it works', 'how-it-works.html'],
  ['Compare', 'compare.html'],
  ['Roadmap', 'roadmap.html'],
  ['Help', 'help.html'],
  ['Download', 'download.html'],
];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function top(page) {
  const links = MENU.map(([n, u]) => `<a href="${u}"${u === page ? ' aria-current="page"' : ''}>${n}</a>`).join('');
  return `<header class="top">
  <div class="wrap bar">
    <a class="brand" href="./">${LOGO}Skrin</a>
    <nav aria-label="Main">${links}</nav>
    <details class="menu"><summary>Menu</summary><div>${links}</div></details>
  </div>
</header>`;
}

export function foot() {
  const list = (title, rows) =>
    `    <div>
      <h4>${title}</h4>
      <ul>
${rows.map(([n, u]) => `        <li><a href="${u}">${n}</a></li>`).join('\n')}
      </ul>
    </div>`;
  return `<footer>
  <div class="wrap foot">
    <div>
      <a class="brand" href="./">${LOGO}Skrin</a>
      <p>Free and open source (MIT). <a href="how-it-works.html#made">Made by one person, together with Claude</a>.</p>
      <p style="margin-top:12px">This site loads nothing from other sites and has no analytics.</p>
    </div>
${list('Skrin', MENU)}
${list('Guides', [
  ['Tested setups', 'results.html'],
  ['One evening with Skrin', 'test.html'],
  ['How to name your files', 'file-names.html'],
  ['How to rip DVDs and Blu-rays', 'blu-ray.html'],
  ['Privacy', 'privacy.html'],
])}
${list('On GitHub', [
  ['Source', REPO],
  ['Changelog', `${REPO}/blob/master/CHANGELOG.md`],
  ['Discussions', `${REPO}/discussions`],
  ['Report a bug or a device', `${REPO}/issues/new/choose`],
  ['Contributing', `${REPO}/blob/master/CONTRIBUTING.md`],
  ['Security', `${REPO}/blob/master/SECURITY.md`],
])}
    <p class="legal">This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB. Kodi, Plex, Jellyfin, VLC, MPC-HC, Dolby, Dolby Vision, Dolby Atmos, DTS and other names are trademarks of their respective owners; Skrin is not affiliated with or endorsed by any of them, and names them only to say what it works with or is compared to. Film posters and artwork in the pictures belong to their owners; <em>Sintel</em> is © Blender Foundation, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.</p>
  </div>
</footer>`;
}

const MARK = {
  y: '<circle cx="12" cy="12" r="11" fill="#ff5a00"/><path d="M7 12.4l3.4 3.4L17 9" fill="none" stroke="#0a0a0c" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  d: '<circle cx="12" cy="12" r="9.8" fill="none" stroke="#ff5a00" stroke-width="2.4"/><path d="M12 2.2a9.8 9.8 0 0 0 0 19.6z" fill="#ff5a00"/>',
  n: '<circle cx="12" cy="12" r="9.8" fill="none" stroke="#6d675f" stroke-width="2.4"/>',
};

export function formats(data, short) {
  const cell = (c) => `<td class="${c[0]}"><svg viewBox="0 0 24 24" aria-hidden="true">${MARK[c[0]]}</svg><span>${esc(c.slice(2))}</span></td>`;
  const row = (r) => `    <tr class="r" id="${short ? 'f-' : ''}${r.id}"><th scope="row"><button type="button">${esc(r.name)}</button></th>${cell(r.windows)}${cell(r.linux)}${cell(r.android)}</tr>
    <tr class="x"><td colspan="4">${esc(r.why)}</td></tr>`;
  const body = data.groups
    .flatMap((g) => (short ? g.rows.filter((r) => r.short).map(row) : [`    <tr class="g"><th colspan="4" scope="colgroup">${esc(g.name)}</th></tr>`, ...g.rows.map(row)]))
    .join('\n');
  return `<table class="spec">
  <thead><tr><th><span class="sr">Format</span></th><th scope="col">Windows 11</th><th scope="col">Linux</th><th scope="col">Android TV<small>early version</small></th></tr></thead>
  <tbody>
${body}
  </tbody>
</table>`;
}

/** The little Markdown the two files use, as HTML. Links inside the repository go to GitHub. */
function md(s) {
  const url = (u) => (/^https?:/.test(u) ? u : u.startsWith('#') ? `${REPO}/blob/master/docs/ROADMAP.md${u}` : `${REPO}/blob/master/${u.startsWith('../') ? u.slice(3) : `docs/${u}`}`);
  return esc(s.replace(/\s+/g, ' ').replace(/ — /g, ', ').trim())
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) => `<a href="${url(u)}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}
const section = (text, name) => {
  const from = text.indexOf(`\n## ${name}\n`);
  if (from < 0) throw new Error(`docs/ROADMAP.md has no "## ${name}"`);
  const rest = text.slice(from + name.length + 5);
  const to = rest.search(/\n## /);
  return (to < 0 ? rest : rest.slice(0, to)).replace(/\n---\s*$/, '');
};
const card = (title, html) => `      <details><summary>${title}</summary><div class="a">${html}</div></details>`;

/** Titles that would say the heading of their own list again. */
const LATER = { 'Further ahead, no date': 'Someday' };

export function roadmap(text) {
  const paras = section(text, 'Next').split(/\n\s*\n/).map((p) => p.trim());
  const next = [];
  const far = [];
  let bucket = next;
  for (const p of paras) {
    const m = p.match(/^\*\*([^*]+?)[.:,]?\*\*[.:,]?\s*([\s\S]*)$/);
    if (!m) {
      // A paragraph without a title belongs to the one before it; the done list and the opening lines do not.
      if (bucket.length && !p.startsWith('(')) bucket[bucket.length - 1].text += `\n\n${p}`;
      continue;
    }
    if (/^Further ahead/.test(m[1])) bucket = far;
    if (m[1] === 'Android') bucket = next;
    bucket.push({ title: bucket === far ? (LATER[m[1]] ?? m[1].split(/[,:] /)[0]) : m[1], text: m[2] });
  }
  if (next.length < 3 || !far.length) throw new Error('docs/ROADMAP.md "Next" no longer reads as titled paragraphs');
  const html = (t) => t.split(/\n\n/).map((p) => `<p>${md(p.charAt(0).toUpperCase() + p.slice(1))}</p>`).join('');
  const cards = (rows) => rows.map((r) => card(md(r.title), html(r.text))).join('\n');
  const thinking = [...section(text, 'Being considered').matchAll(/\n### ([^\n]+)\n\n([\s\S]*?)(?=\n### |$)/g)];
  const no = section(text, 'Not planned').split(/\n- /).slice(1).map((b) => b.replace(/\s+/g, ' '));
  const group = (title, line, body) => `  <section class="wrap stage">
    <div><h2>${title}</h2><p class="lead">${line}</p></div>
    <div class="faq">
${body}
    </div>
  </section>`;
  return [
    group('Next.', 'Roughly in this order.', cards(next)),
    group('Further ahead.', 'No dates, and no promises.', `${cards(far)}\n${thinking.map((m) => card(md(m[1]), m[2].split(/\n\n/).map((p) => (/^- /.test(p) ? `<ul>${p.split(/\n- |^- /).filter(Boolean).map((l) => `<li>${md(l)}</li>`).join('')}</ul>` : `<p>${md(p)}</p>`)).join(''))).join('\n')}`),
    group('Not planned.', 'Turned down, with the reason.', no.map((b) => {
      const m = b.match(/^\*\*(.+?)\.?\*\*[.,]?\s*(.*)$/);
      const words = m ? m[2] : b;
      // A bullet that goes on in the same sentence is shown whole.
      return card(md(m ? m[1] : b), `<p>${md(/^[A-Z]/.test(words) ? words : b)}</p>`);
    }).join('\n')),
  ].join('\n');
}

export function released(text, versions = 2, most = 6) {
  const parts = text.split(/\n## \[/).slice(1);
  const out = [];
  for (const p of parts) {
    const head = p.match(/^([^\]]+)\](?:\s*—\s*(\S+))?/);
    const items = [...p.matchAll(/^- \*\*(.+?)\*\*/gm)].map((m) => m[1].replace(/[.:]$/, ''));
    if (!items.length) continue;
    const unreleased = head[1] === 'Unreleased';
    if (!unreleased && versions-- <= 0) break;
    const more = items.length - most;
    out.push(`    <div class="rel">
      <h3>${unreleased ? 'In the next version' : esc(head[1])}</h3>
      <p>${unreleased ? 'Finished, not out yet' : esc(head[2] ?? '')}</p>
      <ul>
${items.slice(0, most).map((i) => `        <li>${md(i)}</li>`).join('\n')}
${more > 0 ? `        <li><a href="${REPO}/blob/master/CHANGELOG.md">and ${more} more</a></li>\n` : ''}      </ul>
    </div>`);
  }
  if (out.length < 2) throw new Error('CHANGELOG.md no longer reads as versions with bold entries');
  return out.join('\n');
}

const put = (html, name, body) => {
  const a = `<!--${name}-->`;
  const b = `<!--/${name}-->`;
  const from = html.indexOf(a);
  const to = html.indexOf(b);
  if (from < 0 && to < 0) return html;
  if (from < 0 || to < from) throw new Error(`the comments ${a} and ${b} do not match`);
  return `${html.slice(0, from + a.length)}\n${body}\n${html.slice(to)}`;
};

export function build(page, html, src) {
  const crlf = html.includes('\r\n');
  let t = html.replace(/\r\n/g, '\n');
  t = put(t, 'top', top(page));
  t = put(t, 'foot', foot());
  t = put(t, 'formats:short', formats(src.formats, true));
  t = put(t, 'formats:full', formats(src.formats, false));
  t = put(t, 'roadmap', roadmap(src.roadmap));
  t = put(t, 'released', released(src.changelog));
  return crlf ? t.replace(/\n/g, '\r\n') : t;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const read = (f) => readFileSync(join(root, f), 'utf8');
  const src = { formats: JSON.parse(read('site/formats.json')), roadmap: read('docs/ROADMAP.md').replace(/\r\n/g, '\n'), changelog: read('CHANGELOG.md').replace(/\r\n/g, '\n') };
  const check = process.argv.includes('--check');
  const behind = [];
  for (const f of readdirSync(join(root, 'site')).filter((n) => n.endsWith('.html') && n !== 'results.html' && n !== '404.html')) {
    const have = read(`site/${f}`);
    const want = build(f, have, src);
    if (have === want) continue;
    if (!check) writeFileSync(join(root, 'site', f), want);
    if (!(check && f === 'roadmap.html')) behind.push(f);
  }
  if (check && behind.length) {
    console.error(`out of date: ${behind.join(', ')}. Run node scripts/site-pages.mjs, then node scripts/results-page.mjs`);
    process.exit(1);
  }
  console.log(check ? 'the shared parts of site/ are up to date' : `wrote ${behind.join(', ') || 'nothing, all up to date'}`);
}
