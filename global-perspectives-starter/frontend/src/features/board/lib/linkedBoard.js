import { isoWeekStart } from '@/features/board/lib/recordViews.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';
import { boardHref } from '@/shared/lib/links.js';

const day = (iso) => (typeof iso === 'string' ? iso.slice(0, 10) : '');
const STRENGTHS = ['weak', 'medium', 'strong'];
export const strengthOf = (s) => (STRENGTHS.includes(s) ? s : null);

export function storyFacts(id, row = {}, view = null) {
  const step = row.newestStep?.date ? row.newestStep : view?.newestStep;
  const newest = step?.date ? { date: day(step.date), role: step.role || null } : null;
  return {
    id,
    title: view?.title || row.title || id,
    category: view?.category || row.category || null,
    tier: view?.tier || row.tier || null,
    riskScore: view?.riskScore ?? row.riskScore ?? null,
    born: day(row.firstStep?.date || view?.firstStep?.date || view?.born || row.born) || null,
    newest,
    stepCount: Number(row.stepCount ?? view?.stepCount) || null,
    stepDays: Number(row.stepDays ?? view?.stepDays) || null,
    firstStep: row.firstStep || view?.firstStep || null,
  };
}

export function judgedLinks(rows, ids) {
  const on = new Set(ids);
  const seen = new Set();
  const out = [];
  for (const l of rows || []) {
    if (!on.has(l.from) || !on.has(l.to) || l.from === l.to) continue;
    const key = `${l.from}>${l.to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from: l.from, to: l.to, strength: strengthOf(l.strength), reason: l.reason || '', judgedAt: day(l.judgedAt) || null });
  }
  return out;
}

export function sharedPairs(rows, ids, links) {
  const on = new Set(ids);
  const linked = new Set(links.flatMap((l) => [`${l.from}|${l.to}`, `${l.to}|${l.from}`]));
  const byPair = new Map();
  for (const s of rows || []) {
    if (!on.has(s.a) || !on.has(s.b) || s.a === s.b || linked.has(`${s.a}|${s.b}`)) continue;
    const key = s.a < s.b ? `${s.a}|${s.b}` : `${s.b}|${s.a}`;
    const names = byPair.get(key) || new Set();
    (s.actors || []).forEach((n) => names.add(n));
    byPair.set(key, names);
  }
  return [...byPair].filter(([, names]) => names.size >= 2).map(([key, names]) => {
    const [a, b] = key.split('|');
    return { a, b, names: [...names].sort() };
  });
}

export const stripEvidence = (text) => String(text || '').replace(/\s*\((?:E\d+[,;\s]*)+\)/g, '').replace(/\s+([.,;:])/g, '$1').trim();

const newestDay = (s) => s?.newest?.date || '';
const byNewest = (stories) => (a, b) => (newestDay(stories[b]) < newestDay(stories[a]) ? -1 : newestDay(stories[b]) > newestDay(stories[a]) ? 1 : (a < b ? -1 : 1));

export function linkOrder(ids, links, stories) {
  const cmp = byNewest(stories);
  const touched = new Set(links.flatMap((l) => [l.from, l.to]));
  const alone = ids.filter((id) => !touched.has(id)).sort(cmp);
  const left = new Set(ids.filter((id) => touched.has(id)));
  const into = Object.fromEntries([...left].map((id) => [id, 0]));
  links.forEach((l) => { into[l.to] += 1; });
  const linked = [];
  while (left.size) {
    const ready = [...left].filter((id) => into[id] === 0);
    const pick = (ready.length ? ready : [...left]).sort(cmp)[0];
    linked.push(pick);
    left.delete(pick);
    links.forEach((l) => { if (l.from === pick && left.has(l.to)) into[l.to] -= 1; });
  }
  return { linked, alone };
}

export function cardLinks(id, links, shared) {
  return {
    feeds: links.filter((l) => l.from === id),
    fedBy: links.filter((l) => l.to === id),
    notes: shared.filter((s) => s.a === id || s.b === id).map((s) => ({ other: s.a === id ? s.b : s.a, names: s.names })),
  };
}

export function linkCountText({ feeds, fedBy }) {
  return [feeds.length && `Feeds ${feeds.length}`, fedBy.length && `Fed by ${fedBy.length}`].filter(Boolean).join(' · ');
}

const IS_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function visitBoard(map, key, today) {
  const all = map && typeof map === 'object' && !Array.isArray(map) ? map : {};
  const rec = all[key] || {};
  const seen = IS_DAY.test(rec.seen || '') ? rec.seen : null;
  const prev = IS_DAY.test(rec.prev || '') ? rec.prev : null;
  const now = seen && seen < today ? { seen: today, prev: seen } : { seen: today, prev: seen === today ? prev : null };
  return { since: now.prev, next: { ...all, [key]: now } };
}

export function whatMoved(ids, stories, lastSeen, today) {
  const since = /^\d{4}-\d{2}-\d{2}$/.test(lastSeen || '') ? lastSeen : null;
  const from = since || isoWeekStart(today);
  const after = (d) => Boolean(d) && (since ? d > from : d >= from);
  const joined = [];
  const stepped = [];
  for (const id of ids) {
    const s = stories[id];
    if (after(s?.born)) joined.push({ id, date: s.born });
    else if (after(s?.newest?.date)) stepped.push({ id, date: s.newest.date });
  }
  const order = (a, b) => (b.date < a.date ? -1 : b.date > a.date ? 1 : 0);
  joined.sort(order);
  stepped.sort(order);
  const mark = {
    ...Object.fromEntries(stepped.map((r) => [r.id, 'stepped'])),
    ...Object.fromEntries(joined.map((r) => [r.id, 'joined'])),
  };
  return { mode: since ? 'since' : 'week', from, stepped, joined, mark };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export const movedGlyph = ({ stepped, joined }) => (stepped.length ? '●' : joined.length ? '✦' : null);

export function movedSummary({ mode, from, stepped, joined }, fmt) {
  const parts = [
    stepped.length && `${plural(stepped.length, 'story', 'stories')} took a new step`,
    joined.length && `${plural(joined.length, 'story', 'stories')} ${mode === 'since' ? 'joined' : 'began'}`,
  ].filter(Boolean).join(', ');
  return mode === 'since' ? `Since your last visit (${fmt(from)}): ${parts || 'nothing new'}` : `This week: ${parts || 'nothing new'}`;
}

export function markText(kind, mode) {
  if (kind === 'joined') return mode === 'since' ? '✦ New since your visit' : '✦ Began this week';
  if (kind === 'stepped') return mode === 'since' ? '● New step since your visit' : '● New step this week';
  return '';
}

export function themeTitle(theme) {
  const names = (theme.titleCountries || []).map(iso3Name).filter(Boolean);
  const n = (theme.stories || []).length;
  const more = Number(theme.moreCountries) || 0;
  let list = names.join(', ');
  if (more > 0) list = `${list} and ${more} more ${more === 1 ? 'country' : 'countries'}`;
  else if (names.length > 1) list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${n} linked ${n === 1 ? 'story' : 'stories'}${list ? `: ${list}` : ''}`;
}

export const themeNewest = (theme) => (theme.stories || []).map((s) => day(s.newestStep?.date || s.lastEntryAt)).filter(Boolean).sort().pop() || null;

export const judgedOn = (links) => links.map((l) => l.judgedAt).filter(Boolean).sort().pop() || null;

export function presetLinks(preset) {
  const ref = Object.fromEntries((preset.pins || []).map((p) => [p.pinId, p.refId]));
  const mapLink = (l) => ({ ...l, from: ref[l.from], to: ref[l.to] });
  const mapShared = (s) => ({ ...s, a: ref[s.a], b: ref[s.b] });
  return {
    links: Array.isArray(preset.links) ? preset.links.map(mapLink) : null,
    shared: Array.isArray(preset.shared) ? preset.shared.map(mapShared) : [],
  };
}

export function themesByNewest(themes) {
  return [...(themes || [])].sort((a, b) => {
    const x = themeNewest(a) || '';
    const y = themeNewest(b) || '';
    return x === y ? (a.themeId < b.themeId ? -1 : 1) : (y < x ? -1 : 1);
  });
}

export const themeCategories = (theme) => [...new Set((theme.stories || []).map((s) => s.category).filter(Boolean))];

export const themeHref = (id) => `${boardHref()}?theme=${encodeURIComponent(id)}`;

export function boardOfStory(themes, ids) {
  const own = new Set((ids || []).filter(Boolean));
  const theme = (themes || []).find((t) => (t.stories || []).some((s) => own.has(s.threadId)));
  return theme ? { href: themeHref(theme.themeId), count: theme.stories.length } : null;
}
