#!/usr/bin/env node
// Compiles publishers/*.json and traps/*.json into celo-build's publishers.json and lifecycle.json pack files.
// Usage: node scripts/export-pack.mjs --out-dir ./dist
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outIdx = process.argv.indexOf('--out-dir');
const outDir = resolve(outIdx >= 0 && process.argv[outIdx + 1] ? process.argv[outIdx + 1] : join(ROOT, 'dist'));

const pubFiles = readdirSync(join(ROOT, 'publishers')).filter(f => f.endsWith('.json')).sort();
const publishers = pubFiles.map(f => JSON.parse(readFileSync(join(ROOT, 'publishers', f), 'utf8')));

const trapFiles = readdirSync(join(ROOT, 'traps')).filter(f => f.endsWith('.json')).sort();
const lifecycle = trapFiles.flatMap(f => JSON.parse(readFileSync(join(ROOT, 'traps', f), 'utf8')));

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'publishers.json'), JSON.stringify(publishers, null, 2) + '\n');
writeFileSync(join(outDir, 'lifecycle.json'), JSON.stringify(lifecycle, null, 2) + '\n');
console.log(`Exported ${publishers.length} publishers and ${lifecycle.length} lifecycle rules to ${outDir}`);
