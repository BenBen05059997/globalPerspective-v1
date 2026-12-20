import { isCalendarDate } from '@/shared/lib/dateUtils.js';

export function dateKeyOrNull(value) {
  return isCalendarDate(value) ? value : null;
}
