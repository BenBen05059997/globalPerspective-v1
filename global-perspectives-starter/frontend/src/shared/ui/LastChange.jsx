import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import JudgmentTip, { READ_NOTE, SCORE_NOTE } from '@/shared/ui/JudgmentTip.jsx';
import { shortDay } from '@/shared/ui/StoryCard.jsx';
import { TIER_LABEL } from '@/shared/lib/situationLabels.js';
import { storyHref } from '@/shared/lib/links.js';
import '@/shared/ui/primitives.css';
import '@/shared/ui/blocks.css';

const steps = (n) => `${n} ${n === 1 ? 'step' : 'steps'}`;
const text = (s) => (typeof s === 'string' && s.trim() ? s.trim() : '');

function recentMove(story) {
  const m = story?.move;
  if (!m || m.recent !== true || !Number.isFinite(m.from) || !Number.isFinite(m.to) || !shortDay(m.on)) return null;
  return m;
}

export function lastChangeText(story, { titleIsHeadline = false } = {}) {
  if (!story) return null;
  const read = story.read;
  const behind = read?.behind === true && shortDay(read.at)
    ? `Our read: ${shortDay(read.at)}${Number(read.stepsSince) > 0 ? ` · ${steps(Number(read.stepsSince))} since` : ''}`
    : null;

  let move = null;
  const m = recentMove(story);
  if (m) {
    const scores = `${m.from} → ${m.to}`;
    const span = `${scores} on ${shortDay(m.on)}`;
    const from = TIER_LABEL[m.tierFrom];
    const to = TIER_LABEL[m.tierTo];
    const changed = from && to && m.tierFrom !== m.tierTo && m.to !== m.from;
    const level = changed ? `${m.to > m.from ? 'Rose' : 'Fell'} from ${from} to ${to}.` : null;
    const note = m.note;
    const why = text(note?.why);
    let cause = null;
    let sentence = '';
    if (note === null) { cause = 'no-note'; sentence = 'No change note was written for this move.'; }
    else if (note?.noSingleDriver === true) { cause = 'no-single'; sentence = 'Our note names no single cause.'; }
    else if (note?.otherWay === true) { cause = 'other-way'; sentence = 'Our note does not explain this move.'; }
    else if (why) { cause = 'why'; sentence = why; }
    const ev = cause === 'why' ? note.event : null;
    const event = text(ev?.title) ? { label: shortDay(ev.date) ? `Named cause, ${shortDay(ev.date)}:` : 'Named cause:', title: text(ev.title) } : null;
    move = { span, scores, day: shortDay(m.on), level, levelShort: changed ? `${from} to ${to}` : null, cause, sentence, why, event };
  }

  let fresh = null;
  const nd = shortDay(story.newestStep?.date);
  if (!move && nd) {
    const headline = titleIsHeadline ? '' : text(story.newestStep.title);
    fresh = { day: `New ${nd}`, headline: headline || null };
  }

  let row = behind;
  if (!row && move) {
    const extra = { 'no-note': ' · no change note', 'no-single': ' · no single cause named', 'other-way': ' · move not explained' }[move.cause] ?? '';
    row = `Our read: ${move.levelShort ? `${move.levelShort}, ` : ''}${move.span}${extra}`;
  }
  if (!row && fresh) row = fresh.headline ? `${fresh.day}: ${fresh.headline}` : fresh.day;
  if (!row) return null;
  return { move, fresh, behind, row };
}

function Toggle({ open, onClick, controls, children }) {
  return (
    <button type="button" className="gp-lc__toggle gp-hit" aria-expanded={open} aria-controls={controls} onClick={onClick}>
      {children}
    </button>
  );
}

function ClampedNote({ level, why }) {
  const id = useId();
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return undefined;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, why]);
  return (
    <>
      <p id={id} ref={ref} className={`gp-lc__line${open ? '' : ' gp-lc__line--clamp'}`}>{level ? `${level} ` : ''}{why}</p>
      <p className="gp-lc__foot">
        <JudgmentTip text={READ_NOTE} />
        {cut || open ? <Toggle open={open} controls={id} onClick={() => setOpen((v) => !v)}>Whole note</Toggle> : null}
      </p>
    </>
  );
}

function SentenceWithNote({ level, sentence, why }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="gp-lc__line">
        {level ? `${level} ` : ''}{sentence}
        {why ? <>{' '}<Toggle open={open} controls={id} onClick={() => setOpen((v) => !v)}>Read the note</Toggle></> : null}
      </p>
      {why ? (
        <p id={id} className="gp-lc__note" hidden={!open}>{why} <JudgmentTip text={READ_NOTE} /></p>
      ) : null}
    </>
  );
}

export default function LastChange({ story, titleIsHeadline = false, variant = 'card' }) {
  const t = lastChangeText(story, { titleIsHeadline });
  if (variant === 'row') return t?.row ?? null;
  if (!t || (!t.move && !t.fresh)) return null;
  if (t.fresh) {
    return (
      <div className="gp-lc">
        <p className="gp-lc__line"><span className="gp-lc__k">{t.fresh.headline ? `${t.fresh.day}:` : t.fresh.day}</span>{t.fresh.headline ? ` ${t.fresh.headline}` : ''}</p>
      </div>
    );
  }
  const m = t.move;
  let body = null;
  if (m.cause === 'why') body = <ClampedNote level={m.level} why={m.why} />;
  else if (m.cause === 'no-single' || m.cause === 'other-way') body = <SentenceWithNote level={m.level} sentence={m.sentence} why={m.why} />;
  else if (m.sentence || m.level) body = <p className="gp-lc__line">{[m.level, m.sentence].filter(Boolean).join(' ')}</p>;
  return (
    <div className="gp-lc">
      <p className="gp-lc__k">
        Last change of our read ·{' '}
        <span className="gp-lc__span"><JudgmentTip text={SCORE_NOTE} label={m.scores}>{m.scores}</JudgmentTip> on {m.day}</span>
      </p>
      {body}
      {m.event ? <p className="gp-lc__event"><span className="gp-lc__k">{m.event.label}</span> {m.event.title}</p> : null}
    </div>
  );
}

export function ReadSince({ story, storyId }) {
  const read = story?.read;
  const day = shortDay(read?.at);
  if (!day) return null;
  const n = Number(read.stepsSince) || 0;
  const newest = n >= 3 ? text(story.newestStep?.title) : '';
  return (
    <div className="gp-lc gp-lc--read">
      <p className="gp-lc__k">
        Our read: {day}
        {n >= 1 ? <> · <Link className="gp-lc__since gp-hit" to={storyHref(storyId, { tab: 'timeline' })}>{steps(n)} since →</Link></> : null}
      </p>
      {newest ? <p className="gp-lc__newest">Newest: {newest}</p> : null}
    </div>
  );
}
