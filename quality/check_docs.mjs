// check_docs: doc layout guard (project-docs/decisions/0041-docs-slimmed-to-architecture-decisions-readmes.md).
// Fails (exit 1) when: project-docs/START_HERE.md is missing, over 80 lines or links to a file that does not exist;
// CLAUDE.md is over 80 lines; any project-docs/architecture/*.md or decisions/README.md has a broken relative link;
// any decision file (0*.md) is unlisted in decisions/README.md; a frontend feature folder has no README.md front door
// (over 80 lines or missing one of README_SECTIONS); a backend group or active Lambda dir in scripts/functions.json
// has no README.md; a folder is missing from architecture/pipeline.json or its generated pipeline block is stale.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as pipelineBlocks } from '../scripts/gen-pipeline-blocks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'project-docs');
const START = path.join(DOCS, 'START_HERE.md');
const FEATURES = path.join(ROOT, 'global-perspectives-starter/frontend/src/features');
export const README_SECTIONS = ['Status', 'Routes', 'Frontend', 'Backend', 'Data', 'Pipeline', 'Docs', 'How to check it'];
const lineCount = (file) => fs.readFileSync(file, 'utf8').replace(/<!-- pipeline:begin[^>]*-->[\s\S]*?<!-- pipeline:end -->\n?/, '').replace(/\n$/, '').split('\n').length;

function checkMarkdownLinks(filePath, label, problems) {
  const dir = path.dirname(filePath);
  const text = fs.readFileSync(filePath, 'utf8');
  for (const [, target] of text.matchAll(/\]\(<?([^)\s>]+)>?\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const rel = target.split('#')[0];
    if (!rel) continue;
    const abs = path.resolve(dir, rel);
    if (!fs.existsSync(abs)) problems.push(`${label} links to a missing file: ${target}`);
  }
}

export function checkDocs() {
  const problems = [];
  if (!fs.existsSync(START)) problems.push('project-docs/START_HERE.md is missing');
  else {
    const n = lineCount(START);
    if (n > 80) problems.push(`START_HERE.md has ${n} lines (max 80)`);
    checkMarkdownLinks(START, 'START_HERE.md', problems);
  }
  const archDir = path.join(DOCS, 'architecture');
  if (fs.existsSync(archDir)) {
    for (const f of fs.readdirSync(archDir).filter((name) => name.endsWith('.md')).sort()) {
      checkMarkdownLinks(path.join(archDir, f), `architecture/${f}`, problems);
    }
  }
  const decDir = path.join(DOCS, 'decisions');
  const decReadme = path.join(decDir, 'README.md');
  if (fs.existsSync(decReadme)) {
    checkMarkdownLinks(decReadme, 'decisions/README.md', problems);
    const indexText = fs.readFileSync(decReadme, 'utf8');
    for (const f of fs.readdirSync(decDir).filter((name) => /^\d{4}-.*\.md$/.test(name)).sort()) {
      if (!indexText.includes(`(${f})`)) problems.push(`decisions/README.md does not link decision file: ${f}`);
    }
  }
  const claude = lineCount(path.join(ROOT, 'CLAUDE.md'));
  if (claude > 80) problems.push(`CLAUDE.md has ${claude} lines (max 80)`);
  for (const name of fs.readdirSync(FEATURES).filter((d) => fs.statSync(path.join(FEATURES, d)).isDirectory())) {
    const readme = path.join(FEATURES, name, 'README.md');
    if (!fs.existsSync(readme)) { problems.push(`features/${name} has no README.md`); continue; }
    const text = fs.readFileSync(readme, 'utf8');
    const lines = lineCount(readme);
    if (lines > 80) problems.push(`features/${name}/README.md has ${lines} lines (max 80)`);
    const missing = README_SECTIONS.filter((h) => !text.includes(`\n## ${h}\n`));
    if (missing.length) problems.push(`features/${name}/README.md lacks section(s): ${missing.join(', ')}`);
  }
  const BACKEND = path.join(ROOT, 'backend');
  for (const g of fs.readdirSync(BACKEND).filter((d) => fs.statSync(path.join(BACKEND, d)).isDirectory())) {
    const readme = path.join(BACKEND, g, 'README.md');
    if (!fs.existsSync(readme)) { problems.push(`backend/${g} has no README.md`); continue; }
  }
  const fnPath = path.join(ROOT, 'scripts/functions.json');
  if (fs.existsSync(fnPath)) {
    const seen = new Set();
    const funcs = JSON.parse(fs.readFileSync(fnPath, 'utf8')).functions || {};
    for (const entry of Object.values(funcs)) {
      if (!entry?.dir || seen.has(entry.dir)) continue;
      seen.add(entry.dir);
      const absDir = path.join(ROOT, entry.dir);
      if (fs.existsSync(absDir) && !fs.existsSync(path.join(absDir, 'README.md'))) {
        problems.push(`${entry.dir} has no README.md`);
      }
    }
  }
  const pipeline = JSON.parse(fs.readFileSync(path.join(DOCS, 'architecture/pipeline.json'), 'utf8')).folders;
  const folders = [
    ...fs.readdirSync(BACKEND).filter((d) => fs.statSync(path.join(BACKEND, d)).isDirectory()).map((d) => `backend/${d}`),
    ...fs.readdirSync(FEATURES).filter((d) => fs.statSync(path.join(FEATURES, d)).isDirectory()).map((d) => `features/${d}`),
  ];
  for (const f of folders) if (!pipeline[f]) problems.push(`${f} is not in project-docs/architecture/pipeline.json (add its stage and part)`);
  problems.push(...pipelineBlocks({ check: true }));
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkDocs();
  if (problems.length) {
    console.log(`check_docs: ${problems.length} problem(s)`);
    for (const p of problems) console.log(`  - ${p}`);
    process.exit(1);
  }
  console.log('check_docs: OK');
}
