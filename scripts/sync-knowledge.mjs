#!/usr/bin/env node
// Syncs the canonical knowledge/runtime/ YAML files into src/intelligence/knowledge/
// so the extension bundle (via ?raw imports in knowledgeBundle.ts) and tests stay in sync.
import { cpSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'knowledge', 'runtime');
const target = join(root, 'src', 'intelligence', 'knowledge');

if (!existsSync(source)) {
  console.error(`[sync-knowledge] Source directory not found: ${source}`);
  process.exit(1);
}

// Remove the previous synced copy, then copy fresh so removed files don't linger.
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(source, target, { recursive: true });

const files = walk(target);
console.log(`[sync-knowledge] Synced ${files.length} file(s) from knowledge/runtime -> src/intelligence/knowledge`);
for (const f of files) {
  console.log(`  - ${relative(root, f).split(sep).join('/')}`);
}

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}
