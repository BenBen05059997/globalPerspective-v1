import { situationFreshness } from '@/shared/map/legend.js';

const TIER_WEIGHT = { high: 3, elevated: 2, moderate: 1, low: 0 };

function ts(iso) {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isFinite(t) ? t : 0;
}

export function lastActivity(s) {
  return Math.max(ts(s?.last_change_at), ts(s?.opened_at));
}

export function alertStackItems(situations = [], now = Date.now()) {
  const items = [];
  let hiddenCount = 0;
  for (const s of Array.isArray(situations) ? situations : []) {
    if (!s || s.id == null || s.state === 'closed' || !s.centroid) continue;
    if (situationFreshness(s, now) === 'hidden') { hiddenCount += 1; continue; }
    items.push(s);
  }
  items.sort((a, b) => ((TIER_WEIGHT[b.tier] ?? 0) - (TIER_WEIGHT[a.tier] ?? 0))
    || ((b.escalating ? 1 : 0) - (a.escalating ? 1 : 0))
    || (lastActivity(b) - lastActivity(a)));
  return { items, hiddenCount };
}

export function alertEmptyText(paused) {
  if (!paused) return 'No disaster alerts or news situations open right now.';
  return paused.beyondLookback
    ? `No disaster alerts open · news situations paused — ${paused.text}`
    : `No disaster alerts open · news situations paused since ${paused.label}`;
}

export function alertStackNote(items = [], paused = null) {
  if (!paused || !items.length) return null;
  if (items.some((s) => s.source !== 'gdacs')) return null;
  return paused.beyondLookback
    ? `News situations paused — ${paused.text}`
    : `News situations paused since ${paused.label}`;
}

export function ageShort(s, now = Date.now()) {
  const t = lastActivity(s);
  if (!t) return '';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

export const alertStoryId = (s) => s?.leadThreadId || s?.threadId || null;

export function alertRows(items = []) {
  const rows = [];
  const byStory = new Map();
  for (const s of items) {
    const id = alertStoryId(s);
    if (id && byStory.has(id)) { byStory.get(id).alerts.push(s); continue; }
    const row = { key: id ? `story:${id}` : s.id, storyId: id, alerts: [s] };
    if (id) byStory.set(id, row);
    rows.push(row);
  }
  return rows;
}
