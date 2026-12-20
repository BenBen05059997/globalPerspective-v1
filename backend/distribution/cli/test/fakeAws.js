#!/usr/bin/env node
'use strict';
const fs = require('node:fs');

const argv = process.argv.slice(2);
const [service, op] = argv;
const flags = {};
for (let i = 2; i < argv.length; i += 1) {
  if (argv[i].startsWith('--')) { flags[argv[i].slice(2)] = argv[i + 1]; i += 1; }
}
const state = JSON.parse(fs.readFileSync(process.env.FAKE_AWS_STATE, 'utf8'));
const log = (entry) => fs.appendFileSync(process.env.FAKE_AWS_LOG, `${JSON.stringify({ service, op, argv, ...entry })}\n`);

if (process.env.FAKE_AWS_FAIL === op) {
  log({ failed: true });
  console.error(`An error occurred (AccessDeniedException) when calling the ${op} operation`);
  process.exit(1);
}

if (service !== 'dynamodb') { log({ unexpected: true }); console.error(`fake aws: unexpected service ${service}`); process.exit(2); }

if (op === 'scan') {
  const wanted = Object.values(JSON.parse(flags['expression-attribute-values'] || '{}')).map((v) => v.S);
  const all = state.items.filter((it) => wanted.includes(it.status && it.status.S));
  const pageSize = state.pageSize || all.length || 1;
  const offset = Number(flags['starting-token'] || 0);
  const page = all.slice(offset, offset + pageSize);
  const out = { Items: page, Count: page.length };
  if (offset + pageSize < all.length) out.NextToken = String(offset + pageSize);
  log({ flags });
  process.stdout.write(JSON.stringify(out));
} else if (op === 'put-item') {
  const file = String(flags.item || '').replace(/^file:\/\//, '');
  const item = JSON.parse(fs.readFileSync(file, 'utf8'));
  log({ flags, itemFile: file, item });
  state.items = state.items.filter((it) => it.alertKey.S !== item.alertKey.S).concat([item]);
  fs.writeFileSync(process.env.FAKE_AWS_STATE, JSON.stringify(state));
  process.stdout.write('');
} else if (op === 'get-item') {
  const key = JSON.parse(flags.key).alertKey.S;
  const item = state.items.find((it) => it.alertKey.S === key);
  log({ flags });
  process.stdout.write(JSON.stringify(item ? { Item: item } : {}));
} else if (op === 'update-item') {
  const key = JSON.parse(flags.key).alertKey.S;
  const names = JSON.parse(flags['expression-attribute-names'] || '{}');
  const values = JSON.parse(flags['expression-attribute-values'] || '{}');
  log({ flags, key, names, values });
  process.stdout.write('');
} else {
  log({ unexpected: true });
  console.error(`fake aws: unexpected operation ${op}`);
  process.exit(2);
}
