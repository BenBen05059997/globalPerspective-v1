import { useMemo, useState } from 'react';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import Button from '@/shared/ui/Button.jsx';
import TierChip from '@/shared/ui/TierChip.jsx';
import DirectionArrow from '@/shared/ui/DirectionArrow';
import { useCountryIntelligence } from '@/features/countries/hooks/useCountryIntelligence.js';
import { useCountryHistory } from '@/features/countries/hooks/useCountryHistory.js';
import { useCountryStories } from '@/features/countries/hooks/useCountryStories.js';
import { computeCountryDirection, directionLabel } from '@/features/countries/lib/countryDirection.js';
import { countryWatchFlag } from '@/features/countries/lib/countryWatch.js';
import { futureDatedTriggers } from '@/features/countries/lib/countryTriggers.js';
import { deriveHeadline, AXES } from '@/shared/lib/riskTiers.js';
import { freshnessState, COUNTRY_OLDER_AFTER_DAYS } from '@/shared/lib/freshness.js';
import { resolveCountry } from '@/shared/lib/countries.js';
import { factRows, checkedLabel } from '@/features/countries/lib/countryFacts.js';
import { useCountryFacts } from '@/features/countries/hooks/useCountryFacts.js';
import QuestionChip from '@/shared/ui/QuestionChip.jsx';
import { legacyNote, boardQid } from '@/shared/lib/questionChips.js';
import '@/features/countries/components/CountryCardV2.css';
import { latestChange as pickLatestChange } from '@/features/countries/lib/countryChange.js';
import ClaimTag from '@/shared/ui/ClaimTag.jsx';

function fmtShort(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function CountryCardV2({ name, situations = null, onBack = null, onClose = null, variant = 'panel', linkName = true, archive = null }) {
  const namesArr = useMemo(() => (name ? [name] : []), [name]);
  const { intelligence, loading: intelLoading } = useCountryIntelligence(namesArr);
  const intel = name ? intelligence[name] : null;

  const { snapshots, driftNotes, loading: historyLoading } = useCountryHistory(name);
  const { facts: storedFacts } = useCountryFacts(name);
  const { stories, deadlines, topicIdToThreadId, loading: storiesLoading } = useCountryStories(name, archive);

  const [openAxis, setOpenAxis] = useState(null);

  const now = Date.now();
  const ageDays = intel?.generatedAt ? (now - new Date(intel.generatedAt).getTime()) / 86400000 : null;
  const fresh = intel && ageDays != null ? freshnessState(ageDays, COUNTRY_OLDER_AFTER_DAYS) : null;

  let state;
  if (intel && fresh !== 'hidden') state = fresh === 'older' ? 'older' : 'briefed';
  else if (intel && fresh === 'hidden') state = 'too_old';
  else if (stories.length > 0) state = 'never_briefed';
  else state = 'quiet';

  const headline = intel ? deriveHeadline(intel) : deriveHeadline(null);
  const direction = computeCountryDirection(snapshots, now);
  const iso3 = resolveCountry(name)?.iso3 || null;
  const watch = situations ? countryWatchFlag(situations, iso3, now) : null;
  const triggers = futureDatedTriggers(deadlines, now, 2);
  const facts = factRows(storedFacts, now);

  const latestChange = useMemo(() => pickLatestChange(driftNotes, topicIdToThreadId), [driftNotes, topicIdToThreadId]);

  if (!name) return null;

  const loading = intelLoading || historyLoading || storiesLoading;

  return (
    <div className={`ccv2 ccv2-${variant}`} role="region" aria-label={`${name} country card`}>
      <div className="ccv2-head">
        {onBack ? <Button variant="icon" label="Back" className="ccv2-back" onClick={onBack}>← Back</Button> : null}
        <h2 className="ccv2-name">{linkName ? <EntityLink kind="country" id={name}>{name}</EntityLink> : name}</h2>
        {watch ? (
          <span className={`ccv2-watch ccv2-watch-${watch.kind}`} title={watch.label}>
            ⚑ WATCH
          </span>
        ) : null}
        {onClose ? <Button variant="icon" label="Close" onClick={onClose}>✕</Button> : null}
      </div>

      <div className={`ccv2-state ccv2-state-${state}`}>
        {state === 'briefed' && intel?.generatedAt && `Briefed ${fmtShort(intel.generatedAt)}`}
        {state === 'older' && intel?.generatedAt && `Briefed ${fmtShort(intel.generatedAt)} · older`}
        {state === 'too_old' && intel?.generatedAt && `Last briefed ${fmtShort(intel.generatedAt)} — too old to score`}
        {state === 'never_briefed' && 'No AI briefing this cycle (we brief the most-covered countries)'}
        {state === 'quiet' && 'No coverage in the last 30 days'}
        {loading && !intel ? ' · loading…' : null}
      </div>

      {facts.length ? (
        <div className="ccv2-facts">
          <ClaimTag kind="fact" />
          {facts.map((r) => (
            <span key={r.key} className="ccv2-fact ccv2-fact-stored">
              <b>{r.value}</b> {r.label}
              {r.since ? ` (since ${r.since})` : ''}
              {r.dataYear ? ` (${r.dataYear})` : ''}
              <span className="ccv2-fact-date">{r.source} · checked {checkedLabel(r.checkedAt)}</span>
            </span>
          ))}
        </div>
      ) : null}

      {intel?.bluf && (state === 'briefed' || state === 'older') ? (
        <p className="ccv2-summary">{intel.bluf}</p>
      ) : null}

      {(state === 'briefed' || state === 'older') && headline.score != null ? (
        <div className="ccv2-triad">
          <span className="ccv2-risk">
            Risk <TierChip tier={headline.tier} score={headline.score} />
          </span>
          <span className="ccv2-note"><ClaimTag kind="judgment" /> model score, not a measurement</span>
          <span className="ccv2-direction">
            {direction.state === 'arrow' ? <DirectionArrow dir={direction.arrow} /> : direction.state === 'top' ? '◆' : ''}
            {' '}{['arrow', 'unchanged', 'top'].includes(direction.state) ? 'Risk score ' : ''}{directionLabel(direction)}
            {direction.axis ? ` (${direction.axis.label})` : ''}
            {direction.priorAsOf && (direction.state === 'arrow' || direction.state === 'unchanged') ? ` since ${fmtShort(direction.priorAsOf)}` : ''}
          </span>
        </div>
      ) : null}

      {(state === 'briefed' || state === 'older') && headline.axes.length > 0 ? (
        <ul className="ccv2-bars">
          {AXES.map((axis) => {
            const a = headline.axes.find((x) => x.axis === axis);
            if (!a) return <li key={axis} className="ccv2-bar ccv2-bar-null"><span className="ccv2-bar-k">{axis}</span><span className="ccv2-bar-null">no signal</span></li>;
            const isOpen = openAxis === axis;
            return (
              <li key={axis} className="ccv2-bar">
                <button
                  className="ccv2-bar-btn"
                  onClick={() => setOpenAxis(isOpen ? null : axis)}
                  aria-expanded={isOpen}
                >
                  <span className="ccv2-bar-k">{a.label}</span>
                  <span className="ccv2-bar-track"><span className="ccv2-bar-fill" style={{ width: `${a.score}%` }} /></span>
                  <span className="ccv2-bar-n">{a.score}</span>
                </button>
                {isOpen && a.why ? <p className="ccv2-bar-why">{a.why}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {latestChange ? (
        <div className="ccv2-change">
          <span className="ccv2-change-date">{fmtShort(latestChange.asOf)}</span>{' '}
          <ClaimTag kind="judgment" />
          {latestChange.why}{' '}
          {latestChange.threadId ? (
            <EntityLink kind="story" id={latestChange.threadId} pathOpts={{ from: 'country', country: name }} topic={{ title: latestChange.eventTitle }}>{latestChange.eventTitle} →</EntityLink>
          ) : (
            <span className="ccv2-change-cite">({latestChange.eventTitle})</span>
          )}
        </div>
      ) : null}

      {stories.length > 0 ? (
        <div>
        <div className="ccv2-note"><ClaimTag kind="fact" /> dated headlines</div>
        <ul className="ccv2-stories">
          {stories.map((s) => (
            <li key={s.threadId || s.topicId}>
              {s.threadId ? (
                <EntityLink kind="story" id={s.threadId} pathOpts={{ from: 'country', country: name }} topic={{ title: s.title, category: s.category !== 'other' ? s.category : undefined }} asOf={s.date}>{s.title}</EntityLink>
              ) : (
                <span>{s.title}</span>
              )}
              <span className="ccv2-story-date">{fmtShort(s.date)}</span>
            </li>
          ))}
        </ul>
        </div>
      ) : null}

      {triggers.length > 0 ? (
        <div>
        <div className="ccv2-note"><ClaimTag kind="judgment" /> our forecast, not reported fact</div>
        <ul className="ccv2-triggers">
          {triggers.map((t) => (
            <li key={t.id}>{boardQid(t) ? <EntityLink kind="forecast" id={t.qid}>{t.label}</EntityLink> : t.label} · <b>{t.daysLeft}d left</b> <QuestionChip trigger={t} /></li>
          ))}
          {legacyNote(triggers) && <li className="ccv2-trigger-note">{legacyNote(triggers)}</li>}
        </ul>
        </div>
      ) : null}
    </div>
  );
}
