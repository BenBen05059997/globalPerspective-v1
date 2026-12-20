export const analysesIndexUsable = (index) => Boolean(index && typeof index.analyses === 'object' && index.analyses && !Array.isArray(index.analyses));

export function analysesFromIndex(index, threadIds) {
  if (!analysesIndexUsable(index)) return {};
  const out = {};
  for (const id of threadIds || []) if (index.analyses[id]) out[id] = index.analyses[id];
  return out;
}
