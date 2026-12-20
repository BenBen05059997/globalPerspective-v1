import { useEffect, useState } from 'react';
import { loadBriefsIndex } from '@/shared/api/briefViews.js';

export function useWeeklyEditionKeys() {
  const [keys, setKeys] = useState(null);
  useEffect(() => {
    let live = true;
    loadBriefsIndex().then((index) => { if (live) setKeys(index ? index.weekly.map((w) => w.weekOf) : null); });
    return () => { live = false; };
  }, []);
  return keys;
}
