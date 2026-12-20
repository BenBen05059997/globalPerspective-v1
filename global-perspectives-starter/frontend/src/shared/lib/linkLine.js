const RANK = { strong: 3, medium: 2 };
const asc = (x) => String(x || '');
const MAX_PLACES = 2;

export const signEligible = (confidence) => Boolean(RANK[confidence]);

export function signPlaces(mine, other) {
  const ok = (list) => (Array.isArray(list) ? list.filter((p) => p && p.iso3 && p.name) : []);
  const m = ok(mine);
  const o = ok(other);
  const mineSet = new Set(m.map((p) => p.iso3));
  const fresh = o.filter((p) => !mineSet.has(p.iso3));
  return { mine: m.slice(0, MAX_PLACES).map((p) => p.name), other: fresh.slice(0, MAX_PLACES).map((p) => p.name), same: o.length > 0 && fresh.length === 0 };
}

export function pairPlaces(ids, views, otherId) {
  const own = new Set((ids || []).filter(Boolean));
  for (const v of (views || []).filter(Boolean)) {
    if (v.threadId && !own.has(v.threadId)) continue;
    const held = (Array.isArray(v.judgedLinks) ? v.judgedLinks : []).some((l) => (own.has(l.from) && l.to === otherId) || (own.has(l.to) && l.from === otherId));
    if (held) return signPlaces(v.web?.places, v.web?.otherPlaces?.[otherId]);
  }
  return null;
}

export function pickLinkLine(ids, views) {
  const own = new Set((ids || []).filter(Boolean));
  const list = (views || []).filter(Boolean);
  const confirmedIds = new Set(list.flatMap((v) => (Array.isArray(v.confirmedLinks) ? v.confirmedLinks : []).map((c) => c.otherThreadId).filter(Boolean)));
  const judged = [];
  for (const v of list) {
    for (const l of Array.isArray(v.judgedLinks) ? v.judgedLinks : []) {
      const fromOwn = own.has(l.from);
      const toOwn = own.has(l.to);
      if (fromOwn === toOwn || !signEligible(l.confidence)) continue;
      const otherId = fromOwn ? l.to : l.from;
      judged.push({ dir: fromOwn ? 'feeds' : 'fed', otherId, title: l.otherTitle || null, strength: l.confidence, confirmed: confirmedIds.has(otherId), places: signPlaces(v.web?.places, v.web?.otherPlaces?.[otherId]), at: asc(l.generatedAt) });
    }
  }
  const best = judged.sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || RANK[b.strength] - RANK[a.strength] || b.at.localeCompare(a.at))[0];
  if (!best) return null;
  const { at, ...line } = best; // eslint-disable-line no-unused-vars
  return line;
}
