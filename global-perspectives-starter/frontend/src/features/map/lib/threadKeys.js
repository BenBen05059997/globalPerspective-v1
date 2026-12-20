export function threadKeys(situation) {
  const out = [];
  if (situation?.threadId) out.push(situation.threadId);
  if (Array.isArray(situation?.threadIds)) for (const t of situation.threadIds) if (t && !out.includes(t)) out.push(t);
  return out;
}
