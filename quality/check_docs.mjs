import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run as pipelineBlocks } from '../scripts/gen-pipeline-blocks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = path.join(ROOT, 'project-docs');
const START = path.join(DOCS, 'START_HERE.md');
const FEATURES = path.join(ROOT, 'global-perspectives-starter/frontend/src/features');
const APP = path.join(FEATURES, '../app/README.md');

function checkMarkdownLinks(filePath, label, problems) {
  const targets = new Set();
  if (!fs.existsSync(filePath)) {
    problems.push(`${label} is missing`);
    return targets;
  }
  const dir = path.dirname(filePath);
  const text = fs.readFileSync(filePath, 'utf8');
  for (const [, target] of text.matchAll(/\]\(<?([^)\s>]+)>?\)/g)) {
    if (/^(https?:|mailto:|#)/.test(target)) continue;
    const rel = target.split('#')[0];
    if (!rel) continue;
    const abs = path.resolve(dir, rel);
    targets.add(abs);
    if (!fs.existsSync(abs)) problems.push(`${label} links to a missing file: ${target}`);
  }
  return targets;
}

export function checkDocs() {
  const problems = [];
  for (const file of ['README.md', 'CLAUDE.md', 'backend/README.md', '.claude/skills/deploy-frontend/SKILL.md']) {
    checkMarkdownLinks(path.join(ROOT, file), file, problems);
  }
  checkMarkdownLinks(START, 'project-docs/START_HERE.md', problems);
  const archDir = path.join(DOCS, 'architecture');
  if (fs.existsSync(archDir)) {
    for (const f of fs.readdirSync(archDir).filter((name) => name.endsWith('.md')).sort()) {
      checkMarkdownLinks(path.join(archDir, f), `architecture/${f}`, problems);
    }
  }
  const decDir = path.join(DOCS, 'decisions');
  const decReadme = path.join(decDir, 'README.md');
  const decisions = checkMarkdownLinks(decReadme, 'decisions/README.md', problems);
  if (fs.existsSync(decDir)) {
    for (const f of fs.readdirSync(decDir).filter((name) => /^\d{4}-.*\.md$/.test(name)).sort()) {
      if (!decisions.has(path.join(decDir, f))) problems.push(`decisions/README.md does not link decision file: ${f}`);
    }
  }
  const routes = checkMarkdownLinks(APP, 'app/README.md', problems);
  checkMarkdownLinks(path.join(FEATURES, '../shared/README.md'), 'shared/README.md', problems);
  for (const name of fs.readdirSync(FEATURES).filter((d) => fs.statSync(path.join(FEATURES, d)).isDirectory())) {
    const guide = `features/${name}/README.md`;
    const file = path.join(FEATURES, name, 'README.md');
    checkMarkdownLinks(file, guide, problems);
    if (!routes.has(file)) problems.push(`app/README.md does not link to ${guide}`);
  }
  const BACKEND = path.join(ROOT, 'backend');
  for (const g of fs.readdirSync(BACKEND).filter((d) => fs.statSync(path.join(BACKEND, d)).isDirectory())) {
    const readme = path.join(BACKEND, g, 'README.md');
    checkMarkdownLinks(readme, `backend/${g}/README.md`, problems);
  }
  const fnPath = path.join(ROOT, 'scripts/functions.json');
  if (fs.existsSync(fnPath)) {
    const seen = new Set();
    const funcs = JSON.parse(fs.readFileSync(fnPath, 'utf8')).functions || {};
    for (const entry of Object.values(funcs)) {
      if (!entry?.dir || seen.has(entry.dir)) continue;
      seen.add(entry.dir);
      const absDir = path.join(ROOT, entry.dir);
      if (fs.existsSync(absDir)) {
        checkMarkdownLinks(path.join(absDir, 'README.md'), `${entry.dir}/README.md`, problems);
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
