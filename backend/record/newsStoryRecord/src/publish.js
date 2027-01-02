'use strict';

const {buildViews, countDaysFor, writeGroups} = require('./views');
const {weeksBetween} = require('./readings');
const {validLocalStep} = require('./_shared/localStep');
const {addDays} = require('./_shared/world');
const {DIGESTS_KEY, md5Of, readDigests} = require('./digests');

const READ_BATCH = 10;
const NOTE_SUBTYPES = ['entry', 'story_analysis', 'story_history', 'drift', 'country', 'link', 'web', 'daily_brief', 'weekly_brief'];
const WRITE_BATCH = 16;

function makePublisher({s3json, log = console}) {
  async function readFacts(prefix, extraDays) {
    const manifest = await s3json.getJson(`${prefix}facts/manifest.json`);
    const days = [...new Set([...(manifest && Array.isArray(manifest.days) ? manifest.days : []), ...extraDays])].sort();
    const facts = [];
    for (let i = 0; i < days.length; i += READ_BATCH) {
      const parts = await Promise.all(days.slice(i, i + READ_BATCH).map((d) => s3json.getLines(`${prefix}facts/${d}.jsonl`)));
      for (const p of parts) facts.push(...p.lines);
    }
    return {facts, manifestDays: manifest && Array.isArray(manifest.days) ? manifest.days.length : 0};
  }

  async function readReadings(prefix, facts, today) {
    const days = facts.filter((f) => f.kind !== 'run').map((f) => f.date).sort();
    if (!days.length) return [];
    const weeks = weeksBetween(days[0], days[days.length - 1] > today ? days[days.length - 1] : today);
    const lines = [];
    for (let i = 0; i < weeks.length; i += READ_BATCH) {
      const parts = await Promise.all(weeks.slice(i, i + READ_BATCH).map((w) => s3json.getLines(`${prefix}readings/${w}.jsonl`)));
      for (const p of parts) lines.push(...p.lines);
    }
    return lines;
  }

  async function readNotes(prefix, subtype) {
    const manifest = await s3json.getJson(`${prefix}notes/${subtype}/manifest.json`);
    const days = manifest && Array.isArray(manifest.days) ? manifest.days : [];
    const lines = [];
    for (let i = 0; i < days.length; i += READ_BATCH) {
      const parts = await Promise.all(days.slice(i, i + READ_BATCH).map((d) => s3json.getLines(`${prefix}notes/${subtype}/${d}.jsonl`)));
      for (const p of parts) lines.push(...p.lines);
    }
    return lines;
  }

  async function readTodayInbox(prefix, today) {
    const days = [addDays(today, -1), today];
    const parts = await Promise.all(days.map((d) => s3json.getLines(`${prefix}inbox/entries/${d}.jsonl`)));
    return days.map((day, i) => ({day, lines: parts[i].lines}));
  }

  async function readLocalInbox(prefix) {
    const manifest = await s3json.getJson(`${prefix}inbox/local/manifest.json`);
    const listed = Array.isArray(manifest?.keys) ? manifest.keys : [];
    const keys = [...new Set(listed.filter((k) => typeof k === 'string' && /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.json$/.test(k)))];
    const pairs = [];
    for (let i = 0; i < keys.length; i += READ_BATCH) {
      const batch = keys.slice(i, i + READ_BATCH);
      const docs = await Promise.all(batch.map((k) => s3json.getJson(`${prefix}inbox/local/${k}`)));
      for (let j = 0; j < batch.length; j += 1) {
        if (validLocalStep(docs[j], batch[j])) pairs.push([`local/${batch[j]}`, docs[j]]);
        else log.warn?.(`[views] skipped invalid local step ${batch[j]}`);
      }
    }
    return pairs;
  }

  async function publish({prefix, today, builtAt, runId, changedDays = [], provisional = []}) {
    const {facts, manifestDays} = await readFacts(prefix, changedDays);
    const readings = await readReadings(prefix, facts, today);
    const operatorAliases = await s3json.getJson(`${prefix}operator/aliases.json`);
    const notes = (await Promise.all(NOTE_SUBTYPES.map((t) => readNotes(prefix, t)))).flat();
    const todayDays = await readTodayInbox(prefix, today);
    const localViews = await readLocalInbox(prefix);
    const views = buildViews(facts, {today, builtAt, runId, factsManifestDays: manifestDays, countDays: countDaysFor(today, changedDays), readings, operatorAliases, notes, provisional, todayDays});
    const digests = await readDigests(s3json, prefix);
    const next = {};
    let written = 0;
    let skipped = 0;
    const put = (key, obj) => s3json.putLatest(`${prefix}views/${key}`, obj);
    const groups = writeGroups(views);
    const last = groups.pop();
    if (localViews.length) groups.push(localViews);
    for (const group of groups) {
      const todo = [];
      for (const [key, obj] of group) {
        const md5 = md5Of(obj);
        next[key] = md5;
        if (digests.files[key] === md5) skipped += 1; else todo.push([key, obj]);
      }
      for (let i = 0; i < todo.length; i += WRITE_BATCH) {
        await Promise.all(todo.slice(i, i + WRITE_BATCH).map(([key, obj]) => put(key, obj)));
      }
      written += todo.length;
    }
    await put(DIGESTS_KEY, {schemaVersion: 1, builtAt, files: next});
    for (const [key, obj] of last) await put(key, obj);
    written += last.length + 1;
    log.log(`[views] wrote ${written} of ${written + skipped} files (skipped ${skipped} unchanged), digests: ${digests.state}`);
    return {written, viewsSkipped: skipped, digests: digests.state, stories: views.stories.size, active: views.active.stories.length, provisional: views.manifest.provisionalEntries || 0, provisionalForecasts: views.manifest.provisionalForecasts || 0};
  }

  return {publish, readFacts, readLocalInbox};
}

module.exports = {makePublisher};
