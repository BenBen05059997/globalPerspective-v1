'use strict';

const ALLOWED_CHECKS = new Set(['same_step', 'related_reaction']);

function sanitizeSource(s) {
  return {
    outlet: s?.outlet ?? null,
    title: s?.title ?? null,
    url: s?.url ?? null,
    publishedAt: s?.publishedAt ?? null,
  };
}

function sanitizeOutlet(o) {
  const c = o?.counts || {};
  return {
    country: o.country,
    outlet: o.outlet,
    kind: o.kind ?? null,
    language: o.language ?? null,
    state: o.state,
    reason: o.reason ?? null,
    oldestItemTime: o.oldestItemTime ?? null,
    counts: {
      collected: c.collected ?? null,
      clean: c.clean ?? null,
    },
  };
}

function sanitizeCheckedItem(entry) {
  if (!ALLOWED_CHECKS.has(entry?.check)) return null;
  const it = entry.item;
  if (!it?.itemId || !it?.headline || !it?.link) return null;
  return {
    item: {
      itemId: it.itemId,
      country: it.country,
      outlet: it.outlet,
      kind: it.kind ?? null,
      language: it.language ?? null,
      headline: it.headline,
      link: it.link,
      time: it.time ?? null,
      timeSource: it.timeSource ?? null,
      undated: Boolean(it.undated),
    },
    check: entry.check,
    translation: typeof entry.translation === 'string' && entry.translation.trim() ? entry.translation.trim() : null,
  };
}

function buildPublicStepView({ runAt, story, internationalSources, outlets, items, earlierReads = [], note = null }) {
  const cleanItems = [];
  const seen = new Set();
  for (const entry of items || []) {
    const clean = sanitizeCheckedItem(entry);
    if (!clean || seen.has(clean.item.itemId)) continue;
    seen.add(clean.item.itemId);
    cleanItems.push({ ...clean, readAt: entry.readAt ?? runAt });
  }
  const cleanEarlier = (earlierReads || [])
    .filter((r) => r?.runAt && Array.isArray(r?.internationalSources) && Array.isArray(r?.outlets) && r.outlets.length > 0)
    .map((r) => ({
      runAt: r.runAt,
      storyTitle: r.storyTitle ?? null,
      internationalSources: r.internationalSources.map(sanitizeSource),
      outlets: [...new Set(r.outlets)],
      ...(Array.isArray(r.itemIds) ? { itemIds: [...new Set(r.itemIds)] } : {}),
    }));

  return {
    schemaVersion: 1,
    runAt,
    story: {
      storyId: story.storyId,
      eventId: story.eventId,
      title: story.title,
      countries: Array.isArray(story.countries) ? story.countries : [],
      time: story.time ?? null,
    },
    internationalSources: (internationalSources || []).map(sanitizeSource),
    ...(cleanEarlier.length ? { earlierReads: cleanEarlier } : {}),
    outlets: (outlets || []).map((o) => ({ ...sanitizeOutlet(o), readAt: o.readAt ?? runAt })),
    items: cleanItems,
    ...(typeof note === 'string' && note.trim() ? { note: note.trim() } : {}),
  };
}

function mergeStepRuns(previousDoc, currentDoc) {
  if (!previousDoc) return buildPublicStepView(currentDoc);
  if (previousDoc.story?.storyId !== currentDoc.story?.storyId || previousDoc.story?.eventId !== currentDoc.story?.eventId) {
    throw new Error('mergeStepRuns: storyId and eventId must match');
  }
  // Arrival order can differ from collection order. The newest run describes the
  // step, while each retained item points to the source list it was checked with.
  const runs = [previousDoc, currentDoc].map(buildPublicStepView)
    .sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt));
  const latest = runs[1];
  const seen = new Set();
  const items = runs.flatMap((r) => r.items)
    .sort((a, b) => Date.parse(a.readAt) - Date.parse(b.readAt))
    .filter(({ item }) => {
      if (seen.has(item.itemId)) return false;
      seen.add(item.itemId);
      return true;
    });

  const snapshots = new Map();
  for (const run of runs) {
    for (const read of run.earlierReads || []) snapshots.set(read.runAt, read);
    snapshots.set(run.runAt, {
      runAt: run.runAt,
      storyTitle: run.story.title,
      internationalSources: run.internationalSources,
    });
  }
  const earlierReads = [];
  for (const snapshot of snapshots.values()) {
    if (snapshot.runAt === latest.runAt) continue;
    const matched = items.filter((entry) => entry.readAt === snapshot.runAt);
    if (!matched.length) {
      // Legacy snapshots have only outlet names. Do not invent item associations.
      if (!snapshot.itemIds && snapshot.outlets) earlierReads.push(snapshot);
      continue;
    }
    earlierReads.push({
      ...snapshot,
      itemIds: matched.map(({ item }) => item.itemId),
      outlets: [...new Set(matched.map(({ item }) => item.outlet))],
    });
  }
  earlierReads.sort((a, b) => Date.parse(a.runAt) - Date.parse(b.runAt));

  // Only the latest run owns the current ledger. A retired outlet is known
  // from its last kept item, not from unrelated later attempts to read it.
  const outletKey = (o) => o.country + ':' + o.outlet;
  const current = latest.outlets.filter((o) => o.readAt === latest.runAt);
  const listed = new Set(current.map(outletKey));
  const outlets = [...current];
  for (const { item, readAt } of [...items].reverse()) {
    const key = outletKey(item);
    if (listed.has(key)) continue;
    listed.add(key);
    outlets.push({ ...sanitizeOutlet({ ...item, state: 'matched' }), readAt });
  }
  return buildPublicStepView({
    ...latest, items, earlierReads, outlets,
  });
}

module.exports = {
  ALLOWED_CHECKS,
  sanitizeCheckedItem,
  buildPublicStepView,
  mergeStepRuns,
};
