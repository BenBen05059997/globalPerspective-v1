'use strict';

// The two Lambda packages ship _shared but no schema library or test dependencies.
// Keep the public allowlist in sync with newsStoryRecord/schema/views/local.schema.json.
const text = (x) => typeof x === 'string' && x.trim().length > 0;
const nullable = (test) => (x) => x === null || test(x);
const stringOrNull = nullable((x) => typeof x === 'string');
const arrayOf = (test) => (xs) => Array.isArray(xs) && xs.every(test);
const oneOf = (...values) => (x) => values.includes(x);
const count = nullable((x) => Number.isInteger(x) && x >= 0);
const country = (x) => text(x) && /^[A-Z]{3}$/.test(x);
const id = (x) => text(x) && /^[A-Za-z0-9_-]+$/.test(x);
const kind = oneOf('state', 'party', 'private', 'public', 'independent', 'exile', null);
const iso = (x) => text(x) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(x) && Number.isFinite(Date.parse(x));
const date = nullable((x) => iso(x) || (text(x) && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x))));
const url = (x) => text(x) && /^https?:\/\//i.test(x) && URL.canParse(x);

function shape(required, optional = {}) {
  const allowed = { ...required, ...optional };
  return (x) => x !== null && typeof x === 'object' && !Array.isArray(x)
    && Object.keys(required).every((key) => Object.hasOwn(x, key))
    && Object.keys(x).every((key) => Object.hasOwn(allowed, key) && allowed[key](x[key]));
}

const sources = arrayOf(shape({
  outlet: stringOrNull, title: stringOrNull, url: nullable(url),
}, { publishedAt: date }));
const outlet = shape({
  country, outlet: text, kind, language: stringOrNull,
  state: oneOf('matched', 'nothing found', 'could not be read', 'barred', 'no address'),
  reason: stringOrNull, oldestItemTime: date, counts: shape({ collected: count, clean: count }),
}, { readAt: iso });
const item = shape({
  itemId: text, country, outlet: text, kind, language: stringOrNull, headline: text, link: url, time: date,
  timeSource: oneOf('feed', 'sitemap', 'page', 'html', 'first-seen', null), undated: oneOf(true, false),
});
const checked = shape({
  item, check: oneOf('same_step', 'related_reaction'), translation: stringOrNull,
}, { readAt: iso });
const read = shape({
  runAt: iso, internationalSources: sources, outlets: arrayOf(text),
}, { storyTitle: stringOrNull, itemIds: arrayOf(text) });
const step = shape({
  schemaVersion: oneOf(1), runAt: iso,
  story: shape({ storyId: id, eventId: id, title: text, countries: arrayOf(country), time: date }),
  internationalSources: sources, outlets: arrayOf(outlet), items: arrayOf(checked),
}, { earlierReads: arrayOf(read), note: stringOrNull });

function localKey(story) {
  if (!id(story?.storyId) || !id(story?.eventId)) throw new Error('Invalid local storyId or eventId');
  return `${story.storyId}/${story.eventId}.json`;
}

function validLocalStep(doc, key) {
  return step(doc) && localKey(doc.story) === key;
}

module.exports = { localKey, validLocalStep };
