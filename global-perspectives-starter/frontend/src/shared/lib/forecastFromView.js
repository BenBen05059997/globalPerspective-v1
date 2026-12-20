const MAX_TOPICS = 25;

function parseBranchId(branchId) {
  const m = String(branchId || '').match(/^PRED#(.+)\/\d{4}-\d{2}-\d{2}\/(\d+)-(.+)$/);
  return m ? { topicId: m[1], scenario: Number(m[2]), id: `${m[2]}-${m[3]}` } : null;
}

function trigger(b, id) {
  const base = {
    id,
    text: b.trigger,
    deadline: b.due,
    verdict: null,
    confirmedBy: null,
    citation: null,
  };
  if (b.question === false) return { ...base, question: false };
  if (!(b.question === true && b.qid)) return base;
  const state = b.state || null;
  const verdict = state === 'yes' ? 'fired' : state === 'no' ? 'not_fired' : null;
  const ev = b.verdict?.evidence;
  const evidence = ev && typeof ev === 'object' ? ev : null;
  return {
    ...base,
    verdict,
    citation: verdict ? (evidence?.url || evidence?.title || null) : null,
    question: true,
    qid: b.qid,
    p: typeof b.p === 'number' ? b.p : null,
    source: b.resolutionSource || null,
    scoring: b.scoring ?? null,
    state,
    verdictUrl: evidence?.url || null,
    verdictQuote: evidence?.quote || null,
    voidReason: b.verdict?.voidReason || null,
  };
}

export function viewForecast(view, { topicIds } = {}) {
  const forks = Array.isArray(view?.forks) ? view.forks : [];
  const asked = [...new Set((topicIds || []).filter(Boolean))].slice(0, MAX_TOPICS);
  if (!asked.length || !forks.length) return null;
  if (Array.isArray(view.entries)) {
    const known = new Set(view.entries.map((e) => e.topicId).filter(Boolean));
    if (asked.some((t) => !known.has(t))) return null;
  }
  const want = new Set(asked);

  const newest = new Map();
  for (const f of forks) {
    const topic = parseBranchId(f.branches?.[0]?.branchId)?.topicId;
    if (!topic || !want.has(topic)) continue;
    if (!newest.has(topic) || String(f.drawnAt) > String(newest.get(topic).drawnAt)) newest.set(topic, f);
  }
  let fork = null;
  for (const f of newest.values()) {
    if (!f.branches.some((b) => b.qid)) continue;
    if (!fork || String(f.drawnAt) > String(fork.drawnAt)) fork = f;
  }
  if (!fork) return null;

  const scenarios = new Map();
  let topicId = null;
  for (const b of fork.branches) {
    const p = parseBranchId(b.branchId);
    if (!p) continue;
    topicId = topicId || p.topicId;
    if (!scenarios.has(p.scenario)) {
      scenarios.set(p.scenario, {
        label: b.text,
        probability: typeof b.scenarioP === 'number' ? b.scenarioP / 100 : null,
        triggers: [],
      });
    }
    if (b.due) scenarios.get(p.scenario).triggers.push(trigger(b, p.id));
  }
  const list = [...scenarios.entries()].sort((a, b) => a[0] - b[0]).map(([, s]) => s).filter((s) => s.triggers.length);
  if (!list.length) return null;
  return {
    topicId,
    threadId: view.threadId || null,
    title: null,
    generatedAt: fork.drawnAt,
    status: 'open',
    scenarios: list,
  };
}

export function topicIdsOfForks(view) {
  const ids = [];
  for (const f of Array.isArray(view?.forks) ? view.forks : []) {
    const t = parseBranchId(f.branches?.[0]?.branchId)?.topicId;
    if (t && !ids.includes(t)) ids.push(t);
  }
  return ids;
}

export function forecastOfThread(view) {
  return viewForecast(view, { topicIds: topicIdsOfForks(view) });
}

export function newestSnapshot(snapshots) {
  let best = null;
  for (const s of snapshots || []) if (s && (!best || String(s.generatedAt) > String(best.generatedAt))) best = s;
  return best;
}
