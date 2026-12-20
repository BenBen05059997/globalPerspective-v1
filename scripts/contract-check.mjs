#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = path.dirname(fileURLToPath(import.meta.url));
const FE = path.join(__dir, '../global-perspectives-starter/frontend');
const { z } = await import(path.join(FE, 'node_modules/zod/index.js'));

const EP = process.env.PROXY_ENDPOINT
  || 'https://ba4q3fnwq6.execute-api.ap-northeast-1.amazonaws.com/default/proxy';

async function call(action, payload = {}) {
  const res = await fetch(EP, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, payload }),
  });
  let body;
  try { body = await res.json(); } catch { body = null; }
  if (body && typeof body === 'object' && 'statusCode' in body && 'body' in body) {
    try { body = typeof body.body === 'string' ? JSON.parse(body.body) : body.body; } catch { /* keep */ }
  }
  return body;
}

const sourceShape = z.object({
  url: z.string(),
  title: z.string(),
  source: z.string(),
});

const SCHEMAS = {
  topics: z.object({
    success: z.literal(true),
    data: z.object({
      topics: z.array(z.object({
        regions: z.array(z.string()),
        sources: z.array(sourceShape).min(1),
      })).min(1),
    }),
  }),

  daily_brief: z.object({
    success: z.literal(true),
    data: z.union([
      z.null(),
      z.object({
        risingThread: z.object({ threadId: z.string().optional() }).passthrough().optional(),
      }).passthrough(),
    ]),
  }),

  narrative_thread: z.object({
    success: z.literal(true),
    threadId: z.string(),
    data: z.array(z.object({
      topicId: z.string(),
      threadId: z.string(),
      sources: z.array(z.object({}).passthrough()),
    })).min(1),
  }),

  thread_analysis: z.object({
    success: z.literal(true),
    data: z.record(z.string(), z.object({ riskScore: z.number() }).passthrough()),
  }),

  country_intelligence: z.object({
    success: z.literal(true),
    data: z.record(z.string(), z.object({
      riskScore: z.number(),
      riskLevel: z.string(),
    }).passthrough()),
  }),

  prediction: z.object({
    success: z.literal(true),
    data: z.object({ content: z.string() }).passthrough(),
  }).superRefine((val, ctx) => {
    let parsed;
    try { parsed = JSON.parse(val.data.content); } catch { return; }
    const scenarios = parsed?.scenarios;
    if (!Array.isArray(scenarios)) return;
    scenarios.forEach((s, i) => {
      if (!Array.isArray(s?.triggers)) return;
      s.triggers.forEach((t, j) => {
        const renderable = typeof t === 'string'
          || (t && typeof t === 'object' && !Array.isArray(t) && typeof t.text === 'string');
        if (!renderable) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['data.content', 'scenarios', i, 'triggers', j],
            message: `trigger is not renderable (expected string or {text,...}, got ${t === null ? 'null' : Array.isArray(t) ? 'array' : typeof t}) — PredictionDisplay would crash with React #31`,
          });
        }
      });
    });
  }),
};

(async () => {
  console.log('\nContract-drift check (class 4) against');
  console.log(`  ${EP}`);
  console.log('='.repeat(72));

  let topicId = '';
  let tid = '';
  try {
    const t = await call('topics', {});
    const first = t?.data?.topics?.[0];
    topicId = first?.topicId || first?.id || '';
    tid = (t?.data?.topics || []).find((x) => x?.threadId)?.threadId || '';
  } catch { /* ignore */ }

  const PAYLOADS = {
    topics: {},
    daily_brief: {},
    narrative_thread: { threadId: tid },
    thread_analysis: { threadIds: [tid] },
    country_intelligence: { countryNames: ['United States'] },
    prediction: { topicId },
  };

  let failed = 0;
  for (const [action, schema] of Object.entries(SCHEMAS)) {
    if ((action === 'narrative_thread' || action === 'thread_analysis') && !tid) {
      console.log(`  ?  ${action} — skipped (no threadId available to probe)`);
      continue;
    }
    if (action === 'prediction' && !topicId) {
      console.log(`  ?  ${action} — skipped (no topicId available to probe)`);
      continue;
    }
    let resp;
    try {
      resp = await call(action, PAYLOADS[action]);
    } catch (e) {
      failed++;
      console.log(`  X  ${action} — request failed: ${(e.message || '').slice(0, 80)}`);
      continue;
    }
    const r = schema.safeParse(resp);
    if (r.success) {
      console.log(`  ok ${action}`);
    } else {
      failed++;
      console.log(`  X  ${action} — schema mismatch (frontend reads a field that drifted):`);
      for (const issue of r.error.issues.slice(0, 6)) {
        console.log(`        ${issue.path.join('.') || '(root)'}: ${issue.message}`);
      }
    }
  }

  console.log('='.repeat(72));
  if (failed) {
    console.log(`\nFAIL: ${failed} action(s) drifted from the contract the frontend expects.`);
    console.log(`Align the frontend reader to the live shape — never coerce undefined.\n`);
    process.exit(1);
  }
  console.log('\nPASS: all probed actions match the fields the frontend depends on.\n');
  process.exit(0);
})();
