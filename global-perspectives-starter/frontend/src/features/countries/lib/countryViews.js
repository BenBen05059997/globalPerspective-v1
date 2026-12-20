import { fetchRecordView, makeRecordViews } from '@/shared/api/recordViews.js';

export function once(inFlight, key, run) {
  if (inFlight.has(key)) return inFlight.get(key);
  const p = Promise.resolve().then(run).finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

const files = new Map();
export const countryViews = makeRecordViews((path) => once(files, path, () => fetchRecordView(path)));
