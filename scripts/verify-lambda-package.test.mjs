import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VERIFIER = path.join(ROOT, 'scripts/verify-lambda-package.mjs');

function stageCopy(srcDir) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lambda-pkg-check-'));
  execFileSync('rsync', ['-aL', '--exclude', 'node_modules', '--exclude', '*.test.js', '--exclude', '*.test.mjs', '--exclude', 'test-*', '--exclude', 'test_*', '--exclude', '.gitignore', `${srcDir}/`, `${tmp}/`]);
  return tmp;
}

test('verify-lambda-package passes on staged CJS and ESM nodeModules:false Lambdas', () => {
  for (const rel of ['backend/monitoring/newsHealth/src', 'backend/read-api/newsSharedAnalysis/src', 'backend/record/newsStoryRecord/src']) {
    const tmp = stageCopy(path.join(ROOT, rel));
    try {
      execFileSync(process.execPath, [VERIFIER, tmp], { stdio: 'pipe' });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

test('verify-lambda-package catches a missing local module or JSON file (e.g. newsSelectionShadow #693)', () => {
  const tmp = stageCopy(path.join(ROOT, 'backend/pipeline/newsSelectionShadow/src'));
  try {
    assert.throws(
      () => execFileSync(process.execPath, [VERIFIER, tmp], { stdio: 'pipe' }),
      (err) => err.status !== 0 && /Cannot find module.*countryBoxes\.json/.test(String(err.stderr)),
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
