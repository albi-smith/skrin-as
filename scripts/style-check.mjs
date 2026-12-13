#!/usr/bin/env node
/**
 * The shared base, kept: fails on a text size, colour, corner or gap written
 * out in a stylesheet (or an inline style) instead of by its name in
 * src/ui/base.css. Without it the set grew to 55 text sizes and 136 colours
 * one reasonable line at a time.
 *
 *   node scripts/style-check.mjs        part of `npm run verify`, js group
 *
 * It also counts the set itself, so a name added to base.css without thought
 * fails too. Padding, margins and widths are not checked: they belong to one
 * place each.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const BASE = 'src/ui/base.css';

/** How many names each kind may have in base.css. */
const LIMITS = { text: 8, colour: 21, corner: 4, gap: 8 };

/**
 * Every place allowed to write a value out. A rule is [selector, property,
 * why]; keep it as short as it is.
 */
const EXCEPTIONS = [
  [/^\.sub-sample/, /^(color|background|text-shadow|-webkit-text-stroke)$/, 'a made-up video picture with a subtitle on it: the colours a video and its subtitles have'],
  [/^(html|:root(\[data-(player|tv)='on'\])?(:not\(\[data-tv='on'\]\))?)$/, /^font-size$/, 'the root size: the knob every size hangs from'],
  [/^\.(stats-panel\.stats-wide|sw-)/, /^(font-size|border-radius|(row-|column-)?gap)$/, 'the player’s live figures are sized from the screen, everything inside in em of that one size'],
  [/^\.detail-score-source\.(imdb|rt|tmdb)$/, /^(background|color)$/, 'a score is known by its source’s own colour'],
  [/^(:root.*)?\.(tone|sound)-[a-z]+$/, /^(color|background-image)$/, 'a fact mark says its format by the colour of its letters'],
  [/^\.(line|mark)-[a-z0-9]+$/, /^(color|stroke)$/, 'curves in one graph must be told apart'],
  [/^\.skip-button\.compact$/, /^font-size$/, 'hides the words, not a size'],
];

/** Skrin's own drawings: a picture's colours are its own. */
const DRAWINGS = ['src/ui/FirstStartArt.tsx', 'src/ui/SubtitleLandscape.tsx'];

const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch|oklab|lab|lch|color)a?\(/i;
const NAMED = /(?:^|[\s,(])(?:white|black|red|orange|yellow|gold|green|blue|gr[ae]y|silver|purple|pink|brown|teal|navy)(?:$|[\s,)])/i;
const LENGTH = /(?:^|[\s(,])\.?\d[\d.]*(?:px|rem|em|%|vw|vh|vmin|vmax|cqw|cqh|ch|pt)\b/;

/** Every declaration of a stylesheet: { line, selector, property, value }. */
function declarations(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const found = [];
  const open = [];
  let part = '';
  let line = 1;
  let start = 1;
  for (const ch of text) {
    if (ch === '\n') line++;
    if (ch === '{') {
      open.push(part.trim().replace(/\s+/g, ' '));
      part = '';
    } else if (ch === ';' || ch === '}') {
      const m = part.trim().match(/^(--[\w-]+|[a-z-]+)\s*:\s*([\s\S]+)$/);
      if (m) found.push({ line: start, selector: open.at(-1) ?? '', property: m[1], value: m[2].replace(/\s+/g, ' ') });
      part = '';
      if (ch === '}') open.pop();
    } else {
      if (!part.trim()) start = line;
      part += ch;
    }
  }
  return found;
}

/**
 * What is wrong with a declaration, or null. `ownSizes` are the file's own
 * names for a text size, each one of the eight by another name.
 */
function fault({ property, value }, ownSizes) {
  if (property === 'font-size' && ownSizes.has(value.match(/^var\((--[\w-]+)\)$/)?.[1])) return null;
  if (property === 'font-size' && !/^(var\(--text-[\w]+\)|inherit)$/.test(value)) return 'text size';
  if (property === 'font' && value !== 'inherit' && !/var\(--text-/.test(value)) return 'text size';
  if (/^border-(?:[a-z]+-[a-z]+-)?radius$/.test(property) && LENGTH.test(value)) return 'corner';
  if (/^(row-|column-)?gap$/.test(property) && LENGTH.test(value)) return 'gap';
  if (/mask/.test(property)) return null;
  if (COLOUR.test(value)) return 'colour';
  if (/^(color|fill|stroke|outline|border|background|box-shadow|text-shadow|caret|accent|text-decoration)/.test(property) && NAMED.test(value)) return 'colour';
  return null;
}

function* walk(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const problems = [];
const used = new Set();
for (const path of walk('src')) {
  const file = relative(root, join(root, path)).split(sep).join('/');
  if (file === BASE) continue;
  if (file.endsWith('.css')) {
    const all = declarations(readFileSync(join(root, file), 'utf8'));
    const ownSizes = new Set(all.filter((d) => /^--(?!text-)/.test(d.property) && /^var\(--text-\w+\)$/.test(d.value)).map((d) => d.property));
    for (const d of all) {
      const what = fault(d, ownSizes);
      if (!what) continue;
      const parts = d.selector.split(/,\s*/);
      const allowed = EXCEPTIONS.findIndex(([sel, prop]) => prop.test(d.property) && parts.every((p) => sel.test(p)));
      if (allowed >= 0) used.add(allowed);
      else problems.push(`${file}:${d.line}  ${what}  ${d.selector} { ${d.property}: ${d.value} }`);
    }
  } else if (file.endsWith('.tsx') && !file.endsWith('.test.tsx') && !DRAWINGS.includes(file)) {
    readFileSync(join(root, file), 'utf8').split('\n').forEach((text, i) => {
      const m = text.match(/\b(fontSize|borderRadius|gap|rowGap|columnGap)\s*:\s*['"`]?\d|\b(color|background|backgroundColor|fill|stroke)(?:=|:\s*)["'`](?:#|rgb|hsl)/);
      if (m) problems.push(`${file}:${i + 1}  written in place  ${text.trim()}`);
    });
  }
}
EXCEPTIONS.forEach(([sel, , why], i) => {
  if (!used.has(i)) problems.push(`scripts/style-check.mjs  an exception nothing needs any more: ${sel} (${why})`);
});

// The set itself: the names given in the first :root block.
const names = { text: new Set(), colour: new Set(), corner: new Set(), gap: new Set() };
for (const { selector, property, value } of declarations(readFileSync(join(root, BASE), 'utf8'))) {
  if (selector !== ':root' || !property.startsWith('--')) continue;
  if (property.startsWith('--text-')) names.text.add(property);
  else if (property.startsWith('--corner-')) names.corner.add(property);
  else if (property.startsWith('--gap-')) names.gap.add(property);
  else if (COLOUR.test(value)) names.colour.add(property);
}
for (const [kind, limit] of Object.entries(LIMITS))
  if (names[kind].size > limit) problems.push(`${BASE}  ${names[kind].size} ${kind} names, at most ${limit}: ${[...names[kind]].join(' ')}`);

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} value(s) written out. Use the nearest name in ${BASE}.`);
  process.exit(1);
}
console.log(Object.entries(names).map(([k, v]) => `${v.size} ${k}`).join(', '));
