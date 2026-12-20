const place = ({ name, n }) => ({ name, n });

export function viewHasLinks(view) {
  return Boolean(view && view.threadId && Array.isArray(view.judgedLinks) && view.web && Array.isArray(view.web.backbone));
}

export function indexFromView(view, targets = null) {
  if (!viewHasLinks(view)) return null;
  const id = view.threadId;
  const w = view.web;
  const webs = Array.isArray(w.analysedIn) ? w.analysedIn : [];
  const otherPlaces = w.otherPlaces || {};
  const threads = {
    [id]: { state: w.state, places: (w.places || []).map(place), analysedIn: webs.map(({ country, generatedAt }) => ({ country, generatedAt })) },
  };
  const other = (otherId, title) => { threads[otherId] = { ...(threads[otherId] || {}), title, places: (otherPlaces[otherId] || []).map(place) }; };
  const links = view.judgedLinks.map((l) => {
    other(l.otherThreadId, l.otherTitle);
    return { from: l.from, to: l.to, confidence: l.confidence, lagDays: l.lagDays, mechanism: l.mechanism, cited: l.cited, country: l.country, generatedAt: l.generatedAt };
  });
  const shared = w.backbone.map((b) => {
    other(b.otherThreadId, b.otherTitle);
    return { a: id, b: b.otherThreadId, actors: b.actors, weight: b.weight, country: b.country, generatedAt: b.generatedAt };
  });
  const newest = webs.map((a) => a.generatedAt).filter(Boolean).sort().pop() || null;
  return {
    generatedAt: newest,
    targets: targets || undefined,
    websUsed: webs.map(({ country, generatedAt, nodes }) => ({ country, generatedAt, nodes })),
    links, shared, threads,
  };
}

export const needsTargets = (view) => view?.web?.state === 'country_not_analysed';
