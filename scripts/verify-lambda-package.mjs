#!/usr/bin/env node
import fs from 'node:fs';
import Module, { createRequire, register } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const buildDir = process.argv[2];
if (!buildDir) {
  console.error('usage: node scripts/verify-lambda-package.mjs <staged-build-dir>');
  process.exit(2);
}

const absDir = path.resolve(buildDir);
const entries = ['index.js', 'runtime.js'].map((f) => path.join(absDir, f)).filter((p) => fs.existsSync(p));
if (!entries.length) {
  console.error(`verify-lambda-package: missing index.js or runtime.js in ${absDir}`);
  process.exit(1);
}

const pkgPath = path.join(absDir, 'package.json');
const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : {};
const isEsm = pkg.type === 'module';
const stubLinuxSharp =
  process.platform !== 'linux' &&
  fs.existsSync(path.join(absDir, 'node_modules/sharp/package.json')) &&
  fs.existsSync(path.join(absDir, 'node_modules/@img/sharp-linux-x64/package.json'));

function makeAwsProxy() {
  const fn = function Stub() { return makeAwsProxy(); };
  return new Proxy(fn, {
    get(_t, prop) {
      if (prop === '__esModule') return true;
      if (prop === 'default') return makeAwsProxy();
      if (prop === 'then') return undefined;
      return makeAwsProxy();
    },
    construct() { return makeAwsProxy(); },
    apply() { return makeAwsProxy(); },
  });
}

let hasHandler = false;
if (isEsm) {
  const hookSrc = `
    export async function resolve(specifier, context, nextResolve) {
      if (specifier === 'sharp' && ${JSON.stringify(stubLinuxSharp)}) {
        return { url: 'aws-stub:sharp', shortCircuit: true };
      }
      if (specifier.startsWith('@aws-sdk/')) {
        try { return await nextResolve(specifier, context); }
        catch { return { url: 'aws-stub:' + specifier, shortCircuit: true }; }
      }
      return nextResolve(specifier, context);
    }
    export async function load(url, context, nextLoad) {
      if (url.startsWith('aws-stub:')) {
        const exports = [
          'DynamoDBClient', 'DynamoDBDocumentClient', 'GetCommand', 'PutCommand', 'UpdateCommand', 'DeleteCommand',
          'QueryCommand', 'ScanCommand', 'BatchGetCommand', 'BatchWriteCommand',
          'S3Client', 'GetObjectCommand', 'PutObjectCommand', 'ListObjectsV2Command', 'HeadObjectCommand', 'DeleteObjectCommand',
          'SNSClient', 'PublishCommand', 'CloudWatchClient', 'PutMetricDataCommand', 'CloudWatchLogsClient', 'FilterLogEventsCommand',
          'LambdaClient', 'InvokeCommand', 'GetFunctionConfigurationCommand', 'ListFunctionsCommand',
        ];
        const body = 'class C { static from() { return new C(); } async send() { return {}; } }\\n'
          + exports.map((n) => 'export const ' + n + ' = C;').join('\\n')
          + '\\nexport default C;\\n';
        return { format: 'module', source: body, shortCircuit: true };
      }
      return nextLoad(url, context);
    }
  `;
  register(`data:text/javascript;base64,${Buffer.from(hookSrc).toString('base64')}`);
  for (const entry of entries) {
    const mod = await import(pathToFileURL(entry).href);
    if (typeof mod.handler === 'function') hasHandler = true;
  }
} else {
  const origLoad = Module._load;
  Module._load = function patchedLoad(request, parent, isMain) {
    if (stubLinuxSharp && request === 'sharp') {
      return makeAwsProxy();
    }
    if (typeof request === 'string' && request.startsWith('@aws-sdk/')) {
      try {
        return origLoad.call(this, request, parent, isMain);
      } catch (err) {
        if (err && err.code === 'MODULE_NOT_FOUND') return makeAwsProxy();
        throw err;
      }
    }
    return origLoad.call(this, request, parent, isMain);
  };
  try {
    for (const entry of entries) {
      const req = createRequire(entry);
      const mod = req(entry);
      if (typeof mod.handler === 'function') hasHandler = true;
    }
  } finally {
    Module._load = origLoad;
  }
}
if (!hasHandler) {
  console.error(`verify-lambda-package: no handler function exported in ${absDir}`);
  process.exit(1);
}
