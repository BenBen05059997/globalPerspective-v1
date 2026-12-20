export function createContextBuilder({ fetchers, assembly, helpers, onError = () => {} }) {
  const { assembleContext, buildStorySources, pickText, clip, MAX_NEWS_PER_STORY } = assembly;
  const { safeWhy, safeTriggerEvent, dropRedatedRepeats } = helpers;
  const MAX_NEWS = MAX_NEWS_PER_STORY;
  const fetchSummaryCache = fetchers.summary;
  const fetchPredictionCache = fetchers.prediction;
  const fetchTraceCauseCache = fetchers.traceCause;
  const fetchNarrativeThread = fetchers.narrativeThread;
  const fetchThreadAnalyses = fetchers.threadAnalyses;
  const fetchRecordForecast = fetchers.forecastFromRecord;
  const reportFetchError = onError;

  async function snapshotFor(threadId, topicIds) {
    if (typeof fetchRecordForecast !== 'function') return { success: false, snapshot: null };
    try {
      const r = await fetchRecordForecast(threadId, topicIds);
      return r && r.answered ? { success: true, snapshot: r.snapshot } : { success: false, snapshot: null };
    } catch (err) {
      reportFetchError('analysis-studio-forecast-view', err);
      return { success: false, snapshot: null };
    }
  }

  function newsFromThreadEntries(entries) {
    const deduped = dropRedatedRepeats(Array.isArray(entries) ? entries : []);
    const items = [];
    for (const entry of deduped) {
      const date = entry?.archivedAt ? entry.archivedAt.slice(0, 10) : null;
      for (const s of Array.isArray(entry?.sources) ? entry.sources : []) {
        if (!s) continue;
        items.push({ title: s.title || entry.topicId || null, outlet: s.source || null, date, snippet: s.snippet || null, url: s.url || null });
      }
    }
    items.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return items.slice(0, MAX_NEWS);
  }

  function analysisTextFromRecord(rec) {
    if (!rec) return '';
    const parts = [];
    if (rec.trajectory) parts.push(`Trajectory: ${rec.trajectory}`);
    if (rec.rootCauseChain) parts.push(`Cause chain: ${Array.isArray(rec.rootCauseChain) ? rec.rootCauseChain.join(' → ') : rec.rootCauseChain}`);
    if (rec.storyArc) parts.push(`Story arc: ${rec.storyArc}`);
    if (Array.isArray(rec.watchQuestions) && rec.watchQuestions.length) parts.push(`Watch: ${rec.watchQuestions.slice(0, 3).join(' | ')}`);
    return parts.join('\n');
  }

  function driftTextFromNote(note) {
    if (!note) return '';
    const level = note.changeLevel ? `${note.changeLevel.from} → ${note.changeLevel.to}` : null;
    const parts = [];
    if (level) parts.push(`Risk level ${level}`);
    const trig = safeTriggerEvent(note);
    if (trig?.title) parts.push(`Trigger: ${trig.title} (${trig.date || 'undated'})`);
    if (safeWhy(note)) parts.push(safeWhy(note));
    return parts.join(' — ');
  }

  function toPercent(p) {
    if (typeof p !== 'number' || Number.isNaN(p)) return null;
    return p <= 1 ? Math.round(p * 1000) / 10 : Math.round(p * 10) / 10;
  }

  function forecastTextFromSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.scenarios) || !snapshot.scenarios.length) return '';
    return snapshot.scenarios.map((s) => {
      const pct = toPercent(s.probability);
      const p = pct != null ? ` (${pct}%)` : '';
      const triggers = (s.triggers || []).slice(0, 3).map((t) => `${t.text} by ${t.deadline}${t.verdict ? ` [${t.verdict}]` : ''}`).join('; ');
      return `${s.label}${p}${triggers ? ` — ${triggers}` : ''}`;
    }).join('\n');
  }

  async function fetchStoryMaterial(t) {
    const threadId = t.threadId || null;
    if (!threadId) {
      const [s, p, c] = await Promise.allSettled([
        fetchSummaryCache(t.topicId),
        fetchPredictionCache(t.topicId),
        fetchTraceCauseCache(t.topicId),
      ]);
      const summary = clip(pickText(s.status === 'fulfilled' ? s.value : null));
      const prediction = clip(pickText(p.status === 'fulfilled' ? p.value : null));
      const trace = clip(pickText(c.status === 'fulfilled' ? c.value : null));
      const analysisText = [summary && `Summary: ${summary}`, prediction && `Prediction: ${prediction}`, trace && `Background: ${trace}`]
        .filter(Boolean).join('\n');
      const news = (Array.isArray(t.sources) ? t.sources : []).slice(0, MAX_NEWS)
        .map((src) => ({ title: t.title, outlet: null, date: null, snippet: null, url: src?.url || null }))
        .filter((n) => n.url);
      return {
        analysis: analysisText ? { text: analysisText, generatedAt: null } : null,
        forecast: null,
        drift: null,
        news,
      };
    }

    const [threadRes, analysesRes, snapshotRes] = await Promise.allSettled([
      fetchNarrativeThread(threadId),
      fetchThreadAnalyses([threadId]),
      snapshotFor(threadId, [t.topicId].filter(Boolean)),
    ]);

    let news = [];
    if (threadRes.status === 'fulfilled') {
      news = newsFromThreadEntries(threadRes.value?.data);
    } else {
      reportFetchError('analysis-studio-narrative-thread', threadRes.reason);
    }

    let analysis = null;
    let drift = null;
    let extraTopicIds = [];
    if (analysesRes.status === 'fulfilled') {
      const rec = analysesRes.value?.data?.[threadId];
      if (rec) {
        const text = analysisTextFromRecord(rec);
        if (text) analysis = { text, generatedAt: rec.generatedAt || null };
        if (rec.driftNote) {
          const dtext = driftTextFromNote(rec.driftNote);
          if (dtext) drift = { text: dtext, generatedAt: rec.driftNote.asOf || null };
        }
        extraTopicIds = (rec.entryShortTitles || []).map((e) => e.topicId).filter(Boolean);
      }
    } else {
      reportFetchError('analysis-studio-thread-analysis', analysesRes.reason);
    }

    let forecast = null;
    let snapshotOutcome = snapshotRes;
    if (extraTopicIds.length > 0) {
      const tried = new Set([t.topicId].filter(Boolean));
      if (extraTopicIds.some((id) => !tried.has(id))) {
        snapshotOutcome = await Promise.allSettled([
          snapshotFor(threadId, [...tried, ...extraTopicIds]),
        ]).then((r) => r[0]);
      }
    }
    if (snapshotOutcome.status === 'fulfilled') {
      const snap = snapshotOutcome.value?.snapshot;
      if (snap) {
        const text = forecastTextFromSnapshot(snap);
        if (text) forecast = { text, generatedAt: snap.generatedAt || null };
      }
    } else {
      reportFetchError('analysis-studio-prediction-snapshot', snapshotOutcome.reason);
    }

    return { analysis, forecast, drift, news };
  }

  return async function buildAnalysisContext(selectedTopics) {
    const stories = await Promise.all(
      (selectedTopics || []).map(async (t) => {
        const material = await fetchStoryMaterial(t);
        const { sources, richness, counts, truncated } = buildStorySources(material);
        return { topic: t, sources, richness, counts, truncated };
      })
    );
    const assembled = assembleContext(stories);
    let n = 0;
    const sourcesFull = [];
    for (const story of stories) {
      for (const s of story.sources || []) {
        n += 1;
        sourcesFull.push({ n, kind: s.kind, date: s.date || null, label: s.label || null, storyTitle: story.topic?.title || null, url: s.url || null, text: s.text });
      }
    }
    return { ...assembled, sources: sourcesFull };
  };
}
