'use strict';

function generationTime(item) {
  const m = /^gen-(\d{13})$/.exec(String(item?.generationId || ''));
  const value = m ? Number(m[1]) : Date.parse(item?.updatedAt || '');
  return Number.isFinite(value) ? value : null;
}
function lastArchiveWrite(archives = []) {
  return Math.max(0, ...archives.flatMap(a => [a?.updatedAt, ...(a?.entries || []).map(e => e.archivedAt)]).map(t => Date.parse(t || '')).filter(Number.isFinite));
}
function staleReason(staging, archives = [], now = new Date()) {
  if (staging?.id !== 'staging') return 'staging-missing';
  const generated = generationTime(staging);
  if (generated === null) return 'generation-time-missing';
  if (generated > now.getTime()) return 'generation-in-future';
  if (new Date(generated).toISOString().slice(0, 10) < now.toISOString().slice(0, 10)) return 'generation-prior-day';
  return generated <= lastArchiveWrite(archives) ? 'generation-already-archived' : null;
}
const GEMINI_SLOT_HOURS = [4, 12, 20];
const GEMINI_SLOT_MINUTE = 15;
function currentSlotStart(now) {
  const d = new Date(now.getTime());
  d.setUTCMinutes(GEMINI_SLOT_MINUTE, 0, 0);
  for (let i = 0; i < 4; i++, d.setUTCHours(d.getUTCHours() - 1)) {
    if (GEMINI_SLOT_HOURS.includes(d.getUTCHours()) && d.getTime() <= now.getTime()) return d.getTime();
  }
  return null;
}
function staleProcessedRun(staging, now = new Date()) {
  const generated = generationTime(staging);
  const slot = currentSlotStart(now);
  if (generated === null || slot === null || generated >= slot) return null;
  return { generationId: staging.generationId, generatedAt: new Date(generated).toISOString(), ageMinutes: Math.round((now.getTime() - generated) / 60000), slotStart: new Date(slot).toISOString() };
}
module.exports = { generationTime, lastArchiveWrite, staleReason, staleProcessedRun };
