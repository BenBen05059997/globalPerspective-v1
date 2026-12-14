import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import PageLine from '@/shared/ui/PageLine.jsx';
import { Link, useSearchParams } from 'react-router';
import { useTrackRecord } from '@/features/track-record/hooks/useTrackRecord';
import { useCorrectionsFeed } from '@/features/track-record/hooks/useCorrectionsFeed';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import Card from '@/shared/ui/Card.jsx';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';
import { FollowButton } from '@/shared/ui/FollowButton';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import { ROUTE } from '@/shared/lib/links.js';
import { buildTrackRecordView } from '@/features/track-record/lib/trackRecordView.js';
import { fmtDay } from '@/shared/lib/trFormatDate.js';
import SettlingLog from '@/features/track-record/components/SettlingLog.jsx';
import DrawRow from '@/features/track-record/components/DrawRow.jsx';
import PhoneTabs, { phonePanelProps } from '@/shared/ui/PhoneTabs.jsx';
import { useIsPhone } from '@/shared/hooks/useIsPhone.js';
import '@/features/track-record/TrackRecordPage.css';
import { TRACK_RECORD_UNAVAILABLE } from '@/features/track-record/lib/notReadyCopy.js';
import Unavailable from '@/features/track-record/components/Unavailable.jsx';
import { ledgerLine, ledgerGateText, NO_SINGLE_DRIVER, LEDGER_EMPTY, LEDGER_UNAVAILABLE } from '@/features/track-record/lib/ledgerLine.js';

// The forecast board draws the console's radar map: loaded only when it is rendered (desktop, or the
// phone MAP tab), never up front on a phone.
const ForecastBoard = lazy(() => import('@/features/track-record/components/ForecastBoard.jsx'));

const PHONE_TABS = [
  { key: 'read', label: 'Read' },
  { key: 'map', label: 'Map' },
  { key: 'log', label: 'Log' },
];

// S6: this page is the E2 "Service record" one-screen view.
// E1 (a plain, printable text version for search/screen readers)
// lives at TrackRecordText.jsx, reachable via the link below.
//
// The 122 triggers of the July pilot share one confirmedAt (2026-07-24) and were scored against the
// parent SCENARIO's probability, a method the ruling calls flawed: archived, excluded from every
// headline number. Since Batch 4 the numbers come from the server's `questions` block (a weekly
// pre-registered sample of questions with their own probability); see lib/trackRecordView.js.

function CorrectionsLedger() {
  const feed = useCorrectionsFeed(40);
  const { notes, total, gated, loading, error, refetch } = feed;
  if (loading) return <BootLoader variant="inline" className="gp-boot--tight" label="Loading recent corrections" text="Loading recent corrections" />;
  if (error) return <Unavailable className="tr-cl-empty" onRetry={refetch}>{LEDGER_UNAVAILABLE}</Unavailable>;
  if (!notes || notes.length === 0) {
    return (
      <p className="tr-cl-empty">
        {LEDGER_EMPTY} When a country or story read materially
        moves — and only when a real cited event explains it — it appears here.
      </p>
    );
  }
  const gate = ledgerGateText({ notes, total, gated });
  return (
    <>
      <ul className="tr-cl-list">
        {notes.map((n, i) => {
          const l = ledgerLine(n);
          return (
            <Card as="li" key={i}>
              <div className="tr-cl-top">
                <span className="tr-cl-scope">{l.country ? 'Country' : 'Story'}</span>
                <EntityLink className="tr-cl-name" kind={l.country ? 'country' : 'story'} id={l.country ? n.name : l.threadId}>
                  {l.name}
                </EntityLink>
                <span className="tr-cl-delta">{l.change}</span>
                <span className="tr-cl-date">{fmtDay(l.asOf)}</span>
                {l.country && (
                  <span className="tr-cl-follow"><FollowButton country={n.name} /></span>
                )}
              </div>
              {l.noSingleDriver ? (
                <p className="tr-cl-why nsd">{NO_SINGLE_DRIVER}</p>
              ) : l.event ? (
                <p className="tr-cl-why">↳ Because: <strong><EntityLink kind="story" id={l.event.threadId} topic={{ title: l.event.title }}>{l.event.title}</EntityLink></strong>
                  {l.event.date ? <span className="tr-cl-evdate"> · {fmtDay(l.event.date)}</span> : null}
                </p>
              ) : l.why ? (
                <p className="tr-cl-why">{l.why}</p>
              ) : null}
            </Card>
          );
        })}
      </ul>
      {gate && (
        <Link to="/membership" className="tr-cl-locked">
          {gate}{' '}
          <span className="tr-cl-locked-cta">Members see the full history →</span>
        </Link>
      )}
    </>
  );
}

export default function TrackRecordPage() {
  useEffect(() => { document.title = 'Track Record | Global Perspectives'; }, []);
  const { data, loading, error, refetch } = useTrackRecord();
  const view = useMemo(() => (data ? buildTrackRecordView(data, new Date()) : null), [data]);
  // Phone P1: READ (the record + method) / MAP (the forecast board) / LOG (settling log + ledger). One
  // switch; desktop shows every section in one scroll as before.
  const isPhone = useIsPhone();
  // ?q=<qid> (forecastHref): one forecast to show. The board opens on it, so on a phone the MAP tab
  // (where the board lives) opens first.
  const [searchParams] = useSearchParams();
  const focusQid = searchParams.get('q');
  const [phoneTab, setPhoneTab] = useState(focusQid ? 'map' : 'read');

  if (loading) return <BootLoader variant="inline" label="Loading the track record" text="Loading the track record" />;

  if (error || !data) {
    return (
      <div className="tr-page">
        <header className="tr-head"><h1>Accountability</h1></header>
        <Unavailable className="tr-empty" onRetry={refetch}>{TRACK_RECORD_UNAVAILABLE}</Unavailable>
      </div>
    );
  }

  const { eraCutFrom, legacyPredictionsExcluded, totalDatedTriggers } = data;
  const { q, stage, lock, method } = view;

  const accuracyBody = lock.locked ? (
    <>
      <div className="tr-lock-bar"><div className="tr-lock-fill" style={{ width: `${lock.pct}%` }} /></div>
      <p className="tr-lock-label">{lock.n} resolved of {lock.target} needed</p>
      <p className="tr-lock-note" data-notready="accuracy">{view.accuracyText}</p>
      <p className="tr-lock-note">
        No Brier score, skill number, or a word like &ldquo;strong&rdquo;/&ldquo;weak&rdquo; until then.
        The July pilot&apos;s {view.pilotCount} triggers don&apos;t count toward this — they were scored
        against the parent scenario&apos;s probability, a method we&apos;ve since retired.
      </p>
    </>
  ) : view.scoring ? (
    <>
      <div className="tr-brier-score">
        <span className="tr-brier-num">{view.scoring.brier}</span>
        <span className="tr-brier-verdict">{view.skillWords}</span>
      </div>
      <p className="tr-brier-explain">
        Brier score across {view.scoring.n} resolved questions; a guess of the overall base rate ({Math.round(view.scoring.baseRate * 100)}% yes)
        every time scores {view.scoring.brierRef}. Skill {view.scoring.skill}
        {view.scoring.ci ? ` (95% interval ${view.scoring.ci.lo} to ${view.scoring.ci.hi}, resampled by story)` : ''}.
        {' '}Voided: {Math.round(view.scoring.voidRate * 1000) / 10}%. Lower Brier is better, 0 is perfect.
      </p>
    </>
  ) : null;
  // Inside the accuracy card, so the band note never sits loose beside it.
  const calibration = view.calibrationText ? <p className="tr-lock-note tr-lock-calibration" data-notready="calibration">{view.calibrationText}</p> : null;

  const readBlocks = (
    <>
      {/* ---- Status line (stage 0-3) ---- */}
      <Card as="section" className="tr-status">
        <span className="tr-status-tag">{stage.label}</span>
        <h2 className="tr-status-headline">{stage.headline}</h2>
        <p className="tr-status-detail">{stage.detail}</p>
        {view.notes.map((n) => <p key={n.key} className="tr-status-note" data-notready={n.key}>{n.text}</p>)}
      </Card>

      {/* ---- Accuracy: locked until 150 resolved questions ---- */}
      <section className="tr-section">
        <SectionHeader label="Accuracy" />
        {accuracyBody ? <Card>{accuracyBody}{calibration}</Card> : calibration}
      </section>

      {/* ---- This week's draw + commitments ---- */}
      {q?.weeks?.length > 0 && (
        <section className="tr-section">
          <SectionHeader label="This week&apos;s draw"><span className="tr-section-tag">pre-registered</span></SectionHeader>
          <DrawRow weeks={q.weeks} />
          {view.drawNotes.map((t) => <p key={t} className="tr-gap-note">{t}</p>)}
        </section>
      )}

      {/* ---- Forecast record — counts that add up, the pilot labelled, never blended in ---- */}
      <section className="tr-section">
        <SectionHeader label="Forecast record">
          {q?.firstCommit && <span className="tr-eracut">sampled from {fmtDay(q.firstCommit.committedAt)}</span>}
        </SectionHeader>
        <section className="tr-stats">
          {view.countRows.map(([num, label]) => (
            <Card key={label} className="tr-stat"><span className="tr-stat-num">{num}</span><span className="tr-stat-label">{label}</span></Card>
          ))}
        </section>
        {q && (
          <p className="tr-gap-note">
            {q.issued} question{q.issued === 1 ? '' : 's'} issued with their own probability{q.warmUp ? ` (${q.warmUp} before the first sample week: warm-up, never scored)` : ''};
            {' '}{q.sampledTotal} in weekly samples; the rest are published but not scored.
            {totalDatedTriggers ? ` ${totalDatedTriggers} earlier dated triggers (issued without a probability of their own) were never scored.` : ''}
          </p>
        )}
      </section>

    </>
  );
  const mapBlocks = (
    <>
      {/* ---- Forecast board: MAP (default) | BOARD ---- */}
      <section className="tr-section">
        <SectionHeader label="Forecast board" />
        <p className="tr-section-sub">
          Every question in a weekly sample, placed at the country it names: counts per place, never an accuracy
          score for a country (too few per place to mean anything).
        </p>
        {view.boardText && <p className="tr-gap-note" data-notready="board">{view.boardText}</p>}
        <Suspense fallback={<BootLoader variant="inline" className="gp-boot--tight" label="Loading the forecast board" text="Loading the forecast board" />}>
          <ForecastBoard items={view.boardItems} focusQid={focusQid} />
        </Suspense>
        {focusQid && !view.boardItems.some((it) => it.qid === focusQid) && (
          <p className="tr-gap-note">
            The forecast this link points to is not on the board: only questions drawn into the most recent
            weekly samples are listed here.
          </p>
        )}
        {view.pilot.length > 0 && (
          <details className="tr-pilot-details" open>
            <summary>July pilot examples ({view.pilot.length} most recent; archived, not scored)</summary>
            <ul className="tr-pilot-list">
              {view.pilot.map((r, i) => (
                <li key={i}>
                  <b>{r.verdict === 'fired' ? '✓ happened' : '✗ not reported'}:</b> {r.trigger}
                  {r.citation && /^https?:\/\//.test(r.citation) && <> (<a href={r.citation} target="_blank" rel="noreferrer">source</a>)</>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

    </>
  );
  const logBlocks = (
    <>
      {/* ---- Settling log ---- */}
      <section className="tr-section">
        <SectionHeader label="Settling log" />
        <SettlingLog weeks={q?.weeks || []} firstCommit={q?.firstCommit} pilotNote={view.pilotLine} />
      </section>

      {/* ---- Ledger of changed reads (the living-analysis loop) ---- */}
      <section className="tr-section">
        <SectionHeader label="Ledger of changed reads">
          <span className="tr-section-tag">self-correcting analysis</span>
        </SectionHeader>
        <p className="tr-section-sub">
          Our country and story reads update as news arrives. When a <em>conclusion</em> moves — a risk level,
          a trajectory — we record what changed and ground the <em>why</em> in a real, cited event. Never a silent
          overwrite. This is the public log of those corrections.
        </p>
        <CorrectionsLedger />
      </section>

    </>
  );
  const endBlocks = (
    <>
      {/* ---- Published methodology ---- */}
      <section className="tr-section tr-method">
        <h2>How this works</h2>
        <ol className="tr-method-list">
          <li>
            <strong>Each question carries its own probability and a named source, fixed when it is published.</strong>{' '}
            A forecast trigger becomes a yes/no question with the probability we gave that event alone and the
            public record that will settle it. The record is written once and can&apos;t be edited or quietly deleted; a
            correction is a new question.
          </li>
          <li>
            <strong>A random sample is locked each week, in advance.</strong> Before a week starts we publish a
            commitment (a hash of a secret seed). After the week closes we reveal the seed; up to {method.K} questions
            are ranked by a hash of the seed and the question, at most one per story. Anyone can re-run the
            draw (&ldquo;Verify this draw&rdquo;). Only questions with a lead time of {method.leadDays[0]} to {method.leadDays[1]} days are eligible; the rest are
            published but not scored.
          </li>
          <li>
            <strong>Resolved with sources by an automated resolver.</strong> A resolver that is not shown the
            probability writes each verdict with a quoted passage and a link; the operator spot-checks a sample and can
            correct any one, in the open. A YES needs a source,
            a NO is only allowed after the deadline plus {method.graceDays} days, and anything that cannot be judged is marked{' '}
            <em>void</em> with a reason, published, and excluded from the score. A question that only a gap in our own
            record keeps from a NO is marked void (&ldquo;gap in our record&rdquo;), never NO.
          </li>
          <li>
            <strong>Scored against a plain guess.</strong> Brier score next to the score of guessing the overall
            base rate every time, with an interval resampled by story. No accuracy is shown before 150 questions are
            resolved, and calibration by probability band only after 400 over six months.
          </li>
          <li>
            <strong>The July pilot is archived, not scored.</strong> Its {view.pilotCount} resolved triggers were
            checked once, on {fmtDay(view.lastResolvedAt)}, against a method — scoring a trigger at its parent
            scenario&apos;s probability — that is not defensible as calibration. They stay on file as
            examples but never feed the accuracy figure.
            {eraCutFrom && legacyPredictionsExcluded ? (
              <> Separately, <strong>{legacyPredictionsExcluded}</strong> even earlier predictions predate the
              current capture methodology entirely and are excluded from scoring on file for the same reason:
              trigger-generation defects, kept rather than cherry-picked.</>
            ) : null}
          </li>
        </ol>
      </section>

      <section className="tr-support">
        <p>
          Keeping forecasts honest — logging every prediction, checking the weekly samples, publishing the score even when
          it&apos;s unflattering — is the work. Reading stays <strong>free for everyone</strong>: every forecast, every
          score, and the latest correction on each read. An optional <Link to="/membership">membership</Link> funds this
          work and adds the depth — the full correction history and the complete corrections ledger.
        </p>
      </section>

    </>
  );

  return (
    <div className="tr-page">
      <header className="tr-head">
        <PageLine>Did what we watched happen? We count only checked forecasts.</PageLine>
        <h1>Accountability</h1>
        <p className="tr-sub">
          We keep score on ourselves. Every forecast is logged the moment it&apos;s made with dated,
          falsifiable triggers; every read that changes is corrected in the open with the event that moved it.
          Only the questions drawn into a weekly sample count toward the score; the others are published but not scored.
          This page is the running record — the forecasts scored, and the analysis corrected — not a marketing claim.
        </p>
        <p className="tr-textlink"><Link to={`${ROUTE.trackRecord}/text`} className="gp-hit">Read as text →</Link></p>
      </header>

      {isPhone ? (
        <>
          <PhoneTabs tabs={PHONE_TABS} active={phoneTab} onChange={setPhoneTab} label="Track record view" idBase="tr" />
          {phoneTab === 'read' && <div {...phonePanelProps('tr', 'read')}>{readBlocks}{endBlocks}</div>}
          {phoneTab === 'map' && <div {...phonePanelProps('tr', 'map')}>{mapBlocks}</div>}
          {phoneTab === 'log' && <div {...phonePanelProps('tr', 'log')}>{logBlocks}</div>}
        </>
      ) : (
        <>
          {readBlocks}
          {mapBlocks}
          {logBlocks}
          {endBlocks}
        </>
      )}
    </div>
  );
}
