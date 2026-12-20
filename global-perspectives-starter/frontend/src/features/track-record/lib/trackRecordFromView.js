export function trackRecordFromView(view) {
  const { source: _source, asOf: _asOf, ...pilot } = view.legacy;
  return { ...pilot, questions: view.questions };
}

export const isTrackRecordView = (v) => Boolean(v && v.schemaVersion === 1 && v.questions && v.legacy);
