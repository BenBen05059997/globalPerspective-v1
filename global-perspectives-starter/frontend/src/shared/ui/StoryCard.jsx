import { Link } from 'react-router';
import EntryRole from '@/shared/ui/EntryRole.jsx';
import JudgmentTip, { NAME_NOTE } from '@/shared/ui/JudgmentTip.jsx';
import { ROUTE } from '@/shared/lib/links.js';
import '@/shared/ui/blocks.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function shortDay(s) {
  const m = String(s || '').match(/^\d{4}-(\d{2})-(\d{2})/);
  return m ? `${MONTHS[+m[1] - 1]} ${+m[2]}` : '';
}

const steps = (n) => `${n} ${n === 1 ? 'step' : 'steps'}`;

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
export function storyName(name, headline) {
  const n = typeof name === 'string' ? name.trim() : '';
  return n && norm(n) !== norm(headline) ? n : null;
}

export function StoryName({ name, interactive = true, small = false }) {
  return <>{name}<span className="gp-sname__tag"><JudgmentTip text={NAME_NOTE} interactive={interactive} small={small} /></span></>;
}

export function firstStepLabel(role) {
  if (role === 'start') return 'Began:';
  if (role === 'measure') return 'First step:';
  return 'Earliest step in our record:';
}

export const sinceWord = (story) => (story?.firstStep && story.firstStep.role !== 'start' && story.firstStep.role !== 'measure' ? 'in our record since' : 'since');

export function sinceText(story) {
  if (!story?.born) return '';
  const n = Number(story.stepCount) || 0;
  const d = Number(story.stepDays) || 0;
  const parts = [`${sinceWord(story)} ${shortDay(story.born)}`];
  if (n) parts.push(d ? `${steps(n)} on ${d} ${d === 1 ? 'day' : 'days'}` : steps(n));
  return parts.join(' · ');
}

export function StoryTopLine({ role, story, stepDate = null, children = null, interactive = false }) {
  const n = Number(story?.stepCount) || 0;
  const since = n > 1 && story?.born ? sinceText(story) : shortDay(stepDate || story?.newestStep?.date);
  if (!role && !since && !children) return null;
  return (
    <div className="gp-scard__top">
      <EntryRole role={role} interactive={interactive} />
      {since ? <span className="gp-scard__since">{since}</span> : null}
      {children}
    </div>
  );
}

export function NewestStepLine({ story, role = null }) {
  const step = story?.newestStep;
  const n = Number(story?.stepCount) || 0;
  if (!step?.date) return role ? <EntryRole role={role} /> : null;
  return <><EntryRole role={step.role} /><span className="gp-scard__since">newest step {shortDay(step.date)}{n ? ` · ${steps(n)}` : ''}</span></>;
}

export function StorySteps({ role, story, newest = null }) {
  const n = Number(story?.stepCount) || 0;
  if (!n) return null;
  const newestLine = newest?.title ? (
    <li className="gp-scard__newest"><span className="gp-scard__date">{shortDay(newest.date)}</span> Newest step: {newest.title}</li>
  ) : null;
  const also = Array.isArray(story.alsoToday) ? story.alsoToday.filter((x) => x?.title) : [];
  const alsoLine = also.length ? (
    <li className="gp-scard__clamp">Also today: {also.length === 1 ? also[0].title : `${also.length} more steps, on the story page`}</li>
  ) : null;
  if (role === 'start' && n === 1) {
    return (
      <ol className="gp-scard__steps">
        <li>This is the story’s first step. Its next steps will show here.</li>
        {newestLine}
      </ol>
    );
  }
  const first = story.firstStep;
  if (!first?.title || n < 2) return newestLine || alsoLine ? <ol className="gp-scard__steps">{alsoLine}{newestLine}</ol> : null;
  const between = n - 2 - also.length;
  return (
    <ol className="gp-scard__steps">
      <li className="gp-scard__clamp">
        <span className="gp-scard__date">{shortDay(first.date)}</span>{' '}
        <b>{firstStepLabel(first.role)} </b>{first.title}
      </li>
      {between > 0 ? <li>{steps(between)} in between, on the story page</li> : null}
      {alsoLine}
      {newestLine}
    </ol>
  );
}

function WatchQuestion({ item }) {
  if (typeof item === 'string') return item;
  const by = shortDay(item.by);
  return <>{item.q}{by ? <span className="gp-scard__date"> · by {by}</span> : null}</>;
}
const hasText = (s) => typeof s === 'string' && s.trim();

export function WatchNext({ questions, all = false, className = '' }) {
  const list = (Array.isArray(questions) ? questions : []).filter((q) => hasText(q) || hasText(q?.q));
  if (!list.length) return null;
  const shown = (all ? list : list.slice(0, 1)).map((q, i) => <WatchQuestion key={i} item={q} />);
  return (
    <div className={`gp-watch ${className}`.trim()}>
      <div className="gp-watch__label">What we watch next</div>
      {all
        ? <ol className="gp-watch__list">{shown.map((q, i) => <li key={i}>{q}</li>)}</ol>
        : <p className="gp-watch__q">{shown[0]}</p>}
      <p className="gp-watch__tr">We check a weekly sample of these in public. <Link to={ROUTE.trackRecord}>Track record →</Link></p>
    </div>
  );
}
