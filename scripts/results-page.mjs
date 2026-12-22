#!/usr/bin/env node
/**
 * Writes site/results.html ("Tested setups") from site/results.json.
 *
 * The JSON is the one place a result is kept: a device report becomes one
 * added row there, and this script writes the page again. The page is plain
 * HTML with no script, so it works from a file and loads nothing from other
 * sites. Its header and footer are taken from site/file-names.html, so a
 * change to the site's footer reaches this page too.
 *
 *   node scripts/results-page.mjs           write site/results.html
 *   node scripts/results-page.mjs --check   fail if the page is out of date
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'https://github.com/basswaves/skrin';

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The three parts of file-names.html this page shares. */
function frame(shell) {
  const header = shell.match(/<header class="top">[\s\S]*?<\/header>/)?.[0];
  const footer = shell.match(/<footer>[\s\S]*?<\/footer>/)?.[0];
  if (!header || !footer) throw new Error('site/file-names.html has no header or footer to share');
  return { header, footer };
}

/** A row three or more releases old may no longer be true; the page says so. */
const RELEASES = ['0.27.0', '0.26.0', '0.25.0', '0.24.0', '0.23.0', '0.22.0'];
function maybeStale(version, current) {
  if (!version) return false;
  const now = RELEASES.indexOf(current);
  if (now === -1) throw new Error(`add ${current} to RELEASES in scripts/results-page.mjs`);
  const at = RELEASES.indexOf(version);
  // A version from before this list is older than all of it.
  return at === -1 || at - now >= 3;
}

export function build(data, shell) {
  const { header, footer } = frame(shell);
  const marks = Object.fromEntries(data.legend.map((l) => [l.status, l]));
  const legend = data.legend
    .map(
      (l) =>
        `      <li><span class="st st-${esc(l.status)}" aria-hidden="true">${esc(l.mark)}</span> <b>${esc(l.name)}.</b> ${esc(l.text)}</li>`
    )
    .join('\n');
  const tables = data.tables
    .map((t) => {
      const rows = t.rows
        .map((r) => {
          const m = marks[r.status];
          const report = r.issue
            ? `<a href="${REPO}/issues/${r.issue}">#${r.issue}</a>`
            : '';
          const stale = maybeStale(r.version, data.skrin) ? ' <i>(may have changed)</i>' : '';
          return `        <tr>
          <td>${esc(r.setup)}</td>
          <td><span class="st st-${esc(r.status)}" title="${esc(m.name)}" aria-label="${esc(m.name)}">${esc(m.mark)}</span> ${esc(r.result)}${stale}</td>
          <td>${esc(r.how)}</td>
          <td>${esc(r.version)}</td>
          <td>${esc(r.date)}</td>
          <td>${report}</td>
        </tr>`;
        })
        .join('\n');
      return `    <h2 id="${esc(t.id)}">${esc(t.title)}</h2>
    <p class="intro">${esc(t.intro)}</p>
    <div class="tw">
      <table>
        <thead><tr><th>Setup</th><th>Result</th><th>How it was checked</th><th>Skrin</th><th>Date</th><th>Report</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table>
    </div>`;
    })
    .join('\n\n');

  const title = 'Tested setups';
  const description =
    'What has been tried with Skrin on real equipment, how each result was checked, and what is still unknown.';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — Skrin</title>
<meta name="description" content="${description}">
<link rel="canonical" href="https://skrin.org/results.html">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#0a0a0c">
<meta name="color-scheme" content="dark">

<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="icon" href="favicon-48.png" type="image/png" sizes="48x48">
<link rel="apple-touch-icon" href="apple-touch-icon.png">

<meta property="og:type" content="article">
<meta property="og:site_name" content="Skrin">
<meta property="og:title" content="${title} — Skrin">
<meta property="og:description" content="${description}">
<meta property="og:url" content="https://skrin.org/results.html">
<meta property="og:image" content="https://skrin.org/img/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title} — Skrin">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="https://skrin.org/img/og.jpg">

<script>document.documentElement.className+=" js"</script>
<link rel="stylesheet" href="style.css">
<style>
main h1{font-size:clamp(2.2rem,6vw,3.6rem);max-width:22ch}
main h2{font-size:clamp(1.5rem,3.4vw,2rem);margin-top:48px;max-width:none}
main .list{max-width:48rem;margin:18px 0 0;padding-left:0;list-style:none;color:#cfcfd8;display:grid;gap:10px}
main .tw{overflow-x:auto;margin-top:18px;border:1px solid var(--line);border-radius:12px;background:var(--card)}
main table{width:100%;border-collapse:collapse;font-size:.92rem;min-width:46rem}
main th,main td{text-align:left;vertical-align:top;padding:10px 14px;border-bottom:1px solid var(--line)}
main th{font:600 .72rem var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
main tr:last-child td{border-bottom:0}
main td:nth-child(1){min-width:12rem}
main td:nth-child(2){min-width:18rem}
main .st{display:inline-block;min-width:1.4em;font-weight:700;color:var(--accent-text)}
main .st-unknown{color:var(--dim)}
main .st-problem{color:#ff8a7a}
main .st-verified{color:#7fdc9a}
main td i{color:var(--dim)}
</style>
</head>
<body id="top">
<a class="skip" href="#main">Skip to content</a>

${header}

<main id="main">
<section>
  <div class="wrap">
    <p class="chap">Guide · Testing</p>
    <h1>${title}</h1>
    <p class="intro">Skrin has no tracking, so the only way anyone learns whether it works on a setup is a person saying so. This page lists what has been tried, <b>how</b> each result was checked, and what nobody has tried yet. Updated ${esc(data.updated)}, for Skrin ${esc(data.skrin)}.</p>
    <p class="intro">Only a result a person saw on the TV's or receiver's own display counts as verified. A row three or more releases old is marked as possibly changed. Want to add yours? <a href="test.html">One evening with Skrin</a> is a 20 minute test, and the <a href="${REPO}/issues/new?template=device_report.yml">device report</a> is where the result goes. "It all worked" is as useful as a problem.</p>

    <h2>What the marks mean</h2>
    <ul class="list">
${legend}
    </ul>

${tables}
  </div>
</section>
</main>

${footer}
</body>
</html>
`;
}

export function pageFor(root_ = root) {
  const data = JSON.parse(readFileSync(join(root_, 'site/results.json'), 'utf8'));
  const shell = readFileSync(join(root_, 'site/file-names.html'), 'utf8').replace(/\r\n/g, '\n');
  return build(data, shell);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const out = join(root, 'site/results.html');
  const html = pageFor();
  if (process.argv.includes('--check')) {
    let have = '';
    try {
      have = readFileSync(out, 'utf8').replace(/\r\n/g, '\n');
    } catch {
      /* missing */
    }
    if (have !== html) {
      console.error('site/results.html is out of date: node scripts/results-page.mjs');
      process.exit(1);
    }
    console.log('site/results.html is up to date');
  } else {
    writeFileSync(out, html);
    console.log('wrote site/results.html');
  }
}
