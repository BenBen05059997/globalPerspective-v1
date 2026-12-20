'use strict';

const { replayDay, replayToday } = require('./entriesInbox');
const { keepDayZero } = require('./dayZero');

const DEFAULT_WORLD_BUCKET = 'globalperspective-world-280362093938';
const MODES = ['ddb', 'inbox', 'compare'];
const TODAY_SOURCES = 3;

function readMode(name, value, prefix, log = console) {
  const v = String(value || 'ddb').trim().toLowerCase();
  if (!MODES.includes(v)) { log.warn(`${name}=${value} is not ddb|inbox|compare: reading DynamoDB`); return 'ddb'; }
  if (v !== 'ddb' && !prefix) { log.warn(`${name}=${v} needs the inbox prefix the agent writes to: reading DynamoDB`); return 'ddb'; }
  return v;
}

async function readBy({ mode, tag, label, ddb, inbox, diff, log = console }) {
  if (mode === 'inbox') return inbox();
  const fromDdb = await ddb();
  if (mode !== 'compare') return fromDdb;
  try {
    const d = diff(fromDdb, await inbox());
    if (d.length) log.warn(`[${tag}] ${label}: DIFFER ${d.length} ${JSON.stringify(d.slice(0, 10))}`);
    else log.log(`[${tag}] ${label}: equal`);
  } catch (e) {
    log.warn(`[${tag}] ${label}: inbox read failed (${e.message})`);
  }
  return fromDdb;
}

function archiveOfLines(lines) {
  if (!Array.isArray(lines) || !lines.length) return null;
  const { entries, updatedAt } = replayDay(lines);
  return { updatedAt, entries };
}

const canon = (x) => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon(x[k])])) : x);
const sameJson = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

async function inboxDayLines(s3json, prefix, kind, day) {
  return (await s3json.getLines(`${prefix}inbox/${kind}/${day}.jsonl`)).lines;
}

function s3EntriesDay(prefix) {
  let json;
  return (day) => {
    if (!json) {
      const { S3Client, GetObjectCommand, PutObjectCommand } = require('@aws-sdk/client-s3');
      const { makeS3Json } = require('./s3json');
      json = makeS3Json({ client: new S3Client({ region: process.env.AWS_REGION || 'ap-northeast-1' }), GetObjectCommand, PutObjectCommand, bucket: process.env.WORLD_BUCKET || DEFAULT_WORLD_BUCKET });
    }
    return inboxDayLines(json, prefix, 'entries', day);
  };
}

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

function diffRows(a, b) {
  const ea = a && Array.isArray(a.entries) ? a.entries : [];
  const eb = b && Array.isArray(b.entries) ? b.entries : [];
  const ma = new Map(ea.map((e) => [e.topicId, e]));
  const mb = new Map(eb.map((e) => [e.topicId, e]));
  const out = [];
  for (const [id, e] of ma) {
    if (!mb.has(id)) out.push({ topicId: id, only: 'ddb' });
    else if (!sameJson(e, mb.get(id))) out.push({ topicId: id, fields: Object.keys({ ...e, ...mb.get(id) }).filter((k) => !sameJson(e[k], mb.get(id)[k])) });
  }
  for (const id of mb.keys()) if (!ma.has(id)) out.push({ topicId: id, only: 'inbox' });
  if (!out.length && ea.some((e, i) => e.topicId !== eb[i].topicId)) out.push({ order: 'differs' });
  return out;
}

function archiveRowReader({ mode, prefix, ddbGetRow, readDay, log = console, now = () => Date.now() }) {
  const m = readMode('ARCHIVE_READS', mode, prefix, log);
  if (m === 'ddb') return ddbGetRow;
  const days = new Map();
  const lines = (day) => days.get(day) || days.set(day, Promise.resolve(readDay(day))).get(day);
  const isToday = (key) => key === 'today-archive';
  const inboxItem = async (key) => {
    if (isToday(key)) {
      const l = await lines(isoDay(now()));
      return Array.isArray(l) && l.length ? replayToday(l) : null;
    }
    return archiveOfLines(await lines(key.slice('archive#'.length)));
  };
  return async (key) => {
    if (!isToday(key) && !String(key).startsWith('archive#')) return ddbGetRow(key);
    return readBy({
      mode: m, log, tag: 'archive-compare', label: key,
      ddb: () => ddbGetRow(key),
      inbox: async () => ({ Item: await inboxItem(key) }),
      diff: (fromDdb, fromInbox) => {
        let a = fromDdb && fromDdb.Item;
        let b = fromInbox && fromInbox.Item;
        if (isToday(key)) {
          const cut = (item, f) => (item && Array.isArray(item.entries) ? { entries: keepDayZero(item.entries, now()).map(f) } : null);
          a = cut(a, (e) => e);
          b = cut(b, (e) => (Array.isArray(e.sources) ? { ...e, sources: e.sources.slice(0, TODAY_SOURCES) } : e));
        }
        return diffRows(a, b);
      },
    });
  };
}

module.exports = { MODES, readMode, readBy, sameJson, archiveOfLines, inboxDayLines, s3EntriesDay, archiveRowReader };
