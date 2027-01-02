export function storySteps(entries, stamp) {
  const fs = stamp?.firstStep;
  const ns = stamp?.newestStep;
  const rows = [...entries].reverse();
  const pull = (id) => { const i = id ? rows.findIndex((r) => r.eventId === id) : -1; return i < 0 ? null : rows.splice(i, 1)[0]; };
  const firstRow = pull(fs?.eventId);
  const newestRow = ns?.eventId !== fs?.eventId ? pull(ns?.eventId) : null;
  if (firstRow) rows.unshift(firstRow);
  else if (fs?.title && rows.length && rows[0].title !== fs.title) rows.unshift({ eventId: fs.eventId, date: fs.date, title: fs.title, role: fs.role });
  if (newestRow) rows.push(newestRow);
  return rows;
}
