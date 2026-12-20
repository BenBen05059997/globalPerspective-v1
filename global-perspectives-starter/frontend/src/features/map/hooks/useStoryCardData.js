import { useEffect, useState } from 'react';
import { contentService } from '@/shared/data/contentService.js';
import { fetchStoryAnalysis } from '@/shared/api/storyAnalysis.js';
import { reportFetchError } from '@/shared/api/errorSink.js';

const REAL_FAILURE_RE = /Proxy HTTP 5\d\d|network ?error|failed to fetch|ECONNRESET|ETIMEDOUT|NetworkError/i;

const EMPTY = { loading: false, summary: null, analysis: null, summaryError: false, analysisError: false, fetchError: false };

export function useStoryCardData(topic) {
  const topicId = topic?.topicId || null;
  const threadId = topic?.threadId || null;

  const [state, setState] = useState(() => (topicId || threadId ? { ...EMPTY, loading: true } : EMPTY));

  useEffect(() => {
    let cancelled = false;
    if (!topicId && !threadId) {
      setState(EMPTY);
      return undefined;
    }
    setState({ ...EMPTY, loading: true });

    (async () => {
      let summary = null;
      let analysis = null;
      let summaryError = false;
      let analysisError = false;

      if (topicId) {
        try {
          const data = await contentService.getTopicSummary(topicId);
          if (data?.content) summary = { content: data.content, generatedAt: data.generatedAt || null };
        } catch (err) {
          if (REAL_FAILURE_RE.test(err?.message || '')) {
            summaryError = true;
            reportFetchError('story-card-summary', err);
          }
        }
      }

      if (threadId) {
        try {
          analysis = await fetchStoryAnalysis(threadId);
        } catch (err) {
          analysisError = true;
          reportFetchError('story-card-analysis', err);
        }
      }

      if (!cancelled) {
        setState({ loading: false, summary, analysis, summaryError, analysisError, fetchError: summaryError || analysisError });
      }
    })();

    return () => { cancelled = true; };
  }, [topicId, threadId]);

  return state;
}
