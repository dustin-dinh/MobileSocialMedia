// One-off codemod (dark mode, DEC in docs/decisions.md): wraps every module-level
// `StyleSheet.create({...})` whose body reads theme colours in `themed(() => ...)` so the sheet is
// rebuilt per theme. Safe to re-run: wrapped sheets are skipped. Usage: node scripts/codemod-themed-styles.mjs
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.resolve('src');
const NEEDLE = 'StyleSheet.create(';
// Anything that carries a colour: the palette, the shared styles and shadows, a feature's colour map.
const DEPENDS = /clayColors|clayStyles|clayTypography|getClayBoxShadow|\b[a-z]+(Colors|Theme|Tones?)\b/;

/** Index just past the `)` matching the `(` at `open`, skipping strings, templates and comments. */
function matchParen(text, open) {
  let depth = 0;

  for (let i = open; i < text.length; i += 1) {
    const ch = text[i];

    if (ch === "'" || ch === '"' || ch === '`') {
      for (i += 1; text[i] !== ch; i += 1) {
        if (text[i] === '\\') i += 1;
      }
    } else if (ch === '/' && text[i + 1] === '/') {
      i = text.indexOf('\n', i);
    } else if (ch === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i) + 1;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }

  throw new Error('unbalanced');
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);

    return entry.isDirectory() ? walk(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

let changed = 0;

for (const file of walk(SRC)) {
  let text = fs.readFileSync(file, 'utf8');
  let from = 0;
  let wrapped = 0;

  for (;;) {
    const at = text.indexOf(NEEDLE, from);

    if (at < 0) break;

    const end = matchParen(text, at + NEEDLE.length - 1);
    const already = text.slice(0, at).endsWith('themed(() => ');

    if (!already && DEPENDS.test(text.slice(at, end))) {
      text = `${text.slice(0, at)}themed(() => ${text.slice(at, end)})${text.slice(end)}`;
      wrapped += 1;
      from = end + 'themed(() => )'.length;
    } else {
      from = end;
    }
  }

  if (wrapped === 0) continue;

  if (!/import \{[^}]*\bthemed\b[^}]*\} from/.test(text)) {
    const rel = path.relative(path.dirname(file), path.join(SRC, 'theme', 'themed')).replace(/\\/g, '/');
    const line = `import { themed } from '${rel.startsWith('.') ? rel : `./${rel}`}';`;
    const quote = /from "/.test(text) && !/from '/.test(text) ? line.replace(/'/g, '"') : line;
    // After the last import statement (single or multi-line).
    const imports = [...text.matchAll(/^import [\s\S]*?from ['"][^'"]+['"];?[ \t]*$/gm)];
    const last = imports[imports.length - 1];
    const pos = last.index + last[0].length;

    text = `${text.slice(0, pos)}\n${quote}${text.slice(pos)}`;
  }

  fs.writeFileSync(file, text);
  changed += 1;
  console.log(`${path.relative(SRC, file)}: ${wrapped}`);
}

console.log(`${changed} files changed`);
