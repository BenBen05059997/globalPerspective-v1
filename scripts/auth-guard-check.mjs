#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(__dir, '../global-perspectives-starter/frontend/src');

function findByBasename(dir, basename) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findByBasename(full, basename);
      if (found) return found;
    } else if (entry.name === basename) {
      return full;
    }
  }
  return null;
}

const PUBLIC_HOOKS = [
  'useWeeklyArchive.js',
  'useThreadAnalyses.js',
  'useCountryIntelligence.js',
  'useDailyBrief.js',
  'useGeminiTopics.js',
];

const GUARD = /if\s*\(\s*!\s*(user|currentUser|authUser)\b[^)]*\)\s*(=>|\{|return\b)/;

let failed = 0;
console.log('\nAuth-guard regression check (class 2)');
console.log('='.repeat(72));

for (const file of PUBLIC_HOOKS) {
  const full = findByBasename(SRC, file);
  if (!full) {
    console.log(`  ?  ${file} — MISSING (hook renamed/removed? update the allowlist)`);
    failed++;
    continue;
  }
  const lines = fs.readFileSync(full, 'utf8').split('\n');
  const hits = [];
  lines.forEach((line, i) => {
    if (GUARD.test(line)) hits.push({ n: i + 1, text: line.trim() });
  });
  if (hits.length) {
    failed++;
    console.log(`  X  ${file} — ${hits.length} !user guard(s) on PUBLIC content:`);
    for (const h of hits) console.log(`        L${h.n}: ${h.text}`);
  } else {
    console.log(`  ok ${file}`);
  }
}

console.log('='.repeat(72));
if (failed) {
  console.log(`\nFAIL: ${failed} public hook(s) gate on !user. Delete the guard — the`);
  console.log(`backend is public; this blocks anonymous + incognito visitors.\n`);
  process.exit(1);
}
console.log('\nPASS: no public-content hook gates on !user.\n');
process.exit(0);
