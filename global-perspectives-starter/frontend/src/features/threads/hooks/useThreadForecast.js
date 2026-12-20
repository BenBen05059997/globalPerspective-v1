import { useState, useEffect } from 'react';
import { recordForecast } from '@/shared/api/forecastViews.js';

export function useThreadForecast(topicIds, threadId) {
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);

  const whole = topicIds === null;
  const key = whole ? '*' : Array.isArray(topicIds) ? topicIds.filter(Boolean).join(',') : '';

  useEffect(() => {
    if (!key || !threadId) { setSnapshot(null); setLoading(false); return; }
    let live = true;
    setLoading(true);
    recordForecast(threadId, key === '*' ? null : key.split(','))
      .then((r) => { if (live) setSnapshot(r.snapshot || null); })
      .catch(() => { if (live) setSnapshot(null); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [key, threadId]);

  return { snapshot, loading };
}
