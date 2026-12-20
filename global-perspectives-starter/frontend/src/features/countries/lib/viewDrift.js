export function driftFromCountryView(view) {
  const drift = Array.isArray(view?.drift) ? view.drift : [];
  return drift.filter((n) => n && typeof n === 'object').map(({ model, ...note }) => note); // eslint-disable-line no-unused-vars
}

const noteDay = (n) => String(n?.asOf || n?.generatedAt || '').slice(0, 10);

export function combineDrift(view, history) {
  const fromAction = Array.isArray(history?.driftNotes) ? history.driftNotes : [];
  const fromView = driftFromCountryView(view);
  const useView = fromAction.length > 0 && fromView.length >= fromAction.length && noteDay(fromView[0]) >= noteDay(fromAction[0]);
  const notes = useView ? fromView.slice(0, fromAction.length) : fromAction;
  return { driftNotes: notes, total: Number(history?.driftNotesTotal) || notes.length, gated: !!history?.driftNotesGated };
}
