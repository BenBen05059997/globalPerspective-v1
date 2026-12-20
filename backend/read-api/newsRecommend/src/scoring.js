'use strict';

const WEIGHTS = Object.freeze({
  category: 3,
  country: 3,
  recency: 2,
  popularity: 1,
});

const HALF_LIFE_DAYS = 2;
const DAY_MS = 86400000;

function norm(s) {
  return typeof s === 'string' ? s.trim().toLowerCase() : '';
}

function sourceCount(topic) {
  if (Array.isArray(topic.sources)) return topic.sources.length;
  if (Number.isFinite(topic.sourceCount)) return topic.sourceCount;
  return 0;
}

function buildInterestProfile(savedItems, threadTagIndex = {}) {
  const profile = { categories: {}, countries: {}, threads: [] };
  if (!Array.isArray(savedItems)) return profile;

  const bump = (bag, key, by = 1) => {
    const k = norm(key);
    if (!k) return;
    bag[k] = (bag[k] || 0) + by;
  };

  for (const item of savedItems) {
    if (!item || typeof item !== 'object') continue;
    const { itemType, itemId, metadata } = item;

    if (itemType === 'thread' && itemId) {
      if (!profile.threads.includes(itemId)) profile.threads.push(itemId);
      const tags = threadTagIndex[itemId] || {};
      if (tags.category) bump(profile.categories, tags.category);
      for (const r of tags.regions || []) bump(profile.countries, r);
      if (metadata && typeof metadata === 'object') {
        if (metadata.category) bump(profile.categories, metadata.category);
        for (const r of metadata.regions || []) bump(profile.countries, r);
      }
    } else if (itemType === 'country' && itemId) {
      bump(profile.countries, itemId, 2);
    }
  }
  return profile;
}

function categoryOverlap(topic, profile) {
  return profile.categories[norm(topic.category)] || 0;
}

function regionOverlap(topic, profile) {
  let hits = 0;
  for (const r of topic.regions || []) hits += profile.countries[norm(r)] || 0;
  return hits;
}

function recencyDecay(topic, now = Date.now()) {
  const ts = Date.parse(topic.archivedAt || topic.publishedAt || topic.updatedAt || '');
  if (!Number.isFinite(ts)) return 0.5;
  const ageDays = Math.max(0, (now - ts) / DAY_MS);
  return Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
}

function popularity(topic) {
  const n = sourceCount(topic);
  return n <= 0 ? 0 : Math.min(1, Math.log10(1 + n) / Math.log10(11));
}

function scoreItem(topic, profile, now = Date.now(), w = WEIGHTS) {
  return (
    w.category * categoryOverlap(topic, profile) +
    w.country * regionOverlap(topic, profile) +
    w.recency * recencyDecay(topic, now) +
    w.popularity * popularity(topic)
  );
}

function isColdStart(profile) {
  return (
    !profile ||
    (profile.threads.length === 0 &&
      Object.keys(profile.categories).length === 0 &&
      Object.keys(profile.countries).length === 0)
  );
}

function rankRecommendations(topics, profile, opts = {}) {
  const { limit = 8, now = Date.now() } = opts;
  const cold = isColdStart(profile);
  const savedThreads = new Set((profile && profile.threads) || []);

  const ranked = (topics || [])
    .filter((t) => t && t.topicId && !savedThreads.has(t.threadId))
    .map((topic) => ({ topic, score: scoreItem(topic, profile || {}, now), personalized: !cold }))
    .sort((a, b) => b.score - a.score);

  return ranked.slice(0, limit);
}

module.exports = {
  WEIGHTS,
  HALF_LIFE_DAYS,
  buildInterestProfile,
  scoreItem,
  isColdStart,
  rankRecommendations,
  _internals: { categoryOverlap, regionOverlap, recencyDecay, popularity, sourceCount },
};
