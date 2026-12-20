import { freshnessState, COUNTRY_OLDER_AFTER_DAYS } from '@/shared/lib/freshness.js';

export function briefingAge(intel, now = Date.now()) {
  if (!intel?.generatedAt) return 'plain';
  const ageDays = (now - new Date(intel.generatedAt).getTime()) / 86400000;
  return freshnessState(ageDays, COUNTRY_OLDER_AFTER_DAYS);
}
