#!/usr/bin/env node
// Compiles publishers/*.json and traps/*.json into celo-build's publishers.json and lifecycle.json pack files.
// Usage: node scripts/export-pack.mjs --out-dir ./dist
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateRoot } from './validate.mjs';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outIdx = process.argv.indexOf('--out-dir');
const outDir = resolve(outIdx >= 0 && process.argv[outIdx + 1] ? process.argv[outIdx + 1] : join(ROOT, 'dist'));

const { errors, publishers: entries, rules } = validateRoot(ROOT);
if (errors.length) {
  console.error(`Export refused: registry validation failed (${errors.length} error(s)):`);
  for (const e of errors) console.error(' -', e);
  process.exit(1);
}

// Export exactly what was validated; no second read.
const publishers = entries.map(({ data }) => data);
const lifecycle = rules;

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'publishers.json'), JSON.stringify(publishers, null, 2) + '\n');
writeFileSync(join(outDir, 'lifecycle.json'), JSON.stringify(lifecycle, null, 2) + '\n');
console.log(`Exported ${publishers.length} publishers and ${lifecycle.length} lifecycle rules to ${outDir}`);
