import { useEffect, useState } from 'react';
import { loadViewsFresh } from '@/shared/api/viewsFresh.js';

export function useRecordFactsThrough() {
  const [day, setDay] = useState(undefined);
  useEffect(() => {
    let live = true;
    loadViewsFresh().then(({ manifest }) => { if (live) setDay(String(manifest?.factsThrough || '').slice(0, 10)); }, () => { if (live) setDay(''); });
    return () => { live = false; };
  }, []);
  return day;
}
