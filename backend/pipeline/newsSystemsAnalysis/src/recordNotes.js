'use strict';

const notes = require('./_shared/notes');
const { s3NoteWriter } = require('./_shared/s3NoteWriter');
const { resolveIso3 } = require('./_shared/resolveIso3');

const NOTES_PREFIX = process.env.NOTES_PREFIX || 'record/shadow/';
const LAMBDA = 'newsSystemsAnalysis';

const CONF_RANK = { strong: 3, medium: 2, weak: 1 };

function oneEdgePerPair(edges, dropped = []) {
  const best = new Map();
  const bad = [];
  const pair = (win, lose) => {
    if (lose.from === win.to && lose.to === win.from && !win.reverse) return { ...win, reverse: lose };
    dropped.push(lose);
    return win;
  };
  for (const e of edges || []) {
    if (!e || !e.from || !e.to || e.from === e.to) { bad.push(e); continue; }
    const k = [e.from, e.to].sort().join('__');
    const prev = best.get(k);
    if (!prev) best.set(k, e);
    else best.set(k, (CONF_RANK[e.confidence] || 0) > (CONF_RANK[prev.confidence] || 0) ? pair(e, prev) : pair(prev, e));
  }
  return [...best.values(), ...bad];
}

function planLinkNotes({ rows, entries, model, runId, lambda = LAMBDA }) {
  const eventIds = notes.entryEventIdIndex(entries);
  const out = [];
  const skipped = [];
  for (const row of rows || []) {
    const resolved = resolveIso3(row.countryName);
    if (!resolved) { skipped.push({ country: row.countryName, reason: 'no_iso3' }); continue; }
    const dropped = [];
    const edges = oneEdgePerPair(row.edges, dropped);
    for (const e of dropped) skipped.push({ country: row.countryName, from: e.from, to: e.to, reason: 'pair_same_way' });
    for (const edge of edges) {
      try {
        const note = notes.linkNote({ edge, countryName: row.countryName, iso3: resolved.iso3, at: row.generatedAt, model: row.model === undefined ? model : row.model, eventIds, producer: { lambda, runId } });
        if (note) out.push(note); else skipped.push({ country: row.countryName, from: edge && edge.from, to: edge && edge.to, reason: 'no_pair' });
      } catch (e) {
        skipped.push({ country: row.countryName, from: edge && edge.from, to: edge && edge.to, reason: e.message });
      }
    }
  }
  return { notes: out, skipped };
}

function planWebNotes({ rows, model, runId, lambda = LAMBDA }) {
  const out = [];
  const skipped = [];
  for (const row of rows || []) {
    const resolved = resolveIso3(row.countryName);
    if (!resolved) { skipped.push({ country: row.countryName, reason: 'no_iso3' }); continue; }
    try {
      const note = notes.webNote({ row, iso3: resolved.iso3, at: row.generatedAt, model: row.model === undefined ? model : row.model, producer: { lambda, runId } });
      if (note) out.push(note); else skipped.push({ country: row.countryName, reason: 'no_web' });
    } catch (e) {
      skipped.push({ country: row.countryName, reason: e.message });
    }
  }
  return { notes: out, skipped };
}

async function writeLinkNotes({ rows, entries, model, runId, writer }) {
  try {
    const plan = planLinkNotes({ rows, entries, model, runId });
    for (const s of plan.skipped) console.warn(`[notes] link skipped: ${JSON.stringify(s)}`);
    const webs = planWebNotes({ rows, model, runId });
    for (const s of webs.skipped) console.warn(`[notes] web skipped: ${JSON.stringify(s)}`);
    const w = writer || s3NoteWriter(NOTES_PREFIX);
    if (webs.notes.length) {
      const r = await w.write('web', webs.notes);
      console.log(`[notes] web: ${webs.notes.length} webs, ${r.appended} appended, ${r.skipped} already stored (${NOTES_PREFIX})`);
    }
    if (!plan.notes.length) return plan.notes;
    const r = await w.write('link', plan.notes);
    console.log(`[notes] link: ${plan.notes.length} links, ${r.appended} appended, ${r.skipped} already stored (${NOTES_PREFIX})`);
    return plan.notes;
  } catch (e) {
    console.error(`[notes] link notes not written: ${e.message}`);
    return [];
  }
}

module.exports = { writeLinkNotes, planLinkNotes, planWebNotes, NOTES_PREFIX };
