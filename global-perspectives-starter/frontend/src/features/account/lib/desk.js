import { AXES, AXIS_LABELS } from '@/shared/lib/riskTiers';
import { freshnessState } from '@/shared/lib/freshness';
import { storyHref } from '@/shared/lib/links.js';
import { safeWhy, safeTriggerEvent } from '@/shared/lib/driftNote.js';

export const LAST_VISIT_KEY = 'gp_desk_last_visit_v1';

function safeLocalStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readLastVisit(storage = safeLocalStorage()) {
  if (!storage) return null;
  try {
    return storage.getItem(LAST_VISIT_KEY) || null;
  } catch {
    return null;
  }
}

export function writeLastVisit(iso = new Date().toISOString(), storage = safeLocalStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(LAST_VISIT_KEY, iso);
    return true;
  } catch {
    return false;
  }
}

function axisScoreOf(dims, axis) {
  const v = dims && dims[axis];
  if (v == null) return null;
  const n = Number(typeof v === 'object' ? v.score : v);
  return Number.isFinite(n) ? n : null;
}

export function axisMoves(prevSnap, snap, min = 10) {
  const out = [];
  for (const axis of AXES) {
    const from = axisScoreOf(prevSnap && prevSnap.dimensions, axis);
    const to = axisScoreOf(snap && snap.dimensions, axis);
    if (from == null || to == null) continue;
    const delta = to - from;
    if (Math.abs(delta) >= min) out.push({ axis, label: AXIS_LABELS[axis] || axis, from, to, delta });
  }
  return out.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
}

function dateKeyOf(s) {
  const str = String(s || '');
  const m = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function snapshotPairForNote(snapshots, asOf) {
  const sorted = Array.isArray(snapshots)
    ? [...snapshots].sort((a, b) => String(a.dateKey || '').localeCompare(String(b.dateKey || '')))
    : [];
  const idx = sorted.findIndex((s) => s.dateKey === asOf);
  if (idx <= 0) return null;
  return { prev: sorted[idx - 1], curr: sorted[idx] };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDay(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? String(s || '') : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function rowFromNote(note, country, snapshots) {
  const pair = snapshotPairForNote(snapshots, note?.asOf);
  const moves = pair ? axisMoves(pair.prev, pair.curr, 10) : [];
  let axisLine = null;
  if (moves.length) {
    axisLine = moves.map((m) => `${m.label.toUpperCase()} ${m.from}→${m.to}`).join(', ');
  } else if (note?.changeScore && note.changeScore.from != null && note.changeScore.to != null) {
    axisLine = `${note.changeScore.from}→${note.changeScore.to}`;
  }
  const trig = safeTriggerEvent(note);
  const threadId = trig?.threadId;
  return {
    key: `${country}:${note?.asOf}`,
    asOf: note?.asOf || null,
    dateLabel: fmtDay(note?.asOf),
    country,
    axisLine,
    triggerTitle: trig?.title || null,
    triggerDateLabel: trig?.date ? fmtDay(trig.date) : null,
    triggerHref: threadId ? storyHref(threadId) : null,
    why: safeWhy(note),
  };
}

export function buildDeskRows(countryResults, lastVisitIso) {
  const firstVisit = !lastVisitIso;
  const list = Array.isArray(countryResults) ? countryResults : [];
  const flat = [];
  let anyGated = false;
  let newestAsOf = null;
  for (const cr of list) {
    if (cr.driftNotesGated) anyGated = true;
    if (cr.error) continue;
    const notes = Array.isArray(cr.driftNotes) ? cr.driftNotes : [];
    for (const n of notes) {
      if (n?.asOf && (!newestAsOf || n.asOf > newestAsOf)) newestAsOf = n.asOf;
      flat.push({ note: n, country: cr.country, snapshots: cr.snapshots });
    }
  }

  let selected;
  if (firstVisit) {
    selected = [...flat]
      .sort((a, b) => String(b.note?.asOf || '').localeCompare(String(a.note?.asOf || '')))
      .slice(0, 5);
  } else {
    const cutoffKey = dateKeyOf(lastVisitIso);
    selected = flat
      .filter(({ note }) => {
        if (cutoffKey == null) return false;
        const k = dateKeyOf(note?.asOf);
        return k != null && k >= cutoffKey;
      })
      .sort((a, b) => String(b.note?.asOf || '').localeCompare(String(a.note?.asOf || '')));
  }

  const rows = selected.map(({ note, country, snapshots }) => rowFromNote(note, country, snapshots));
  return { rows, firstVisit, anyGated, newestAsOf };
}

export function isStaleSince(newestAsOf, now = Date.now()) {
  if (!newestAsOf) return null;
  const t = new Date(newestAsOf).getTime();
  if (!Number.isFinite(t)) return null;
  const ageDays = (new Date(now).getTime() - t) / 86400000;
  const state = freshnessState(ageDays);
  if (state === 'live' || state === 'plain') return null;
  return fmtDay(newestAsOf);
}
