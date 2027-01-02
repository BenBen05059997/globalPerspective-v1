'use strict';

const { prefilterItem } = require('./prefilter');
const { verifyItem, DEFAULT_MODEL } = require('./verifier');
const { translateHeadline } = require('./translator');
const { buildPublicStepView, mergeStepRuns } = require('./merge');
const { localKey, validLocalStep } = require('./_shared/localStep');
const { chat: defaultChat } = require('./_shared/llm');

function validateDecisions(story, items) {
  const ids = new Set();
  for (const { item, decision } of items) {
    const itemId = item?.itemId;
    if (typeof itemId !== 'string' || !itemId.trim() || ids.has(itemId)) throw new Error('Missing or duplicate local itemId');
    ids.add(itemId);
    const pairId = `${story.storyId}:${story.eventId}:${itemId}`;
    if ((decision?.pairId !== undefined && decision.pairId !== pairId)
      || (decision?.storyId !== undefined && decision.storyId !== story.storyId)
      || (decision?.eventId !== undefined && decision.eventId !== story.eventId)
      || (decision?.itemId !== undefined && decision.itemId !== itemId)) {
      throw new Error('Local decision does not match story, event and item');
    }
  }
}

async function processHandoff(handoff, { previous = null, chat = defaultChat, model = process.env.GROK_MODEL || DEFAULT_MODEL, now = () => new Date().toISOString() } = {}) {
  const story = handoff.story;
  const key = localKey(story);
  const runAt = handoff.runAt;
  if (previous != null && !validLocalStep(previous, key)) throw new Error('Invalid previous local step');
  const header = buildPublicStepView({ runAt, story, internationalSources: handoff.internationalSources, outlets: handoff.outlets });
  if (!validLocalStep(header, key)) throw new Error('Invalid local step header');
  validateDecisions(story, handoff.items || []);
  // A retry of a recorded run must agree with its immutable decision log.
  // The key includes the event, so a different update still gets a fresh check.
  if (previous && (previous.runAt === runAt || previous.earlierReads?.some(read => read.runAt === runAt))) {
    return { view: previous, audit: [], runAt };
  }
  const { internationalSources } = header;
  const kept = [];
  const audit = [];

  for (const entry of handoff.items || []) {
    const pre = prefilterItem(entry);
    const item = entry.item || {};
    if (!pre.pass) {
      audit.push({
        at: now(),
        storyId: story.storyId,
        eventId: story.eventId,
        itemId: item.itemId || null,
        outlet: item.outlet || null,
        stage: '7a',
        label: 'not_this_story',
        evidence: pre.reason,
      });
      continue;
    }

    const v = await verifyItem({ story, internationalSources, candidate: entry, chat, model });
    audit.push({
      at: now(),
      storyId: story.storyId,
      eventId: story.eventId,
      itemId: item.itemId || null,
      outlet: item.outlet || null,
      stage: '7b',
      label: v.label,
      evidence: v.evidence,
    });

    if (v.label !== 'same_step' && v.label !== 'related_reaction') continue;

    const tr = await translateHeadline({ item, chat, model });
    kept.push({
      item,
      check: v.label,
      translation: tr.translation,
    });
  }

  const currentDoc = buildPublicStepView({ ...header, items: kept });
  if (currentDoc.items.length !== kept.length || !validLocalStep(currentDoc, key)) throw new Error('Invalid checked local item');

  const merged = mergeStepRuns(previous, currentDoc);
  if (!validLocalStep(merged, key)) throw new Error('Invalid merged local step');
  return { view: merged, audit, runAt };
}

function makeHandler({ s3json, chat = defaultChat, now = () => new Date().toISOString(), model = process.env.GROK_MODEL || DEFAULT_MODEL, prefix = process.env.NOTES_PREFIX || 'record/' } = {}) {
  async function updateLocalManifest(key) {
    const manifestKey = `${prefix}inbox/local/manifest.json`;
    const prev = await s3json.getJson(manifestKey);
    const set = new Set(Array.isArray(prev?.keys) ? prev.keys : []);
    set.add(key);
    await s3json.putLatest(manifestKey, { schemaVersion: 1, updatedAt: now(), keys: [...set].sort() });
  }

  return async function handler(event = {}) {
    const dryRun = Boolean(event.dryRun);
    const handoffs = Array.isArray(event.handoffs) ? event.handoffs : event.handoff ? [event.handoff] : [];
    const results = [];

    for (const handoff of handoffs) {
      const storyId = handoff?.story?.storyId;
      const eventId = handoff?.story?.eventId;
      const relKey = localKey(handoff?.story);
      const inboxKey = `${prefix}inbox/local/${relKey}`;
      const previous = s3json ? await s3json.getJson(inboxKey) : null;
      const { view, audit, runAt } = await processHandoff(handoff, { previous, chat, model, now });

      if (!dryRun && s3json) {
        const day = runAt.slice(0, 10);
        if (audit.length) {
          const auditLines = audit.map((a) => ({
            decisionId: `${runAt}:${storyId}:${eventId}:${a.itemId}:${a.stage}`,
            runAt,
            ...a,
          }));
          await s3json.appendLines(`${prefix}notes/local_check/${day}.jsonl`, auditLines, { idKey: 'decisionId' });
        }
        await s3json.putLatest(inboxKey, view);
        await updateLocalManifest(relKey);
      }

      results.push({
        storyId,
        eventId,
        kept: view.items.length,
        audited: audit.length,
        inboxKey: dryRun ? null : inboxKey,
        view,
      });
    }

    return { dryRun, processed: results.length, results };
  };
}

module.exports = { processHandoff, makeHandler };
