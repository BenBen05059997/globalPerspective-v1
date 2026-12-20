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

test('verify-lambda-package stubs sharp on non-Linux when @img/sharp-linux-x64 is staged', { skip: process.platform === 'linux' }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lambda-pkg-sharp-ok-'));
  try {
    fs.writeFileSync(path.join(tmp, 'index.js'), "const sharp = require('sharp'); exports.handler = async () => sharp;\n");
    fs.mkdirSync(path.join(tmp, 'node_modules/sharp'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'node_modules/sharp/package.json'), '{"name":"sharp","main":"index.js"}\n');
    fs.writeFileSync(path.join(tmp, 'node_modules/sharp/index.js'), 'throw new Error("Could not load sharp on darwin-arm64");\n');
    fs.mkdirSync(path.join(tmp, 'node_modules/@img/sharp-linux-x64'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'node_modules/@img/sharp-linux-x64/package.json'), '{"name":"@img/sharp-linux-x64"}\n');
    execFileSync(process.execPath, [VERIFIER, tmp], { stdio: 'pipe' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('verify-lambda-package still fails when sharp or @img/sharp-linux-x64 is missing', () => {
  const tmpMissing = fs.mkdtempSync(path.join(os.tmpdir(), 'lambda-pkg-sharp-missing-'));
  const tmpNoLinuxBin = fs.mkdtempSync(path.join(os.tmpdir(), 'lambda-pkg-sharp-nobin-'));
  try {
    fs.writeFileSync(path.join(tmpMissing, 'index.js'), "const sharp = require('sharp'); exports.handler = async () => sharp;\n");
    assert.throws(
      () => execFileSync(process.execPath, [VERIFIER, tmpMissing], { stdio: 'pipe' }),
      (err) => err.status !== 0 && /Cannot find module 'sharp'/.test(String(err.stderr)),
    );

    fs.writeFileSync(path.join(tmpNoLinuxBin, 'index.js'), "const sharp = require('sharp'); exports.handler = async () => sharp;\n");
    fs.mkdirSync(path.join(tmpNoLinuxBin, 'node_modules/sharp'), { recursive: true });
    fs.writeFileSync(path.join(tmpNoLinuxBin, 'node_modules/sharp/package.json'), '{"name":"sharp","main":"index.js"}\n');
    fs.writeFileSync(path.join(tmpNoLinuxBin, 'node_modules/sharp/index.js'), 'throw new Error("Could not load sharp without linux binary");\n');
    assert.throws(
      () => execFileSync(process.execPath, [VERIFIER, tmpNoLinuxBin], { stdio: 'pipe' }),
      (err) => err.status !== 0 && /Could not load sharp without linux binary/.test(String(err.stderr)),
    );
  } finally {
    fs.rmSync(tmpMissing, { recursive: true, force: true });
    fs.rmSync(tmpNoLinuxBin, { recursive: true, force: true });
  }
});
