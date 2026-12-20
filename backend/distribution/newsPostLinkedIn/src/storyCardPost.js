'use strict';

const { storyCardData } = require('./storyCardData');
const { planMap, renderStoryCardPng } = require('./storyCardImage');

const ID = /^[A-Za-z0-9_-]{1,120}$/;
const V = 'record/views';

function siteDataReader(siteUrl, { fetchFn = fetch, timeoutMs = 8000 } = {}) {
  const base = new URL('data/', siteUrl).href;
  return async (path) => {
    const res = await fetchFn(base + path, { method: 'GET', signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${res.status} ${path}`);
    return res.json();
  };
}

async function storyCardFor(threadId, { get, today }) {
  if (!ID.test(threadId || '')) return null;
  let story = await get(`${V}/stories/${threadId}.json`);
  if (story?.aliasOf && ID.test(story.aliasOf)) story = await get(`${V}/stories/${story.aliasOf}.json`);
  if (!story) return null;
  const ids = [...new Set([story.threadId, ...(story.merges || []).map((m) => m.from)].filter((i) => ID.test(i || '')))];
  const [world, forecastView, ...linkViews] = await Promise.all([
    get('world/latest.json').catch(() => null),
    get(`${V}/forecasts/${story.threadId}.json`),
    ...ids.map((i) => get(`${V}/links/${i}.json`)),
  ]);
  const base = { story, linkViews, forecastView, situations: world?.situations, today };
  const probe = storyCardData(base);
  if (!probe.link) return probe;
  const otherStory = ID.test(probe.link.otherId || '') ? await get(`${V}/stories/${probe.link.otherId}.json`) : null;
  const data = storyCardData({ ...base, otherStory });
  if (planMap(data).placeNames.length) return data;
  const { linkPlaces, ...rest } = data; // eslint-disable-line no-unused-vars
  return { ...rest, link: null };
}

async function storyCard(threadId, { siteUrl, headline, fetchFn, now = new Date() } = {}) {
  const data = await storyCardFor(threadId, { get: siteDataReader(siteUrl, { fetchFn }), today: now.toISOString().slice(0, 10) });
  return data ? { ...data, headline: headline || data.headline } : null;
}

const cardPng = (data) => renderStoryCardPng(data);

module.exports = { siteDataReader, storyCardFor, storyCard, cardPng };
