export const VOID_REASON_WORDS = {
  ambiguous_criterion: 'the question was ambiguous',
  source_unavailable: 'the source was unavailable',
  event_moot: 'the premise no longer applies',
  duplicate: 'duplicate of another branch',
  criterion_met_at_issue: 'already true when drawn',
  issued_before_method: 'recorded before scoring began',
  'record gap': 'a gap in our own record, not a finding about the world',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function dayMonth(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof iso === 'string' ? iso : '');
  const month = m ? MONTHS[Number(m[2]) - 1] : null;
  return month ? `${Number(m[3])} ${month}` : '';
}

const join = (head, day, sep = ' ') => (day ? `${head}${sep}${day}` : head);

export function branchStatus(branch) {
  const v = branch?.verdict;
  if (!v) {
    if (branch?.legacy) return { kind: 'legacy', text: 'recorded before scoring began', quote: null };
    return { kind: 'open', text: join('open', dayMonth(branch?.due), ' · due '), quote: null };
  }
  if (v.result === 'yes') {
    const ev = v.evidence && typeof v.evidence === 'object' ? v.evidence : null;
    const quote = typeof ev?.quote === 'string' && ev.quote.trim() ? ev.quote.trim() : null;
    return { kind: 'happened', text: join('happened', dayMonth(ev?.date) || dayMonth(v.at), ' · '), quote };
  }
  if (v.result === 'no') {
    return { kind: 'not_reported', text: join('not reported', dayMonth(branch.due) || dayMonth(v.at), ' by '), quote: null };
  }
  if (v.result === 'void') {
    const why = VOID_REASON_WORDS[v.voidReason];
    return { kind: 'void', text: why ? `could not be checked · ${why}` : 'could not be checked', quote: null };
  }
  return { kind: 'open', text: join('open', dayMonth(branch?.due), ' · due '), quote: null };
}
