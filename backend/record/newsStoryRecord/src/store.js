'use strict';

const world = require('./_shared/world');
const {readInboxDays, dayOfLines, rangeOfDays, compareEntries} = require('./inboxEntries');
const {readForecastDays, snapshotsOfDays, compareSnapshots} = require('./inboxForecasts');

const WINDOW_DAYS = 30;
const ENTRY_SOURCES = ['archive', 'inbox', 'compare'];
const FORECAST_SOURCES = ['log', 'inbox', 'compare'];

function makeStore(client, {env = {}, tables, s3json = null, log = console} = {}) {
  const opts = {env, tables};
  const source = env.ENTRIES_SOURCE || 'archive';
  if (!ENTRY_SOURCES.includes(source)) throw new Error(`newsStoryRecord: ENTRIES_SOURCE must be one of ${ENTRY_SOURCES.join(', ')}, got ${source}`);
  const needsInbox = source !== 'archive';
  const forecastSource = env.FORECASTS_SOURCE || 'log';
  if (!FORECAST_SOURCES.includes(forecastSource)) throw new Error(`newsStoryRecord: FORECASTS_SOURCE must be one of ${FORECAST_SOURCES.join(', ')}, got ${forecastSource}`);
  if (forecastSource !== 'log' && !s3json) throw new Error(`newsStoryRecord: FORECASTS_SOURCE=${forecastSource} needs the record bucket`);
  const inboxPrefix = (prefix) => {
    if (!s3json) throw new Error('newsStoryRecord: reading an inbox needs the record bucket');
    return prefix || 'record/';
  };
  const report = (what, diff, skipDays) => {
    const line = JSON.stringify({what, days: diff.days, entries: diff.entries, differing: diff.differing, skippedDays: skipDays.length, differences: diff.differences.slice(0, 20)});
    if (diff.differing) log.warn(`[entries-compare] ${line}`); else log.log(`[entries-compare] ${line}`);
  };

  async function inboxSnapshots(from, to, prefix) {
    return snapshotsOfDays(await readForecastDays(s3json, inboxPrefix(prefix), from, to), {from, to});
  }
  const warnOrphans = (fromInbox) => { if (fromInbox.orphans) log.warn(`[forecasts-inbox] ${fromInbox.orphans} thread line(s) without their forecast line`); };
  async function loadSnapshots(from, to, prefix) {
    if (forecastSource === 'log') return world.scenarios(client, {from, to}, opts);
    const fromInbox = await inboxSnapshots(from, to, prefix);
    if (forecastSource === 'inbox') {
      warnOrphans(fromInbox);
      return fromInbox.snapshots;
    }
    const fromLog = await world.scenarios(client, {from, to}, opts);
    const first = fromInbox.days[0] || null;
    const skipDays = world.eachDay(from, to).filter((d) => !first || d < first);
    const diff = compareSnapshots(fromLog, fromInbox.snapshots, {skipDays});
    const line = JSON.stringify({what: 'forecasts', snapshots: diff.snapshots, differing: diff.differing, orphans: fromInbox.orphans, skippedDays: skipDays.length, differences: diff.differences.slice(0, 20)});
    if (diff.differing || fromInbox.orphans) log.warn(`[forecasts-compare] ${line}`); else log.log(`[forecasts-compare] ${line}`);
    return fromLog;
  }

  return {
    source,
    forecastSource,
    async loadDay(date, {prefix} = {}) {
      const nowMs = Date.parse(`${date}T12:00:00Z`);
      const fromArchive = source === 'inbox' ? null : await world.archiveDay(client, date, {...opts, nowMs});
      if (!needsInbox) return fromArchive ? fromArchive.entries : [];
      const days = await readInboxDays(s3json, inboxPrefix(prefix), date, date);
      const fromInbox = dayOfLines(date, days.get(date));
      if (source === 'inbox') return fromInbox ? fromInbox.entries : [];
      report('refresh', compareEntries({days: fromArchive ? [fromArchive] : []}, {days: fromInbox ? [fromInbox] : []}), []);
      return fromArchive ? fromArchive.entries : [];
    },
    async loadDayForecasts(date, {prefix} = {}) {
      const fromInbox = await inboxSnapshots(date, date, prefix);
      warnOrphans(fromInbox);
      return fromInbox.snapshots;
    },
    async load(date, {prefix} = {}) {
      const from = world.addDays(date, 1 - WINDOW_DAYS);
      const nowMs = Date.parse(`${date}T12:00:00Z`);
      const archived = source === 'inbox' ? null : await world.archiveRange(client, from, date, {...opts, nowMs});
      let range = archived;
      if (needsInbox) {
        const fromInbox = rangeOfDays(await readInboxDays(s3json, inboxPrefix(prefix), from, date), from, date);
        if (source === 'compare') {
          const first = fromInbox.days.length ? fromInbox.days[0].date : null;
          const skipDays = world.eachDay(from, date).filter((d) => !first || d < first);
          report('nightly', compareEntries(archived, fromInbox, {skipDays}), skipDays);
        } else {
          range = fromInbox;
        }
      }
      const dayRow = range.days.find((d) => d.date === date) || null;
      const entries = dayRow ? dayRow.entries : [];
      const snapshots = await loadSnapshots(from, date, prefix);
      const threadOfTopic = new Map();
      for (const d of range.days) for (const e of d.entries) if (e.topicId && e.threadId) threadOfTopic.set(e.topicId, e.threadId);
      return {date, from, range, dayRow, entries, births: world.birthByThread(range), snapshots, threadOfTopic};
    },
  };
}

module.exports = {makeStore};
