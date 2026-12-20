const sourceCountOf = (t) => (Array.isArray(t && t.sources) ? t.sources.length : 0);

export function ledeMeta({ topicCount = 0, countryCount = 0, threadCount = 0 }) {
  const parts = [`${topicCount} ${topicCount === 1 ? 'story' : 'stories'}`];
  if (countryCount) parts.push(`${countryCount} ${countryCount === 1 ? 'country' : 'countries'} involved`);
  if (threadCount) parts.push(`${threadCount} ${threadCount === 1 ? 'story' : 'stories'} with news today`);
  return parts;
}

export function composeTopicsLede({ topics = [] } = {}) {
  const list = Array.isArray(topics) ? topics.filter((t) => t && t.title) : [];

  if (list.length === 0) {
    return {
      empty: true,
      lede: null,
      topicCount: 0,
      countryCount: 0,
      threadCount: 0,
      text: 'No stories loaded yet.',
    };
  }

  const countries = new Set();
  const threads = new Set();
  for (const t of list) {
    for (const r of Array.isArray(t.regions) ? t.regions : []) {
      if (r && typeof r === 'string') countries.add(r.trim());
    }
    if (t.threadId) threads.add(t.threadId);
  }

  const score = (t) => (t.urgency === 'high' ? 400 : 0)
    + (t.x_trending ? 200 : 0)
    + Math.min(sourceCountOf(t), 99);

  let best = null;
  let bestScore = -1;
  for (const t of list) {
    const s = score(t);
    if (s > bestScore) { best = t; bestScore = s; }
  }

  const srcN = sourceCountOf(best);
  let reason = null;
  if (best.urgency === 'high') reason = 'urgent';
  else if (best.x_trending) reason = 'trending';
  else if (srcN > 0) reason = `${srcN} source${srcN !== 1 ? 's' : ''}`;

  const lede = {
    title: best.title,
    threadId: best.threadId || null,
    category: best.category || null,
    country: best.primaryCountry || (Array.isArray(best.regions) ? best.regions[0] : null) || null,
    reason,
  };

  const topicCount = list.length;
  const countryCount = countries.size;
  const threadCount = threads.size;

  const text = `Today's lead story: ${lede.title}. ${ledeMeta({ topicCount, countryCount, threadCount }).join(', ')}.`;

  return { empty: false, lede, topicCount, countryCount, threadCount, text };
}

export default composeTopicsLede;
