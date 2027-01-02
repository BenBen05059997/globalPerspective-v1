import { useEffect, useState } from 'react';
import { storySteps } from '@/features/threads/lib/storySteps.js';
import StepReports from '@/features/threads/components/StepReports.jsx';
import CategoryTag from '@/shared/ui/CategoryTag.jsx';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import EntryRole from '@/shared/ui/EntryRole.jsx';
import Button from '@/shared/ui/Button.jsx';
import PageLine from '@/shared/ui/PageLine.jsx';
import StoryLinkLine from '@/shared/ui/StoryLinkLine.jsx';
import TierChip from '@/shared/ui/TierChip.jsx';
import { forecastLine } from '@/features/threads/lib/forecastOutcome.js';
import { WatchNext, StoryName, shortDay, firstStepLabel, sinceWord, sinceText } from '@/shared/ui/StoryCard.jsx';
import { MEASURE_NOTE } from '@/shared/ui/JudgmentTip.jsx';
import { tierFromScore } from '@/shared/lib/riskTiers.js';
import StepLocalPanel from '@/features/threads/components/StepLocalPanel.jsx';
import '@/features/threads/components/StoryLife.css';

const FOLD_DESKTOP = 12;
const KEEP_LAST = 5;

const stepsWord = (n) => `${n} ${n === 1 ? 'step' : 'steps'}`;

function sinceLine(stamp) {
  const since = sinceText(stamp);
  return since ? `A story ${sinceWord(stamp) === 'since' ? 'we follow ' : ''}${since}` : null;
}

function stepKeyOf(entry, index) {
  return entry.eventId || entry.topicId || `${entry.date}-${index}`;
}

function StepLine({ entry, first, newest, selected, selectable, onSelect, firstRole, named, storyId, isPhone, expanded, setExpanded }) {
  const label = first ? <b>{firstStepLabel(firstRole)} </b> : null;
  let text = entry.title;
  if (newest && !named) text = first ? 'the headline above' : 'Newest step: the headline above';

  const headContent = (
    <>
      <span className="sl-date">{shortDay(entry.date)}</span>
      {newest ? <EntryRole role={entry.role} /> : null}
      <span>{label}{text}</span>
    </>
  );

  const stepStoryId = entry.fromThreadId || storyId;

  return (
    <li className={`sl-step${newest ? ' sl-step--now' : ''}${selected ? ' sl-step--selected' : ''}`}>
      <div className="sl-step-line">
        {selectable ? (
          <button
            type="button"
            className="sl-step-select"
            aria-current={selected ? 'step' : undefined}
            onClick={() => { setExpanded(null); onSelect(); }}
          >
            {headContent}
          </button>
        ) : (
          headContent
        )}
        <StepReports entry={entry} expanded={expanded} setExpanded={setExpanded} onOpen={onSelect} />
      </div>
      {entry.role === 'measure' ? <span className="sl-note">{MEASURE_NOTE}</span> : null}
      {selected ? (
        <StepLocalPanel
          storyId={stepStoryId}
          entry={entry}
          isPhone={isPhone}
        />
      ) : null}
    </li>
  );
}
export default function StoryLife({ thread, stamp, steps = storySteps(thread.entries, stamp), analysis, displayTitle, name = null, category, isPhone, actions = null, forecast = null, threadId = null, aliasId = null, board = null, todayStep = null, selectedStep, onSelectStep }) {
  const [open, setOpen] = useState(false);
  const [allQs, setAllQs] = useState(false);
  const [selectedKey, setSelectedKey] = useState(null);
  const fs = stamp?.firstStep;
  const ns = stamp?.newestStep;
  const [expanded, setExpanded] = useState(null);
  const n = steps.length;
  const tail = isPhone ? 1 : KEEP_LAST;
  const selectedIndex = steps.indexOf(selectedStep);
  const revealSelection = selectedIndex > 0 && selectedIndex < n - tail;
  const folds = !open && !revealSelection && (isPhone ? n > 2 : n > FOLD_DESKTOP);
  const shown = folds ? [steps[0], ...steps.slice(n - tail)] : steps;
  const hidden = n - shown.length;
  const questions = analysis?.watchQuestions || [];
  const score = analysis?.riskScore;
  const fline = forecastLine(forecast);
  const resolvedStoryId = stamp?.id || threadId || thread?.threadId || null;

  useEffect(() => {
    setSelectedKey(null);
  }, [resolvedStoryId]);

  const newestKey = n ? stepKeyOf(steps[n - 1], n - 1) : null;
  const activeKey = selectedStep ? stepKeyOf(selectedStep, selectedIndex) : (selectedKey ?? newestKey);

  return (
    <section className="sl" aria-label="The story so far">
      <PageLine>One story’s life: how it began, every step since, and what we watch next.</PageLine>
      <div className="sl-cols">
        <div className="sl-main">
          {sinceLine(stamp) ? <p className="sl-since">{sinceLine(stamp)}</p> : null}
          <div className="sl-where">
            <EntryRole role={ns?.role || steps[n - 1]?.role} />
            <CategoryTag category={category} />
            {thread.regions.map((r) => <EntityLink key={r} kind="country" id={r}>{r}</EntityLink>)}
          </div>
          <h1 className="sl-title">{name ? <StoryName name={name} /> : displayTitle}</h1>
          {fline ? <p className="sl-forecast"><b>{fline.pct}</b> that {fline.text}, by {shortDay(fline.by)}</p> : null}
          <StoryLinkLine id={threadId} aliasIds={[aliasId, ...(stamp?.mergedFrom || [])]} category={category} />
          {board ? <p className="sl-board"><Button compact to={board.href}>Open the story’s board · {board.count} stories</Button></p> : null}
          {todayStep && (
            <aside className="sl-today" aria-label="From Today">
              <b>From Today</b> · {todayStep.title}
              <StepReports entry={todayStep} expanded={expanded} setExpanded={setExpanded} />
            </aside>
          )}
          <ol className="sl-steps">
            {shown.map((e, i) => {
              const key = stepKeyOf(e, folds && i > 0 ? i + hidden : i);
              const select = () => {
                if (revealSelection) setOpen(true);
                if (onSelectStep && (e.eventId || e.topicId)) onSelectStep(key);
                else setSelectedKey(key);
              };
              return (
                <StepLineWithFold
                  key={key}
                  entry={e}
                  expanded={expanded} setExpanded={setExpanded}
                  first={i === 0}
                  newest={i === shown.length - 1}
                  selected={key === activeKey}
                  selectable={shown.length > 1 && (!onSelectStep || !!(e.eventId || e.topicId))}
                  onSelect={select}
                  firstRole={fs?.role ?? null}
                  named={!!name}
                  storyId={resolvedStoryId}
                  isPhone={isPhone}
                  fold={folds && i === 1 ? (
                    <li className="sl-fold">
                      <button type="button" className="sl-fold-btn" aria-expanded="false" onClick={() => setOpen(true)}>
                        Show the {stepsWord(hidden)} in between ▾
                      </button>
                    </li>
                  ) : null}
                />
              );
            })}
          </ol>
        </div>
        <div className="sl-side">
          <WatchNext questions={isPhone && !allQs ? questions.slice(0, 1) : questions} all />
          {isPhone && !allQs && questions.length > 1 ? (
            <button type="button" className="sl-fold-btn" aria-expanded="false" onClick={() => setAllQs(true)}>
              {questions.length - 1} more {questions.length - 1 === 1 ? 'question' : 'questions'} ▾
            </button>
          ) : null}
          {stamp?.outletCount != null && stamp?.stepCount != null ? (
            <p className="sl-fact">{stamp.outletCount} {stamp.outletCount === 1 ? 'outlet' : 'outlets'} across {stepsWord(stamp.stepCount)}</p>
          ) : null}
          {score != null ? (
            <p className="sl-fact">How serious: <TierChip tier={tierFromScore(score)} /> {score} of 100 (our model’s rating)</p>
          ) : null}
          {actions ? <div className="sl-actions">{actions}</div> : null}
        </div>
      </div>
    </section>
  );
}

function StepLineWithFold({ fold, ...props }) {
  return <>{fold}<StepLine {...props} /></>;
}
