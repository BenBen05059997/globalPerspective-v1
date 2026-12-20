'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {fakeS3} = require('../test/fake-s3');
const {makePublisher} = require('../src/publish');

const [recordDir, liveDir, today, ...flags] = process.argv.slice(2);
const flagValue = (name) => (flags.includes(name) ? flags[flags.indexOf(name) + 1] : undefined);
const outDir = flagValue('--out');
if (!recordDir || !liveDir || !/^\d{4}-\d{2}-\d{2}$/.test(today || '') || flags.some((x, i) => x.startsWith('--') && !['--ignore', '--out'].includes(x)) || (flags.includes('--out') && !outDir)) {
  console.error('usage: node rebuild-test.js RECORD_DIR LIVE_VIEWS_DIR TODAY [--ignore field,field] [--out DIR]');
  process.exit(2);
}
const ignore = new Set(['builtAt', 'runId', ...(flagValue('--ignore') ? flagValue('--ignore').split(',') : [])]);

const files = (dir) => fs.readdirSync(dir, {recursive: true}).filter((n) => fs.statSync(path.join(dir, n)).isFile());
const strip = (v) => {
  if (Array.isArray(v)) return v.map(strip);
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.keys(v).filter((k) => !ignore.has(k)).sort().map((k) => [k, strip(v[k])]));
};

(async () => {
  const f = fakeS3();
  for (const n of files(recordDir)) f.objs.set(`record/${n}`, {body: fs.readFileSync(path.join(recordDir, n), 'utf8'), etag: '"copy"'});
  const builtAt = `${today}T23:59:00.000Z`;
  const out = await makePublisher({s3json: f.s3json}).publish({prefix: 'record/', today, builtAt, runId: 'rebuild-test'});

  const rebuilt = new Map([...f.objs].filter(([k]) => k.startsWith('record/views/')).map(([k, o]) => [k.slice('record/views/'.length), o.body]));
  if (outDir) {
    for (const [k, body] of rebuilt) {
      fs.mkdirSync(path.dirname(path.join(outDir, k)), {recursive: true});
      fs.writeFileSync(path.join(outDir, k), body);
    }
  }
  const live = new Map(files(liveDir).map((n) => [n, fs.readFileSync(path.join(liveDir, n), 'utf8')]));
  const counts = (k) => k.startsWith('counts/');
  const missing = [...live.keys()].filter((k) => !rebuilt.has(k) && !counts(k));
  const extra = [...rebuilt.keys()].filter((k) => !live.has(k));
  const differ = [];
  for (const [k, body] of rebuilt) {
    if (!live.has(k)) continue;
    if (JSON.stringify(strip(JSON.parse(body))) !== JSON.stringify(strip(JSON.parse(live.get(k))))) differ.push(k);
  }
  console.log(JSON.stringify({today, rebuilt: rebuilt.size, live: live.size, compared: rebuilt.size - extra.length, stories: out.stories, active: out.active,
    same: rebuilt.size - extra.length - differ.length, differ: differ.length, missing: missing.length, extra: extra.length, ignored: [...ignore]}));
  for (const [label, keys] of [['differ', differ], ['missing', missing], ['extra', extra]]) if (keys.length) console.log(label, keys.slice(0, 10).join(' '));
  process.exit(differ.length || missing.length || extra.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
