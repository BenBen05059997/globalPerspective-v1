import { useEffect, useMemo } from 'react';
import { useDailyBrief, MAX_LOOKBACK_DAYS } from '@/shared/hooks/useDailyBrief.js';
import { pausedSince } from '@/shared/lib/freshness.js';
import { reportAnalysisAt, useNewestAnalysisAt, newestOf } from '@/shared/lib/analysisFreshness.js';

export function usePausedSince() {
  const { brief, loading, error } = useDailyBrief();
  useEffect(() => { reportAnalysisAt('daily_brief', brief?.generatedAt); }, [brief]);
  const reportedNewest = useNewestAnalysisAt();
  const newestAt = useMemo(() => newestOf([reportedNewest, brief?.generatedAt]), [reportedNewest, brief]);
  const paused = useMemo(() => pausedSince({
    newestAnalysisAt: newestAt,
    searched: !loading && !error,
    lookbackDays: MAX_LOOKBACK_DAYS,
  }), [newestAt, loading, error]);
  return { paused, newestAt };
}
