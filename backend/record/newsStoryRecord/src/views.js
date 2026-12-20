'use strict';

const {addDays} = require('./_shared/world');
const {isResolvable: resolvable} = require('./facts');
const Rd = require('./readings');
const Q = require('./_shared/questionState');
const {buildTrackRecord} = require('./trackRecord');
const {byKey, ordered, resolveAliases, placeEntries} = require('./_shared/placement');
const {getOutletMeta, registrableDomain} = require('./_shared/outlets');
const {COUNTRIES} = require('./_shared/countries');
const {iso3List} = require('./_shared/resolveIso3');
const {buildIndexViews, webLinks, archiveRefOf, entryOrder, recordOrder, WEB_MAX_AGE_DAYS, bytesOf, maxOf} = require('./indexViews');
const {groupThemes} = require('./themes');
const {buildBriefViews} = require('./briefViews');
const {todayIndex, withStories, primaryCountryBy} = require('./todayView');
const {storyStamp, NO_READING} = require('./storyStamp');
const {readHistoryBy, changeNotesBy, withFirstScreen} = require('./firstScreen');
const {dropRedatedRepeats} = require('./_shared/dropRedatedRepeats');

const SCHEMA_VERSION = 1;
const ACTIVE_DAYS = 60;
const ENTRY_CAP = 400;
const LINKS_MAX = 50;
const SPECIFIC_SHARE = 0.05;
const LINK_WINDOW_DAYS = 14;
const ALL_INDEX_MAX_BYTES = 5 * 1024 * 1024;

const unique = (xs) => [...new Set(xs)].sort();
const minOf = (xs) => xs.reduce((m, x) => (m === null || x < m ? x : m), null);
const without = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

const sourcesOf = (f) => (f.sources || []).map((s) => {
  const meta = s.url ? getOutletMeta(registrableDomain(s.url)) : null;
  return {sourceId: s.sourceId, outlet: s.outlet, url: s.url, title: s.title, outletCountry: meta ? meta.country : null, outletType: meta ? meta.type : null,
    ...(s.tier ? {tier: s.tier} : {}), ...(typeof s.publishedAt === 'string' && s.publishedAt ? {publishedAt: s.publishedAt} : {})};
});

function entryNotesBy(noteLines) {
  const out = new Map();
  for (const n of noteLines) {
    if (!n || n.subtype !== 'entry' || !n.subject || !n.payload) continue;
    const parts = out.get(n.subject.id) || out.set(n.subject.id, {}).get(n.subject.id);
    const cur = parts[n.part];
    const copy = n.payload.from === 'archive';
    if (!cur || (cur.copy && !copy) || (cur.copy === copy && n.at > cur.at)) parts[n.part] = {format: n.payload.format, content: n.payload.content, at: n.at, model: n.model, copy};
  }
  for (const parts of out.values()) for (const k of Object.keys(parts)) { const {copy, ...note} = parts[k]; parts[k] = copy ? {...note, from: 'archive'} : note; }
  return out;
}

const asStored = (n) => ({...n.payload, generatedAt: n.at, model: n.model});
const DRIFT_MAX = 1;

function latestBy(noteLines, subtype, keyOf, part) {
  const out = new Map();
  for (const n of noteLines) {
    if (!n || n.subtype !== subtype || !n.subject || !n.payload || (part !== undefined && n.part !== part)) continue;
    const k = keyOf(n);
    const cur = out.get(k);
    if (!cur || n.at > cur.at) out.set(k, n);
  }
  return out;
}

const isKind = (kind) => (n) => n && n.subject && n.subject.kind === kind;

function storyAnalysisBy(noteLines, aliases = new Map()) {
  const out = new Map();
  const storyOf = (x) => aliases.get(x.subject.id) || x.subject.id;
  const drift = latestBy(noteLines.filter(isKind('story')), 'drift', storyOf);
  for (const [id, n] of latestBy(noteLines, 'story_analysis', storyOf)) {
    out.set(id, {...asStored(n), threadId: id, iso3: n.iso3, ...(drift.has(id) ? {driftNote: asStored(drift.get(id))} : {})});
  }
  return out;
}

function newestWebs(noteLines, today) {
  const cutoff = `${addDays(today, -WEB_MAX_AGE_DAYS)}T00:00:00.000Z`;
  const newest = new Map();
  const webs = new Map();
  for (const n of noteLines) {
    if (!n || !n.subject || !n.payload || (n.subtype !== 'link' && n.subtype !== 'web')) continue;
    const iso3 = n.subtype === 'web' ? n.subject.id : n.part;
    if (!newest.has(iso3) || n.at > newest.get(iso3)) newest.set(iso3, n.at);
    if (n.subtype === 'web' && (!webs.has(iso3) || n.at > webs.get(iso3).at)) webs.set(iso3, n);
  }
  for (const [iso3, at] of newest) if (at < cutoff) { newest.delete(iso3); webs.delete(iso3); }
  return {newest, webs: new Map([...webs].filter(([iso3, n]) => n.at === newest.get(iso3)))};
}

function judgedLinksBy(noteLines, newest, titleFor = () => null) {
  const out = new Map();
  const seen = new Set();
  for (const n of noteLines) {
    if (!n || n.subtype !== 'link' || !n.subject || !n.payload || n.at !== newest.get(n.part) || seen.has(`${n.subject.id}|${n.part}`)) continue;
    seen.add(`${n.subject.id}|${n.part}`);
    const ids = n.subject.id.split('__');
    if (ids.length !== 2) continue;
    const {reverse, ...edge} = n.payload;
    const stored = [asStored({...n, payload: edge}), ...(reverse ? [asStored({...n, payload: {...edge, from: edge.to, to: edge.from, ...reverse}})] : [])];
    for (const [me, other] of [[ids[0], ids[1]], [ids[1], ids[0]]]) {
      for (const row of stored) (out.get(me) || out.set(me, []).get(me)).push({otherThreadId: other, otherTitle: titleFor(other), iso3: n.part, ...row});
    }
  }
  for (const list of out.values()) list.sort(byKey((l) => l.otherThreadId, (l) => l.iso3, (l) => (l.from === l.otherThreadId ? 1 : 0)));
  return out;
}

const WINDOW_DAYS = 30;
const SCOPE_DAYS = 14;
const PLACES_MAX = 3;

function windowInfos(facts, today) {
  const from = addDays(today, -WINDOW_DAYS);
  const by = new Map();
  for (const f of facts) {
    if (f.kind !== 'entry' || !f.threadId || f.date < from || f.date > today) continue;
    (by.get(f.threadId) || by.set(f.threadId, []).get(f.threadId)).push(f);
  }
  const out = new Map();
  for (const [id, es] of by) {
    es.sort(byKey((f) => f.date, (f) => f.at, (f) => f.eventId));
    const places = new Map();
    for (const f of es) for (const c of f.iso3 || []) if (COUNTRIES[c]) places.set(c, (places.get(c) || 0) + 1);
    out.set(id, {
      n: new Set(es.map((f) => f.payload.topicId || f.eventId)).size, lastDate: es[es.length - 1].date,
      places: [...places].map(([iso3, n]) => ({iso3, name: COUNTRIES[iso3].name, n})).sort(byKey((p) => -p.n, (p) => p.name)).slice(0, PLACES_MAX),
    });
  }
  return out;
}

function webCoverageBy(webs, judged, info, today, titleFor) {
  const analysed = new Map();
  const backbone = new Map();
  const add = (map, id, row) => (map.get(id) || map.set(id, []).get(id)).push(row);
  for (const [iso3, w] of [...webs].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const nodes = new Set(w.payload.nodes.map((x) => x.threadId));
    for (const id of nodes) add(analysed, id, {iso3, country: w.payload.country, generatedAt: w.at, nodes: nodes.size});
    for (const b of w.payload.backbone) {
      if (!nodes.has(b.from) || !nodes.has(b.to)) continue;
      const row = {iso3, country: w.payload.country, generatedAt: w.at, actors: b.sharedActors, weight: b.weight};
      add(backbone, b.from, {otherThreadId: b.to, otherTitle: titleFor(b.to), ...row});
      add(backbone, b.to, {otherThreadId: b.from, otherTitle: titleFor(b.from), ...row});
    }
  }
  const scopeFrom = addDays(today, -SCOPE_DAYS);
  const placesOf = (id) => (info.get(id) || {}).places || [];
  const out = new Map();
  const none = {n: 0, lastDate: '', places: []};
  for (const id of unique([...info.keys(), ...analysed.keys(), ...judged.keys()])) {
    const i = info.get(id) || none;
    const inWeb = analysed.has(id);
    const inScope = i.lastDate >= scopeFrom;
    const links = judged.get(id) || [];
    const state = !(inWeb || inScope) ? null : links.length ? 'linked' : inWeb ? 'analysed_no_links' : i.n < 2 ? 'single_update' : 'country_not_analysed';
    const sh = (backbone.get(id) || []).sort(byKey((r) => -r.weight, (r) => r.otherThreadId, (r) => r.iso3));
    const others = unique([...links.map((l) => l.otherThreadId), ...sh.map((r) => r.otherThreadId)]);
    out.set(id, {state, entries: i.n, places: i.places, analysedIn: analysed.get(id) || [], backbone: sh, otherPlaces: Object.fromEntries(others.map((o) => [o, placesOf(o)]))});
  }
  return out;
}

function countryViews(noteLines, builtFrom) {
  const out = new Map();
  const view = (iso3) => out.get(iso3) || out.set(iso3, {schemaVersion: SCHEMA_VERSION, builtFrom, iso3, drift: [], driftCount: 0, intelligence: null, systems: null}).get(iso3);
  const drift = noteLines.filter((n) => n && n.subtype === 'drift' && n.subject && n.subject.kind === 'country' && n.payload).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const seen = new Set();
  for (const n of drift) {
    if (seen.has(n.noteId)) continue;
    seen.add(n.noteId);
    const v = view(n.subject.id);
    v.driftCount += 1;
    if (v.drift.length < DRIFT_MAX) v.drift.push(asStored(n));
  }
  for (const [iso3, n] of latestBy(noteLines, 'country', (x) => x.subject.id, '')) view(iso3).intelligence = asStored(n);
  for (const [iso3, n] of latestBy(noteLines, 'country', (x) => x.subject.id, 'systems')) view(iso3).systems = asStored(n);
  return out;
}

function articleRow(f, corrected) {
  const p = f.payload;
  return {
    eventId: f.eventId, date: f.date, at: f.at, precision: f.precision, title: p.title, summary: null,
    sources: [{outlet: p.outlet ?? null, url: p.url}], kind: 'article', recovered: Boolean(p.recoveredFrom), recoveredFrom: p.recoveredFrom ?? null,
    ...(corrected.has(f.eventId) ? {corrected: true} : {}),
  };
}

const firstOf = (rows, order) => rows.reduce((a, e) => (!a || order(e, a) < 0 ? e : a), null);
const lastOf = (rows, order) => rows.reduce((a, e) => (!a || order(a, e) <= 0 ? e : a), null);

function stepSummary(entries, refs) {
  const steps = entries.filter((e) => e.kind !== 'article');
  const order = entryOrder(refs);
  const brief = (e) => (e ? {eventId: e.eventId, date: e.date, title: e.title ?? null, role: e.role ?? null} : null);
  const newest = lastOf(steps, order);
  return {
    stepCount: steps.length, stepDays: new Set(steps.map((e) => e.date)).size,
    firstStep: brief(firstOf(steps, recordOrder(refs))), newestStep: newest ? {...brief(newest), sourceCount: (newest.sources || []).length} : null,
  };
}

function entryRows(group, corrected, reassigned = new Map(), notesBy = new Map(), {refs = new Map(), limited = new Set()} = {}) {
  const rows = group.flatMap(({threadId, own, facts}) => facts.filter((f) => f.kind === 'entry' || f.kind === 'article').map((f) => f.kind === 'article' ? {...articleRow(f, corrected), ...(own ? {} : {fromThreadId: threadId})} : ({
    eventId: f.eventId, date: f.date, at: f.at, precision: f.precision, title: f.payload.title, summary: f.payload.summary ?? null,
    category: f.payload.category ?? null, eventType: f.payload.eventType ?? null, sources: sourcesOf(f),
    topicId: f.payload.topicId ?? null, iso3: f.iso3 || [],
    ...(f.payload.actors ? {actors: f.payload.actors} : {}), ...(f.payload.writtenLate ? {writtenLate: f.payload.writtenLate} : {}), ...(notesBy.has(f.eventId) ? {notes: notesBy.get(f.eventId)} : {}),
    ...(own ? {} : {fromThreadId: threadId}), ...(reassigned.has(f.eventId) ? {reassignedFrom: reassigned.get(f.eventId)} : {}), ...(corrected.has(f.eventId) ? {corrected: true} : {}),
    ...(f.provisional ? {provisional: true} : {}),
  }))).sort(byKey((e) => e.date, (e) => e.at, (e) => e.eventId));
  const first = firstOf(rows.filter((e) => e.kind !== 'article'), recordOrder(refs));
  const roleOf = (e) => (e.eventType === 'measure' ? 'measure' : e !== first ? 'move' : limited.has(e.fromThreadId || group[0].threadId) ? null : 'start');
  return rows.map((e) => (e.kind === 'article' ? e : {...e, role: roleOf(e)}));
}

function sampleLedger(facts) {
  const draws = facts.filter((f) => f.kind === 'question_draw');
  return {
    committed: new Set(facts.filter((f) => f.kind === 'question_commit').map((f) => f.payload.weekId)),
    drawn: new Set(draws.map((f) => f.payload.weekId)),
    sampled: new Set(draws.flatMap((f) => f.payload.picked.map((p) => p.qid))),
  };
}

function forkRows(facts, ledger, today) {
  const verdicts = new Map();
  for (const v of facts.filter((f) => f.kind === 'verdict')) {
    const key = v.payload.branchId;
    const cur = verdicts.get(key);
    if (!cur || byKey((x) => x.at, (x) => x.payload.revision ?? 0)(cur, v) < 0) verdicts.set(key, v);
  }
  return facts.filter((f) => f.kind === 'forecast_drawn').sort(byKey((f) => f.at, (f) => f.payload.forkId || f.eventId)).map((f) => ({
    forkId: f.payload.forkId, drawnAt: f.at,
    ...(f.provisional ? {provisional: true} : {}),
    branches: f.payload.branches.map((b) => {
      const v = verdicts.get(b.branchId);
      const issueDay = f.payload.forkId.slice(f.payload.forkId.lastIndexOf('/') + 1);
      const sampled = resolvable(b) && ledger.sampled.has(b.qid);
      const week = Q.isoWeekOfDay(issueDay);
      return {
        branchId: b.branchId, text: b.text, p: b.p, trigger: b.trigger, resolutionSource: b.resolutionSource, due: b.due,
        question: b.question === true, qid: b.qid || null, scenarioP: b.scenarioP ?? null,
        verdict: v ? {at: v.at, result: v.payload.result, decidedBy: v.payload.decidedBy, evidence: v.payload.evidence ?? null, voidReason: v.payload.voidReason ?? null} : null,
        scoring: resolvable(b) ? Q.sampleState({issueDay, deadline: b.due, sampled, commitExists: ledger.committed.has(week), drawExists: ledger.drawn.has(week)}) : null,
        state: resolvable(b) ? Q.outcomeState({sampled, result: v ? v.payload.result : null, deadline: b.due, today}) : null,
        ...(resolvable(b) ? {} : {legacy: true}),
      };
    }),
  }));
}

function groupStories(facts, aliases, keep = new Set()) {
  const own = new Map();
  for (const id of keep) own.set(id, []);
  for (const f of facts) if (f.threadId && f.kind !== 'run') (own.get(f.threadId) || own.set(f.threadId, []).get(f.threadId)).push(f);
  for (const [from, into] of aliases) { if (!own.has(from)) own.set(from, []); if (!own.has(into)) own.set(into, []); }
  const merged = new Map();
  for (const [from, into] of aliases) (merged.get(into) || merged.set(into, []).get(into)).push(from);
  return {own, merged};
}

function projectStories(facts, {aliases, applied}, {today, builtFrom, readings, canon, reassigned, keep, notesBy, refs, analysisBy = new Map()}) {
  const {own, merged} = groupStories(facts, aliases, keep);
  const limited = new Set(facts.filter((f) => f.kind === 'story_born' && f.payload && f.payload.windowLimited === true).map((f) => f.threadId));
  const ledger = sampleLedger(facts);
  const stories = new Map();
  const rows = new Map();
  const stamps = new Map();
  const survivors = new Map();
  const stepRows = new Map();
  for (const threadId of [...own.keys()].sort()) {
    const aliasOf = aliases.get(threadId) || null;
    if (aliasOf) {
      const facts0 = own.get(threadId);
      stories.set(threadId, {schemaVersion: SCHEMA_VERSION, builtFrom, threadId, aliasOf});
      const rows0 = entryRows([{threadId, own: true, facts: facts0}], new Set());
      const stamp = storyStamp({threadId, title: titleOf(rows0, today, refs), iso3: [], born: bornOf(facts0), lastFactAt: maxOf(facts0.map((f) => f.at)), entries: rows0});
      stamps.set(threadId, stamp);
      rows.set(threadId, {
        ...stamp, actorIds: [], sourceCount: 0, entryCount: 0, stepCount: 0, stepDays: 0, forkCount: 0, branchCount: 0, liveBranchCount: 0, latestVerdictAt: null, aliasOf, aliases: [],
      });
      continue;
    }
    const aliasIds = (merged.get(threadId) || []).slice().sort();
    const group = [
      {threadId, own: true, facts: own.get(threadId)},
      ...aliasIds.map((id) => ({threadId: id, own: false, facts: (own.get(id) || []).filter((f) => f.kind === 'entry' || f.kind === 'article' || f.kind === 'correction')})),
    ];
    const mine = group[0].facts;
    const allFacts = group.flatMap((g) => g.facts);
    const ids = new Set(group.map((g) => g.threadId));
    const mergeFacts = applied.filter((f) => ids.has(f.payload.into));
    const corrections = allFacts.filter((f) => f.kind === 'correction');
    const corrected = new Set(corrections.map((f) => f.payload.corrects));
    const entries = entryRows(group, corrected, reassigned, notesBy, {refs, limited});
    const kept = entries.slice(-ENTRY_CAP);
    const shown = dropRedatedRepeats(entries);
    const steps = stepSummary(shown, refs);
    stepRows.set(threadId, shown.filter((e) => e.kind !== 'article'));
    const title = titleOf(shown, today, refs);
    const forks = forkRows(mine, ledger, today);
    const branches = forks.flatMap((k) => k.branches);
    const sourceIds = unique(group.flatMap((g) => g.facts.flatMap((f) => f.sourceIds)));
    const iso3 = unique(group.flatMap((g) => g.facts.flatMap((f) => f.iso3)));
    const actorIds = unique(group.flatMap((g) => g.facts.flatMap((f) => f.actorIds.map(canon))));
    const verdictAts = mine.filter((f) => f.kind === 'verdict').map((f) => f.at);
    const born = minOf(group.map((g) => bornOf(g.facts)).filter(Boolean));
    const stamp = storyStamp({threadId, title, iso3, born, lastFactAt: maxOf(allFacts.map((f) => f.at)), entries, reading: readings.get(threadId), analysis: analysisBy.get(threadId)});
    stamps.set(threadId, stamp);
    stories.set(threadId, {
      schemaVersion: SCHEMA_VERSION, builtFrom, ...without(stamp, ['line']), aliasOf: null, actorIds, sourceIds,
      ...steps, entries: kept, entriesOmitted: entries.length - kept.length, forks,
      merges: mergeFacts.map((f) => ({from: f.payload.from, into: f.payload.into, at: f.at, reason: f.payload.reason})),
      corrections: corrections.map((f) => ({corrects: f.payload.corrects, at: f.at, reason: f.payload.reason})),
      ...readingFields(readings.get(threadId)),
      analysis: analysisBy.get(threadId) ?? null,
    });
    rows.set(threadId, {
      ...stamp, actorIds, sourceCount: sourceIds.length, entryCount: entries.length, stepCount: steps.stepCount, stepDays: steps.stepDays,
      forkCount: forks.length, branchCount: branches.length, liveBranchCount: branches.filter((b) => !b.legacy && !b.verdict && b.due && b.due >= today).length,
      latestVerdictAt: maxOf(verdictAts), aliasOf: null, aliases: aliasIds,
    });
    survivors.set(threadId, {iso3: stamp.iso3, actorIds, sourceIds});
  }
  return {stories, rows, stamps, survivors, stepRows};
}

function forecastViews(facts, stories, builtFrom) {
  const out = new Map();
  const drawn = new Set(facts.filter((f) => f.kind === 'forecast_drawn' && f.threadId && f.payload.branches.some((b) => b.qid)).map((f) => f.threadId));
  for (const id of [...drawn].sort()) {
    const s = stories.get(id);
    if (s) out.set(id, {schemaVersion: SCHEMA_VERSION, builtFrom, threadId: id, forks: s.aliasOf ? [] : s.forks});
  }
  return out;
}

function readingFields(t) {
  if (!t) return {line: null, chapters: [], reading: {state: 'none', reason: NO_READING}};
  return {
    line: t.line ? {text: t.line.payload.text, week: t.line.week, cites: Rd.cites(t.line)} : null,
    chapters: t.chapters.map((r) => ({title: r.payload.title, from: r.payload.from, to: r.payload.to, summary: r.payload.summary, cites: Rd.cites(r)}))
      .sort(byKey((c) => c.from, (c) => c.to, (c) => c.title)),
    reading: {state: 'read', week: t.week},
  };
}

function titleOf(entries, today, refs = new Map()) {
  const from = addDays(today, -WINDOW_DAYS);
  const order = entryOrder(refs);
  const last = (list) => lastOf(list, order);
  const real = entries.filter((e) => e.kind !== 'article');
  const pick = last(real.filter((e) => e.date >= from && e.date <= today)) || last(real) || last(entries);
  return pick ? pick.title ?? null : null;
}

const bornOf = (facts) => minOf([...facts.filter((f) => f.kind === 'story_born').map((f) => f.payload.born || f.date), ...facts.filter((f) => f.kind === 'entry' || f.kind === 'article').map((f) => f.date)]);

const rowOrder = byKey((r) => -Date.parse(r.lastFactAt || 0), (r) => r.threadId);

function buildLinks(rows, survivors, builtFrom, readings, aliases, isGeneric = () => false) {
  const lastDay = new Map(rows.map((r) => [r.threadId, r.lastFactAt.slice(0, 10)]));
  const ids = rows.map((r) => r.threadId);
  const index = {actorIds: new Map(), iso3: new Map(), sourceIds: new Map()};
  for (const id of ids) for (const kind of Object.keys(index)) for (const v of survivors.get(id)[kind]) (index[kind].get(v) || index[kind].set(v, []).get(v)).push(id);
  const shareOf = (kind, v) => index[kind].get(v).length / ids.length;
  const specific = (kind, v) => !(kind === 'actorIds' && isGeneric(v)) && shareOf(kind, v) < SPECIFIC_SHARE;
  const out = new Map();
  for (const id of ids) {
    const shared = new Map();
    for (const [kind, field] of [['actorIds', 'sharedActorIds'], ['iso3', 'sharedIso3'], ['sourceIds', 'sharedSourceIds']]) {
      for (const v of survivors.get(id)[kind]) {
        for (const other of index[kind].get(v)) {
          if (other === id) continue;
          const row = shared.get(other) || shared.set(other, {otherThreadId: other, sharedActorIds: [], sharedIso3: [], sharedSourceIds: [], rarest: 1}).get(other);
          row[field].push(v);
          if (kind !== 'sourceIds' && specific(kind, v)) row.rarest = Math.min(row.rarest, shareOf(kind, v));
        }
      }
    }
    const links = [];
    for (const r of shared.values()) {
      const daysApart = Math.abs(Date.parse(lastDay.get(id)) - Date.parse(lastDay.get(r.otherThreadId))) / 86400000;
      if (daysApart > LINK_WINDOW_DAYS) continue;
      const actors = r.sharedActorIds.filter((v) => specific('actorIds', v)).sort();
      const iso3 = r.sharedIso3.filter((v) => specific('iso3', v)).sort();
      const grounds = (actors.length ? 1 : 0) + (iso3.length ? 1 : 0);
      if (!grounds) continue;
      links.push({otherThreadId: r.otherThreadId, sharedActorIds: actors, sharedIso3: iso3, sharedSourceIds: r.sharedSourceIds.sort(), grounds, daysApart, rarest: r.rarest});
    }
    links.sort(byKey((r) => r.rarest, (r) => r.otherThreadId));
    const confirmed = confirmedLinks(readings.get(id), aliases, id);
    out.set(id, {
      schemaVersion: SCHEMA_VERSION, builtFrom, threadId: id, links: links.slice(0, LINKS_MAX).map(({rarest, ...row}) => row),
      confirmedLinks: confirmed, confirmedLinksReason: confirmed.length ? null : NO_READING,
    });
  }
  return out;
}

function confirmedLinks(t, aliases, self) {
  if (!t) return [];
  return t.links.map((r) => ({otherThreadId: aliases.get(r.payload.otherThreadId) || r.payload.otherThreadId, mechanism: r.payload.mechanism, direction: r.payload.direction, week: r.week, cites: Rd.cites(r)}))
    .filter((l) => l.otherThreadId !== self)
    .sort(byKey((l) => l.otherThreadId, (l) => l.week, (l) => l.direction));
}

function foldMerged(view, aliasIds, links, judged, coverage) {
  if (!aliasIds || !aliasIds.length) return;
  const own = new Set([view.threadId, ...aliasIds]);
  const point = (x) => (aliasIds.includes(x) ? view.threadId : x);
  view.judgedLinks = view.judgedLinks.filter((l) => !own.has(l.otherThreadId));
  const seen = new Set(view.judgedLinks.map((l) => `${l.otherThreadId}|${l.iso3}|${l.from}`));
  const add = [];
  for (const a of aliasIds) {
    for (const l of judged.get(a) || []) {
      if (own.has(l.otherThreadId)) continue;
      const row = {...l, from: point(l.from), to: point(l.to)};
      const key = `${row.otherThreadId}|${row.iso3}|${row.from}`;
      if (!seen.has(key)) { seen.add(key); add.push(row); }
    }
  }
  if (add.length) view.judgedLinks = [...view.judgedLinks, ...add].sort(byKey((l) => l.otherThreadId, (l) => l.iso3, (l) => (l.from === l.otherThreadId ? 1 : 0)));
  const have = new Set(view.confirmedLinks.map((c) => `${c.otherThreadId}|${c.week}|${c.direction}`));
  const more = aliasIds.flatMap((a) => (links.get(a) ? links.get(a).confirmedLinks : [])).filter((c) => !own.has(c.otherThreadId) && !have.has(`${c.otherThreadId}|${c.week}|${c.direction}`));
  if (more.length) {
    view.confirmedLinks = [...view.confirmedLinks, ...more].sort(byKey((l) => l.otherThreadId, (l) => l.week, (l) => l.direction));
    view.confirmedLinksReason = null;
  }
  const others = {...view.web.otherPlaces};
  for (const a of aliasIds) for (const [o, places] of Object.entries((coverage.get(a) || {}).otherPlaces || {})) if (!own.has(o) && !(o in others)) others[o] = places;
  view.web = {...view.web, otherPlaces: others};
  if (!view.web.places.length) { const p = aliasIds.map((a) => (coverage.get(a) || {}).places || []).find((x) => x.length); if (p) view.web = {...view.web, places: p}; }
}

function setPrimaryIso3(stories, primaryBy) {
  if (!primaryBy.size) return;
  for (const s of stories.values()) {
    const name = s.newestStep ? primaryBy.get(s.newestStep.eventId) : null;
    const iso3 = name ? iso3List([name])[0] : null;
    if (!iso3) continue;
    s.primaryIso3 = iso3;
    s.newestStep = {...s.newestStep, primaryIso3: iso3};
  }
}

function buildCount(date, facts, aliases, builtFrom) {
  const byStory = {};
  const bump = (threadId, field, n = 1) => {
    const id = aliases.get(threadId) || threadId;
    const row = byStory[id] || (byStory[id] = {newEntries: 0, branchesDue: 0, verdicts: 0});
    row[field] = (row[field] || 0) + n;
  };
  let articles = 0;
  for (const f of facts) {
    if (f.kind === 'article' && f.date === date) articles += 1;
    if (!f.threadId) continue;
    if (f.kind === 'entry' && f.date === date) bump(f.threadId, 'newEntries');
    else if (f.kind === 'article' && f.date === date) bump(f.threadId, 'articlesPlaced');
    else if (f.kind === 'verdict' && f.date === date) bump(f.threadId, 'verdicts');
    else if (f.kind === 'forecast_drawn') { const n = f.payload.branches.filter((b) => resolvable(b) && b.due === date).length; if (n) bump(f.threadId, 'branchesDue', n); }
  }
  const sorted = Object.fromEntries(Object.keys(byStory).sort().map((k) => [k, byStory[k]]));
  const total = {newEntries: 0, branchesDue: 0, verdicts: 0};
  for (const r of Object.values(sorted)) for (const k of Object.keys(total)) total[k] += r[k];
  const placed = Object.values(sorted).reduce((n, r) => n + (r.articlesPlaced || 0), 0);
  if (placed) total.articlesPlaced = placed;
  return {schemaVersion: SCHEMA_VERSION, builtFrom, date, articles, byStory: sorted, total};
}

function countDaysFor(today, changedDays = []) {
  const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
  const monday = addDays(today, -((dow + 6) % 7));
  const days = [];
  for (let d = addDays(monday, -7); d <= today; d = addDays(d, 1)) days.push(d);
  return unique([...days, ...changedDays.filter(Boolean)]);
}

const withPlaces = (f) => (f.kind === 'entry' && !(f.iso3 || []).length && f.payload && Array.isArray(f.payload.regions) && f.payload.regions.length
  ? {...f, iso3: iso3List(f.payload.regions).sort()} : f);

const provisionalCounts = (extra) => {
  const n = (kind) => extra.filter((f) => f.kind === kind).length;
  return {...(n('entry') ? {provisionalEntries: n('entry')} : {}), ...(n('forecast_drawn') ? {provisionalForecasts: n('forecast_drawn')} : {})};
};

function buildViews(allFacts, {today, builtAt, runId, factsManifestDays, countDays = countDaysFor(today), readings: readingLines = [], operatorAliases = null, notes: noteLines = [], provisional = [], todayDays = []}) {
  const known = new Set(allFacts.map((f) => f.eventId));
  const extra = provisional.filter((f) => (f.kind === 'entry' || f.kind === 'forecast_drawn') && f.provisional && !known.has(f.eventId) && known.add(f.eventId));
  const sorted = ordered([...allFacts, ...extra].map(withPlaces));
  const {placed: facts, reassigned, keep} = placeEntries(sorted);
  const factsThrough = maxOf(sorted.filter((f) => f.kind !== 'run' && !f.provisional).map((f) => f.date));
  const provisionalThrough = maxOf(extra.map((f) => f.date));
  const standingReadings = Rd.standing(readingLines);
  const readingsThrough = Rd.maxWeek(standingReadings);
  const builtFrom = {factsThrough, readingsThrough};
  const stampOf = (dates) => { const t = maxOf(dates); return t ? {...builtFrom, provisionalThrough: t} : builtFrom; };
  const indexFrom = stampOf(extra.map((f) => f.date));
  const readings = Rd.byThread(standingReadings);
  const {canon, isGeneric} = Rd.actorAliases(operatorAliases, standingReadings);
  const resolved = resolveAliases(facts);
  const {aliases} = resolved;
  const notesBy = entryNotesBy(noteLines);
  const refs = new Map(facts.filter((f) => f.kind === 'entry').map((f) => [f.eventId, archiveRefOf(f)]).filter(([, r]) => r));
  const analysisBy = storyAnalysisBy(noteLines, aliases);
  const {stories, rows, stamps, survivors, stepRows} = projectStories(facts, resolved, {today, builtFrom, readings, canon, reassigned, keep, notesBy, refs, analysisBy});
  const screen = {today, steps: stepRows, refs, reads: readHistoryBy(noteLines, aliases), changes: changeNotesBy(noteLines, aliases), lastRun: maxOf([...analysisBy.values()].map((a) => a.generatedAt).filter(Boolean))};

  setPrimaryIso3(stories, primaryCountryBy(todayDays));
  const forecasts = forecastViews(facts, stories, builtFrom);
  const cutoff = addDays(today, 1 - ACTIVE_DAYS);
  const all = [...rows.values()].sort(rowOrder);
  const activeRows = all.filter((r) => !r.aliasOf && r.lastFactAt && r.lastFactAt.slice(0, 10) >= cutoff);
  const links = buildLinks(activeRows, survivors, builtFrom, readings, aliases, isGeneric);
  for (const id of stories.keys()) {
    if (!links.has(id)) links.set(id, {schemaVersion: SCHEMA_VERSION, builtFrom, threadId: id, links: [], confirmedLinks: [], confirmedLinksReason: NO_READING});
  }
  const info = windowInfos(facts, today);
  const rowTitles = new Map(all.map((r) => [r.threadId, r.title || null]));
  const {newest, webs} = newestWebs(noteLines, today);
  const summaries = new Map();
  for (const [, w] of [...webs].sort((a, b) => (a[0] < b[0] ? -1 : 1))) for (const x of w.payload.nodes) if (x.summary && !summaries.has(x.threadId)) summaries.set(x.threadId, x.summary);
  const webTitleOf = (id) => rowTitles.get(id) ?? summaries.get(id) ?? null;
  const judged = judgedLinksBy(noteLines, newest, webTitleOf);
  const coverage = webCoverageBy(webs, judged, info, today, webTitleOf);
  const stampFor = (id) => stamps.get(id) || stamps.set(id, storyStamp({threadId: id, title: webTitleOf(id), iso3: []})).get(id);
  const themes = groupThemes({links: webLinks(judged), stampOf: stampFor, aliases, now: maxOf([...webs.values()].map((w) => w.at)) || null});
  for (const t of themes.themes) for (const id of t.ids) for (const m of [stamps, rows, stories]) if (m.has(id)) m.get(id).themeId = t.themeId;
  for (const [id, view] of links) {
    view.judgedLinks = judged.get(id) || [];
    view.web = coverage.get(id) || {state: null, entries: 0, places: [], analysedIn: [], backbone: [], otherPlaces: {}};
    foldMerged(view, rows.has(id) ? rows.get(id).aliases : [], links, judged, coverage);
  }
  const counts = new Map(countDays.map((d) => [d, buildCount(d, facts, aliases, builtFrom)]));
  const active = {schemaVersion: SCHEMA_VERSION, builtFrom: indexFrom, stories: activeRows};
  const everything = {schemaVersion: SCHEMA_VERSION, builtFrom: indexFrom, stories: all};
  const size = bytesOf(everything);
  if (size > ALL_INDEX_MAX_BYTES) throw new Error(`views: index/all.json is ${size} bytes, over the ${ALL_INDEX_MAX_BYTES} cap; it needs the shard decision of 0037`);
  const manifest = {schemaVersion: SCHEMA_VERSION, builtAt, runId, factsManifestDays, factsThrough, readingsThrough, forecastViews: forecasts.size, ...(provisionalThrough ? {provisionalThrough} : {}), ...provisionalCounts(extra)};
  const countries = countryViews(noteLines, builtFrom);
  const briefs = buildBriefViews(noteLines, builtFrom);
  const indexes = buildIndexViews({builtFrom, weeklyFrom: indexFrom, stories, countries, web: {judged, coverage, webs, titleOf: webTitleOf, stampOf: stampFor, aliases}, themes, liveOf: (id) => (rows.has(id) ? rows.get(id).liveBranchCount : null), stamps, weekly: {refs, today}, briefs: briefs.index, today: withFirstScreen(withStories(todayIndex(todayDays, notesBy, indexFrom), stories), stories, screen)});
  for (const [id, story] of stories) {
    const t = stampOf([...(story.entries || []).filter((e) => e.provisional).map((e) => e.date), ...(story.forks || []).filter((k) => k.provisional).map((k) => k.drawnAt.slice(0, 10))]);
    story.builtFrom = t;
    if (forecasts.has(id)) forecasts.get(id).builtFrom = t;
    if (links.has(id)) links.get(id).builtFrom = t;
  }
  for (const [d, view] of counts) view.builtFrom = stampOf(extra.filter((f) => f.date === d).map((f) => f.date));
  return {stories, links, forecasts, counts, active, all: everything, manifest, countries, briefs, indexes, trackRecord: buildTrackRecord(allFacts, {today, now: builtAt})};
}

function writeGroups(views) {
  const keyed = (dir, map) => [...map].map(([id, obj]) => [`${dir}/${id}.json`, obj]);
  return [
    [...keyed('stories', views.stories), ...keyed('links', views.links), ...keyed('forecasts', views.forecasts || new Map()), ...keyed('counts', views.counts), ...keyed('countries', views.countries || new Map()),
      ...keyed('briefs/daily', views.briefs ? views.briefs.daily : new Map()), ...keyed('briefs/weekly', views.briefs ? views.briefs.weekly : new Map()), ...keyed('briefs/weekly', views.briefs ? views.briefs.held : new Map())],
    [['index/active.json', views.active], ...Object.entries(views.indexes || {}).map(([name, obj]) => [`index/${name}`, obj])],
    [['index/all.json', views.all]],
    [['track-record.json', views.trackRecord]],
    [['manifest.json', views.manifest]],
  ];
}

module.exports = {titleOf, entryNotesBy, resolveAliases, setPrimaryIso3, buildViews, countDaysFor, writeGroups};
