'use strict';
const Module = require('node:module');

function stubAws({ ddb = () => { throw new Error('unexpected DynamoDB read'); }, files = {}, modules = {} } = {}) {
  const reads = [];
  const original = Module._load;
  const describe = (input) => (input.Key ? JSON.stringify(input.Key) : input.TableName || '');
  Module._load = function load(name, ...args) {
    if (Object.prototype.hasOwnProperty.call(modules, name)) return modules[name];
    if (name === '@aws-sdk/client-s3') {
      class GetObjectCommand { constructor(input) { this.input = input; } }
      class S3Client {
        async send(cmd) {
          reads.push(`s3:${cmd.input.Key}`);
          const v = files[cmd.input.Key];
          if (v === undefined) { const e = new Error('NoSuchKey'); e.name = 'NoSuchKey'; throw e; }
          return { Body: { transformToString: async () => JSON.stringify(v) } };
        }
      }
      return { S3Client, GetObjectCommand, PutObjectCommand: class {} };
    }
    if (name.startsWith('@aws-sdk/')) {
      return new Proxy({}, {
        get: (_, key) => {
          if (key === 'DynamoDBDocumentClient') return { from: () => ({ send: async (cmd) => { reads.push(`ddb:${describe(cmd.input)}`); return ddb(cmd.input, cmd.constructor.name); } }) };
          return { [key]: class { constructor(input) { this.input = input; } } }[key];
        },
      });
    }
    return original.call(this, name, ...args);
  };
  return {
    reads, files,
    load(file, env = {}) {
      for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
      delete require.cache[require.resolve(file)];
      return require(file);
    },
    restore() { Module._load = original; },
  };
}

const hoursAgo = (h, now = Date.now()) => new Date(now - h * 3600000).toISOString();
const freshManifest = (h = 1) => ({ 'record/views/manifest.json': { builtAt: hoursAgo(h) } });

module.exports = { stubAws, hoursAgo, freshManifest };
