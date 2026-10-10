#!/usr/bin/env node
/**
 * Mechanical UI fixes that touch many files, kept as a script so they can be re-run after a merge
 * instead of resolving the same one-line conflicts by hand.
 *
 *   node scripts/ui-polish.cjs            list what is still wrong (exit 1 if anything)
 *   node scripts/ui-polish.cjs --apply    fix it in place
 *   node scripts/ui-polish.cjs --apply --only=contrast   run a single rule (contrast | fontsize | tap)
 *
 * Rules:
 *   1. contrast  light-grey / pale-red text colours that fail 4.5:1 on white -> accessible equivalents
 *   2. fontsize  text smaller than 12 -> 12
 *   3. tap       TouchableOpacity from react-native -> ui/Tap (import swap only, JSX untouched)
 *
 * Line endings (CRLF/LF) and a leading BOM are preserved.
 */
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'src');
const apply = process.argv.includes('--apply');
const only = (process.argv.find((a) => a.startsWith('--only=')) ?? '').slice(7); // contrast | fontsize | tap
const on = (rule) => !only || only === rule;

/** Text colours below 4.5:1 on white, with the closest accessible replacement (>= 4.8:1 on every light surface in use). */
const COLOR_MAP = {
  '#98A2B3': '#5F6B7A',
  '#9E9E9E': '#5F6B7A',
  '#8A8F99': '#5F6B7A',
  '#E53935': '#C62828',
  // Pass on white but not on the tinted / light-grey cards the app also uses.
  '#757575': '#5F6B7A',
  '#D92D20': '#B42318',
  '#198754': '#157347',
};
const colorKeys = Object.keys(COLOR_MAP).map((c) => c.slice(1)).join('|');
// `color: '#xxx'` (not backgroundColor/borderColor/...) and JSX `color="#xxx"` / `color={'#xxx'}` (icons).
const COLOR_STYLE = new RegExp(`(?<![A-Za-z])color:(\\s*)(['"])#(${colorKeys})\\2`, 'gi');
const COLOR_JSX = new RegExp(`(?<![A-Za-z])color=(\\{?)(['"])#(${colorKeys})\\2`, 'gi');
const SMALL_FONT = /fontSize:(\s*)(9|10|11)\b/g;
const RN_IMPORT = /import\s*\{([^}]*)\}\s*from\s*(['"])react-native\2;?/s;

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith('.tsx') && !full.includes(`${path.sep}ui${path.sep}`)) out.push(full);
  }
  return out;
}

function swapTap(text, file) {
  if (!text.includes('<TouchableOpacity')) return { text, n: 0 };
  const m = RN_IMPORT.exec(text);
  if (!m || !/\bTouchableOpacity\b/.test(m[1])) return { text, n: 0 };
  let body = m[1].replace(/TouchableOpacity,[ \t]*/, '');
  if (body === m[1]) body = m[1].replace(/,\s*TouchableOpacity/, '');
  if (body === m[1]) return { text, n: 0 };
  let rel = path.relative(path.dirname(file), path.join(SRC, 'ui', 'Tap')).split(path.sep).join('/');
  if (!rel.startsWith('.')) rel = `./${rel}`;
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const q = m[2];
  const stmt = m[0].replace(m[1], body);
  const added = `${eol}import { Tap as TouchableOpacity } from ${q}${rel}${q};`;
  return { text: text.slice(0, m.index) + stmt + added + text.slice(m.index + m[0].length), n: 1 };
}

const found = { contrast: [], fontsize: [], tap: [] };
for (const file of walk(SRC)) {
  const rel = path.relative(SRC, file);
  let text = fs.readFileSync(file, 'utf8');
  const original = text;

  if (on('contrast')) text = text.replace(COLOR_STYLE, (all, sp, q, hex) => {
    found.contrast.push(rel);
    return `color:${sp}${q}${COLOR_MAP[`#${hex.toUpperCase()}`]}${q}`;
  });
  if (on('contrast')) text = text.replace(COLOR_JSX, (all, brace, q, hex) => {
    found.contrast.push(rel);
    return `color=${brace}${q}${COLOR_MAP[`#${hex.toUpperCase()}`]}${q}`;
  });
  if (on('fontsize')) text = text.replace(SMALL_FONT, (all, sp) => {
    found.fontsize.push(rel);
    return `fontSize:${sp}12`;
  });
  if (on('tap')) {
    const swapped = swapTap(text, file);
    if (swapped.n) found.tap.push(rel);
    text = swapped.text;
  }

  if (apply && text !== original) fs.writeFileSync(file, text, 'utf8');
}

const summary = (list) => {
  const perFile = new Map();
  for (const f of list) perFile.set(f, (perFile.get(f) ?? 0) + 1);
  return [...perFile].map(([f, n]) => `    ${f} (${n})`).join('\n');
};
let total = 0;
for (const [rule, list] of Object.entries(found)) {
  total += list.length;
  console.log(`${rule}: ${list.length} ${apply ? 'fixed' : 'to fix'}${list.length ? `\n${summary(list)}` : ''}`);
}
process.exit(!apply && total > 0 ? 1 : 0);
