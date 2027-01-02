import { useMemo, useState, useEffect } from 'react';
import { storySteps } from '@/features/threads/lib/storySteps.js';
import { differsFromStep } from '@/shared/lib/storyReports.js';
import { useParams, Link, useSearchParams, useLocation } from 'react-router';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';
import ShareButtons from '@/shared/ui/ShareButtons';
import { useWeeklyArchive } from '@/features/threads/hooks/useWeeklyArchive';
import { useNarrativeThread } from '@/features/threads/hooks/useNarrativeThread';
import { useStoryAnalysis } from '@/features/threads/hooks/useStoryAnalysis';
import { distinctTargets } from '@/features/threads/lib/webIndexLinks.js';
import { rollupSources, rollupCounts } from '@/features/threads/lib/sourceRollup.js';
import { formatDateLabel } from '@/shared/lib/dateUtils';
import CompactTimeline from '@/features/threads/components/CompactTimeline';
import { tierFromScore, tierLabel, deriveHeadline } from '@/shared/lib/riskTiers';
import { rootCauseSteps } from '@/shared/lib/rootCause';
import CopyBriefing, { formatThreadBriefing } from '@/shared/ui/CopyBriefing';
import { SaveButton } from '@/shared/ui/SaveButton';
import EditorialShell from '@/shared/ui/EditorialShell';
import RiskScorecard from '@/shared/ui/risk/RiskScorecard';
import StatusStrip from '@/shared/ui/StatusStrip';
import SourceRobustness from '@/shared/ui/SourceRobustness';
import ThreadForecast from '@/features/threads/components/ThreadForecast';
import { useThreadForecast } from '@/features/threads/hooks/useThreadForecast';
import StoryMode from '@/features/threads/components/StoryMode';
import PhoneStoryMode from '@/features/threads/components/PhoneStoryMode';
import { useIsPhone } from '@/shared/hooks/useIsPhone';
import { useStoryLinks } from '@/features/threads/hooks/useStoryLinks';
import StoryLinkNote from '@/features/threads/components/StoryLinkNote.jsx';
import FedIntoList, { FedIntoToggle } from '@/features/threads/components/FedIntoList';
import SharedActorsList from '@/features/threads/components/SharedActorsList';
import { buildChapters, shortDate } from '@/features/threads/lib/storyMode';
import { buildThreads, daysWithNews } from '@/features/threads/lib/storyGroups';
import '@/features/threads/WeeklyPage.css';
import '@/features/threads/ThreadPage.css';
import { safeWhy, safeTriggerEvent } from '@/shared/lib/driftNote.js';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import AsOf from '@/shared/ui/AsOf.jsx';
import { ROUTE, mapHref, storyHref } from '@/shared/lib/links.js';
import CategoryTag from '@/shared/ui/CategoryTag.jsx';
import Button from '@/shared/ui/Button.jsx';
import WrittenLate from '@/shared/ui/WrittenLate.jsx';
import EntryRole from '@/shared/ui/EntryRole.jsx';
import { useThemes, boardOfStory } from '@/features/board';
import StoryLife from '@/features/threads/components/StoryLife.jsx';
import { StoryName, storyName } from '@/shared/ui/StoryCard.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import Tabs, { tabPanelProps } from '@/shared/ui/Tabs.jsx';
import TierChip from '@/shared/ui/TierChip.jsx';
import { SITE_TITLE } from '@/shared/lib/siteTitle.js';
import { plusMore } from '@/shared/lib/plusMore.js';

function humanizeThreadId(id) {
  return (id || '')
    .replace(/^thread-/, '')
    .replace(/-[a-f0-9]{4,}$/, '')
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ') || 'Story';
}

const DRIFT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function driftDay(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${DRIFT_MONTHS[+m[2] - 1]} ${+m[3]}` : s;
}
function driftClean(s) {
  return String(s || '').replace(/\bevent\s*\[\d+\]/gi, 'the cited event').replace(/\s*\[\d+\]/g, '').trim();
}

function RailBlock({ label, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="tp-ai-block">
      <SectionHeader as="h3" label={label}>
        <Button variant="icon" compact label={open ? `Hide ${label}` : `Show ${label}`} aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {open ? '▴' : '▾'}
        </Button>
      </SectionHeader>
      {open && <div className="tp-ai-block-body">{children}</div>}
    </div>
  );
}

function OverviewSection({ label, count, unit, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`tp-ov-sec${open ? ' open' : ''}`}>
      <button type="button" className="tp-ov-head" aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span className="tp-ov-lbl">
          {label}{count != null && <span className="tp-ov-count">{count}{unit ? ` ${unit}` : ''}</span>}
        </span>
        <span className={`tp-ov-chev${open ? ' open' : ''}`} aria-hidden="true">▾</span>
      </button>
      {open && <div className="tp-ov-body">{children}</div>}
    </div>
  );
}

function ClampText({ text, threshold = 360 }) {
  const [expanded, setExpanded] = useState(false);
  const long = (text || '').length > threshold;
  return (
    <>
      <p className={`tp-ov-text${long && !expanded ? ' clamp' : ''}`}>{text}</p>
      {long && (
        <button type="button" className="tp-ov-more" onClick={() => setExpanded(e => !e)}>
          {expanded ? 'Show less ▴' : 'Read more ▾'}
        </button>
      )}
    </>
  );
}

function relatedRow(t) {
  return (
    <EntityLink kind="story" key={t.threadId} id={t.threadId} topic={{ title: t.title, category: t.category, regions: t.regions ? [...t.regions] : undefined }} className="tp-related">
      <div className="tp-related-kicker">
        {[...t.regions].slice(0, 2).join(' · ')}{plusMore([...t.regions], 2)} · {t.category?.toUpperCase()}
      </div>
      <div className="tp-related-title">{t.title.length > 65 ? t.title.slice(0, 65) + '…' : t.title}</div>
      <div className="tp-related-meta">{t.count} events</div>
    </EntityLink>
  );
}

function formatDateRange(from, to) {
  if (!from) return '';
  const a = formatDateLabel(from);
  if (!to || from === to) return a;
  return `${a} — ${formatDateLabel(to)}`;
}

export default function ThreadPage() {
  const { threadId } = useParams();
  const { state } = useLocation();
  const selection = state?.todayStep;
  const [searchParams, setSearchParams] = useSearchParams();
  const fromCountry = searchParams.get('from') === 'country' ? searchParams.get('country') : null;
  const { entries: narrativeEntries, title: viewTitle, stamp, loading: threadLoading, error: threadError, refetch: refetchThread } = useNarrativeThread(threadId);
  const { dayMap, titles, sortedDates } = useWeeklyArchive();
  const requestedTab = searchParams.get('tab');
  const allowedTabs = ['overview', 'timeline', 'actors', 'sources'];
  const contentTab = allowedTabs.includes(requestedTab) ? requestedTab : 'overview';
  const isPhone = useIsPhone();
  const readFull = requestedTab != null;
  const showStoryMode = !readFull;
  const setTab = (tab) => setSearchParams((p) => {
    const next = new URLSearchParams(p);
    if (tab) next.set('tab', tab); else next.delete('tab');
    return next;
  }, { state });

  const weeklyTitle = useMemo(
    () => (viewTitle || !dayMap || !sortedDates ? null : buildThreads(dayMap, sortedDates, Date.now(), titles).threads.find((t) => t.threadId === threadId)?.latestTitle) || null,
    [viewTitle, dayMap, titles, sortedDates, threadId],
  );

  const thread = useMemo(() => {
    if (!narrativeEntries || !narrativeEntries.length) return null;
    const entries = [...narrativeEntries].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const allRegions = new Set();
    for (const entry of entries) for (const r of (entry.regions || [])) allRegions.add(r);
    const sourceRollup = rollupSources(entries);
    const dates = [...new Set(entries.map(e => e.date))].sort();
    return {
      threadId,
      latestTitle: viewTitle || weeklyTitle,
      entries,
      articleCount: entries.length,
      regions: [...allRegions],
      sourceRollup,
      allSources: sourceRollup.map((r) => r.name),
      dateRange: { from: dates[0], to: dates[dates.length - 1] },
      dates,
      dayCount: dates.length,
    };
  }, [narrativeEntries, threadId, viewTitle, weeklyTitle]);

  const { analysis, loading: analysisLoading, error: analysisError, refetch: refetchAnalysis } = useStoryAnalysis(threadId);
  const category = thread?.entries[0]?.category?.toLowerCase();

  const relatedThreads = useMemo(() => {
    if (!dayMap || !thread) return { sameCategory: [], sameRegion: [] };
    const threadMap = {};
    for (const date of sortedDates) {
      for (const e of (dayMap[date]?.entries || [])) {
        if (!e.threadId || e.threadId === threadId) continue;
        if (!threadMap[e.threadId]) {
          threadMap[e.threadId] = {
            threadId: e.threadId,
            title: e.title,
            category: (e.category || 'other').toLowerCase(),
            regions: new Set(),
            count: 0,
          };
        }
        threadMap[e.threadId].count++;
        for (const r of (e.regions || [])) threadMap[e.threadId].regions.add(r);
      }
    }
    const all = Object.values(threadMap).filter(t => t.count >= 2);
    const sameCategory = all
      .filter(t => t.category === category)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    const threadRegionSet = new Set(thread.regions);
    const sameRegion = all
      .filter(t => t.category !== category && [...t.regions].some(r => threadRegionSet.has(r)))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
    return { sameCategory, sameRegion };
  }, [dayMap, sortedDates, threadId, category, thread]);

  const sourceRollup = thread?.sourceRollup || [];
  const sourceCounts = rollupCounts(sourceRollup);

  const forecastTopicIds = useMemo(
    () => (thread || threadLoading ? [...new Set((thread?.entries || []).map(e => e.topicId).filter(Boolean))] : null),
    [thread, threadLoading]
  );
  const { snapshot: forecast, loading: forecastLoading } = useThreadForecast(forecastTopicIds, threadId);
  const hasForecast = !!(forecast && forecast.scenarios?.length);
  const aliasId = stamp?.id && stamp.id !== threadId ? stamp.id : null;
  const { themes } = useThemes();
  const board = useMemo(() => boardOfStory(themes, [threadId, aliasId]), [themes, threadId, aliasId]);

  const storyLinks = useStoryLinks(threadId, thread?.regions);
  const { fedInto: fedIntoRaw, fedFrom: fedFromRaw, shared: sharedRaw = [], hiddenOlder = 0, provenance = null, loading: fedLoading, note: linkNote } = storyLinks;
  const linkStory = useMemo(() => ({ id: threadId, category: category || null }), [threadId, category]);
  const fedInto = fedLoading ? [] : fedIntoRaw;
  const fedFrom = fedLoading ? [] : fedFromRaw;
  const sharedActors = fedLoading ? [] : sharedRaw;
  const chaptersOldestFirst = useMemo(() => {
    if (!thread) return [];
    return [...thread.entries].reverse();
  }, [thread]);
  const chapters = useMemo(
    () => buildChapters(chaptersOldestFirst, analysis?.entryShortTitles, analysis?.inflectionTopicId),
    [chaptersOldestFirst, analysis],
  );

  const displayTitle = thread?.latestTitle || humanizeThreadId(threadId);
  const name = storyName(stamp?.name, displayTitle);
  const headTitle = name || displayTitle;
  const titleKnown = !!(thread?.latestTitle || stamp?.name);
  useEffect(() => {
    document.title = titleKnown ? `${headTitle} — Story | Global Perspectives` : SITE_TITLE;
  }, [titleKnown, headTitle]);

  if (threadLoading) return <BootLoader variant="inline" label="Loading story" text="Loading story" />;

  if (!thread) {
    if (analysisLoading || forecastLoading) return <BootLoader variant="inline" label="Loading analysis" text="Loading analysis" />;
    if (threadError || analysisError) {
      return (
        <div className="tp-page tp-notfound">
          <h3 className="tp-notfound-h">This story could not be loaded</h3>
          <p className="tp-notfound-p">The link is fine; the story did not load just now.</p>
          <Button compact onClick={() => { if (threadError) refetchThread(); if (analysisError) refetchAnalysis(); }}>Try again</Button>
          <Link to={ROUTE.stories} className="tp-notfound-link">← Back to Stories</Link>
        </div>
      );
    }
    if (analysis || hasForecast) {
      const fallbackTitle = humanizeThreadId(threadId);
      return (
        <div className="container tp-fallback">
          <div className="tp-fallback-crumbs">
            <Link to={ROUTE.map}>← Home</Link>
          </div>
          <h1 className="tp-fallback-h1">{fallbackTitle}</h1>
          <p className="tp-fallback-dek">
            {analysis
              ? <>Full timeline isn&apos;t available for this story (it&apos;s aged out of the 90-day window), but here&apos;s the analysis we have.</>
              : <>No steps are on record for this story. Here is the forecast we have for it.</>}
          </p>

          {(analysis?.storyArc || analysis?.trajectory) && (
            <div className="tp-fallback-analysis">
              {analysis.storyArc && (
                <>
                  <SectionHeader label="Story" />
                  <p className="tp-fallback-text">{analysis.storyArc}</p>
                </>
              )}
              {analysis.trajectory && (
                <>
                  <SectionHeader label="What's next" />
                  <p className="tp-fallback-text">{analysis.trajectory}</p>
                </>
              )}
            </div>
          )}
          <ThreadForecast snapshot={forecast} />
        </div>
      );
    }
    return (
      <div className="tp-page tp-notfound">
        <h3 className="tp-notfound-h">Story not found</h3>
        <p className="tp-notfound-p">This story may have expired or the link may be incorrect.</p>
        <Link to={ROUTE.stories} className="tp-notfound-link">← Back to Stories</Link>
      </div>
    );
  }

  const inflectionEntry = analysis?.inflectionTopicId
    ? thread.entries.find(e => e.topicId === analysis.inflectionTopicId)
    : null;

  const statusStats = [
    analysis?.riskScore != null && { value: tierLabel(tierFromScore(analysis.riskScore)), unit: 'risk' },
    { value: thread.entries.length, unit: 'steps' },
    { value: thread.allSources.length, unit: 'sources' },
    thread.regions.length > 0 && { value: thread.regions.slice(0, 3).join(' · ') + plusMore(thread.regions, 3), unit: '' },
  ].filter(Boolean);

  const inflectionLabel = inflectionEntry
    ? `⚑ INFLECTION · ${formatDateLabel(inflectionEntry.date).toUpperCase()}`
    : null;

  const leftRail = (
    <div className="tp-left">
      <div className="tp-left-crumbs">
        <Link to={ROUTE.stories}>Stories</Link>
        <span className="tp-crumb-sep">/</span>
        {category && <Link to={`${ROUTE.stories}?category=${encodeURIComponent(category)}`}>{category}</Link>}
        {category && <span className="tp-crumb-sep">/</span>}
        <span>{headTitle.length > 20 ? headTitle.slice(0, 20) + '…' : headTitle}</span>
      </div>

      {relatedThreads.sameCategory.length > 0 && (
        <>
          <SectionHeader as="h3" label="Related stories" />
          {relatedThreads.sameCategory.map(relatedRow)}
        </>
      )}

      {relatedThreads.sameRegion.length > 0 && (
        <>
          <SectionHeader as="h3" label="Watching · region" className="tp-left-sec" />
          {relatedThreads.sameRegion.map(relatedRow)}
        </>
      )}
    </div>
  );

  const hasDrift = !!safeWhy(analysis?.driftNote);
  const hasGrounding = analysis?.groundingSources?.length > 0;
  const hasScorecard = !!analysis && deriveHeadline(analysis).axes.length > 0;
  const hasSignalRail = hasForecast || hasDrift || hasGrounding || hasScorecard;
  const rightRail = hasSignalRail && (
    <div className="tp-ai-rail">
      <div className="tp-ai-hd">
        <div className="tp-ai-hd-label"><span className="tp-ai-dot" />Live Signals</div>
        <span className="tp-ai-model">AI</span>
      </div>
      <div className="tp-ai-body">
        <ThreadForecast snapshot={forecast} />
        <RiskScorecard record={analysis} />
        {hasDrift && (
          <div className="tp-ai-block tp-ai-drift">
            <SectionHeader as="h3" label={`What changed${analysis.driftNote.since ? ` · since ${driftDay(analysis.driftNote.since)}` : ''}`} />
            {safeTriggerEvent(analysis.driftNote)?.title && (
              <div className="tp-ai-drift-because">↳ Because: <b>{safeTriggerEvent(analysis.driftNote).title}</b></div>
            )}
            <p className="tp-ai-text">{driftClean(safeWhy(analysis.driftNote))}</p>
          </div>
        )}
        {hasGrounding && (
          <RailBlock label="Live Web Evidence" defaultOpen={!hasForecast && !hasDrift}>
            {analysis.groundingSources.slice(0, 3).map((s, i) => (
              <div key={i} className="tp-grounding-card">
                <div className="tp-grounding-title">{s.title}</div>
                {s.snippet && <div className="tp-grounding-snippet">{s.snippet.slice(0, 120)}{s.snippet.length > 120 ? '…' : ''}</div>}
                <div className="tp-grounding-meta">{s.source}{s.age ? ` · ${s.age}` : ''}</div>
              </div>
            ))}
          </RailBlock>
        )}
      </div>
      <div className="tp-ai-foot">
        <span>AI-generated · live signals</span>
        <AsOf generatedAt={analysis?.generatedAt} />
      </div>
    </div>
  );

  const hasOverview = !!(analysis && (
    analysis.storyArc || analysis.trajectory || rootCauseSteps(analysis.rootCauseChain).length || analysis.watchQuestions?.length
  ));

  const contentTabs = [
    hasOverview && { key: 'overview', label: 'Overview' },
    { key: 'timeline', label: 'Timeline', count: thread.entries.length },
    analysis?.keyActors?.length > 0 && { key: 'actors', label: 'Actors', count: analysis.keyActors.length },
    sourceRollup.length > 0 && { key: 'sources', label: 'Sources', count: sourceRollup.length },
  ].filter(Boolean);

  const activeTab = contentTabs.some(t => t.key === contentTab) ? contentTab : (contentTabs[0]?.key || 'timeline');

  const steps = storySteps(thread.entries, stamp);
  const newest = steps.at(-1);
  const stepId = searchParams.get('step');
  const selected = (stepId && steps.find(e => (e.eventId || e.topicId) === stepId)) || newest;
  const selectedId = selected?.eventId || selected?.topicId;
  const shareTitle = selected?.title || headTitle;
  const selectStep = (id) => {
    const next = new URLSearchParams(searchParams);
    next.set('step', id);
    setSearchParams(next, { state, replace: true, preventScrollReset: true });
  };
  const todayStep = selection?.storyId === threadId && differsFromStep(selection, newest) ? selection : null;
  const topbarActions = (
    <div className="tp-topbar-right">
      <Link to={mapHref({ story: threadId })} className="tp-analyze-link gp-hit" title="Show this story on the map">
        Show on map
      </Link>
      <ShareButtons path={storyHref(thread.threadId, { step: selectedId })} title={shareTitle} preview={{ t: shareTitle, n: thread.articleCount, d: thread.dayCount, r: thread.regions, c: category }} />
      <CopyBriefing getText={() => formatThreadBriefing(thread, analysis, name, newest, todayStep, selected)} />
      <SaveButton itemType="thread" itemId={threadId} metadata={{ title: headTitle, category }} />
      {readFull && (
        <Button compact onClick={() => setTab(null)}>← Story mode</Button>
      )}
    </div>
  );
  return (
    <div className={`tp-page${showStoryMode ? ' tp-page-story' : ''}`}>

      <div className="tp-topbar">
        <Link to={ROUTE.map} className="gp-hit">Home</Link>
        <span className="tp-topbar-sep">/</span>
        {fromCountry ? (
          <>
            <EntityLink kind="country" id={fromCountry} className="gp-hit">{fromCountry}</EntityLink>
            <span className="tp-topbar-sep">/</span>
          </>
        ) : (
          <>
            <Link to={ROUTE.stories} className="gp-hit">Stories</Link>
            <span className="tp-topbar-sep">/</span>
          </>
        )}
        <span className="tp-topbar-current">{headTitle.length > 48 ? headTitle.slice(0, 48) + '…' : headTitle}</span>
        {!(isPhone && showStoryMode) && topbarActions}
      </div>

      {showStoryMode ? (
        <>
        <StoryLife key={`life-${threadId}`} steps={steps} selectedStep={selected} onSelectStep={selectStep} todayStep={todayStep} thread={thread} stamp={stamp} analysis={analysis} displayTitle={displayTitle} name={name} category={category} isPhone={isPhone} actions={isPhone ? topbarActions : null} forecast={forecast} threadId={threadId} aliasId={aliasId} board={board} />
        {isPhone ? (
          <PhoneStoryMode
            key={threadId}
            thread={thread}
            analysis={analysis}
            forecast={forecast}
            displayTitle={displayTitle}
            category={category}
            links={storyLinks}
            onReadFull={() => setTab('overview')}
          />
        ) : (
          <StoryMode
            key={threadId}
            thread={thread}
            analysis={analysis}
            forecast={forecast}
            displayTitle={displayTitle}
            category={category}
            links={storyLinks}
            onReadFull={() => setTab('overview')}
          />
        )}
        </>
      ) : (
      <EditorialShell
        strip={
          <StatusStrip
            label={inflectionLabel ? '⚑ INFLECTION' : 'LIVE'}
            stats={statusStats}
            updatedAt={analysis?.generatedAt}
          />
        }
        left={leftRail}
        right={rightRail}
      >
        <div className="tp-hd">
          <div className="tp-hd-kicker">
            <CategoryTag category={category} />
            <SourceRobustness outlets={thread.allSources.length} size="md" />
            Story · {daysWithNews(thread.dayCount)}
          </div>
          <h1 className="tp-hd-h1">{name ? <StoryName name={name} /> : displayTitle}</h1>
          {analysis?.storyArc && (
            <p className="tp-hd-dek">
              {analysis.storyArc.split(/[.!?]/)[0].trim()}.
            </p>
          )}
          <div className="tp-hd-meta">
            <span>{formatDateRange(thread.dateRange.from, thread.dateRange.to)}</span>
            {category && <span>Category <b>{thread.entries[0]?.category}</b></span>}
            {thread.regions.length > 0 && (
              <span>
                Countries{' '}
                <b>
                  {thread.regions.map((r, i) => (
                    <span key={r}>{i > 0 && ', '}<EntityLink kind="country" id={r}>{r}</EntityLink></span>
                  ))}
                </b>
              </span>
            )}
          </div>
        </div>

        <div className="tp-stats">
          <div className="tp-stat">
            <div className="tp-stat-k">How serious</div>
            <div className="tp-stat-v tp-stat-v--chip">
              <TierChip tier={tierFromScore(analysis?.riskScore)} />
            </div>
            <div className="tp-stat-d">{analysis?.riskScore != null ? `${analysis.riskScore} / 100` : 'not scored yet'}</div>
          </div>
          <div className="tp-stat">
            <div className="tp-stat-k">Steps</div>
            <div className="tp-stat-v">{thread.entries.length}</div>
            <div className="tp-stat-d">{inflectionEntry ? '1 inflection' : 'no inflection'}</div>
          </div>
          <div className="tp-stat">
            <div className="tp-stat-k">Sources</div>
            <div className="tp-stat-v">{thread.allSources.length}</div>
            <div className="tp-stat-d">{sourceCounts.primary} primary</div>
          </div>
          <div className="tp-stat">
            <div className="tp-stat-k">Sentiment</div>
            <div className="tp-stat-v">
              {analysis?.sentiment != null ? (analysis.sentiment > 0 ? '+' : '') + analysis.sentiment.toFixed(1) : '—'}
            </div>
            <div className="tp-stat-d">−1 to +1</div>
          </div>
        </div>

        <Tabs idBase="tp" label="Story evidence views" tabs={contentTabs} active={activeTab} onChange={setTab} className="tp-views" />
        <div className="tp-tabpanel" {...tabPanelProps('tp', activeTab)}>

        {activeTab === 'overview' && hasOverview && (
          <div className="tp-overview">
            <AsOf generatedAt={analysis.generatedAt} source="story analysis" className="tp-ov-asof" />
            {analysis.storyArc && (
              <OverviewSection label="Bottom line" defaultOpen>
                <ClampText text={analysis.storyArc} />
              </OverviewSection>
            )}
            {analysis.trajectory && (
              <OverviewSection label="What's next">
                <ClampText text={analysis.trajectory} />
              </OverviewSection>
            )}
            {rootCauseSteps(analysis.rootCauseChain).length > 0 && (
              <OverviewSection label="Root cause">
                {rootCauseSteps(analysis.rootCauseChain).map(step => (
                  <div key={step.key} className="tp-ov-step">
                    {step.label && <div className="tp-ov-step-label">{step.label}</div>}
                    <ClampText text={step.text} />
                  </div>
                ))}
              </OverviewSection>
            )}
            {fedInto.length > 0 && (
              <OverviewSection label="Feeds into" count={distinctTargets(fedInto)} unit="stories">
                <p className="tp-ov-text tp-ov-text--note">
                  Links are between stories; we don&apos;t know which event in this story drove each one.
                </p>
                <FedIntoList links={fedInto} direction="into" story={linkStory} />
              </OverviewSection>
            )}
            {fedFrom.length > 0 && (
              <OverviewSection label="Fed by" count={distinctTargets(fedFrom, 'sourceThreadId')} unit="stories">
                <FedIntoList links={fedFrom} direction="from" story={linkStory} />
              </OverviewSection>
            )}
            {sharedActors.length > 0 && (
              <OverviewSection label="Shares actors with" count={sharedActors.length}>
                <SharedActorsList rows={sharedActors} />
              </OverviewSection>
            )}
            {!fedLoading && provenance && (fedInto.length > 0 || fedFrom.length > 0 || sharedActors.length > 0) && (
              <p className="tp-ov-prov" data-testid="why-provenance">
                From analyses of {provenance.countries.join(' · ')}, as of {shortDate(provenance.asOf)}.
              </p>
            )}
            {!fedLoading && hiddenOlder > 0 && (
              <p className="tp-ov-prov" data-testid="why-hidden-older">
                {hiddenOlder} older {hiddenOlder === 1 ? 'link' : 'links'} hidden (their analyses are over 30 days old).
              </p>
            )}
            {fedInto.length === 0 && fedFrom.length === 0 && linkNote && (
              <div className="tp-ov-linknote"><StoryLinkNote note={linkNote} /></div>
            )}
            {analysis.watchQuestions?.length > 0 && (
              <OverviewSection label="What we watch next" count={analysis.watchQuestions.length}>
                <ul className="tp-watch-list">
                  {analysis.watchQuestions.map((q, i) => <li key={i}>{q}</li>)}
                </ul>
              </OverviewSection>
            )}
          </div>
        )}

        {activeTab === 'timeline' && (
          analysis && thread.dayCount > 1 ? (
            <CompactTimeline
              entries={thread.entries}
              entryShortTitles={analysis.entryShortTitles}
            />
          ) : thread.dayCount > 1 ? (
            <div className="tp-tl">
              {thread.entries.map((entry, i) => (
                <div key={entry.topicId || i} className={`tp-tl-row${entry.topicId === analysis?.inflectionTopicId ? ' inflect' : ''}`}>
                  <div className="tp-tl-date">{formatDateLabel(entry.date)}</div>
                  <div className="tp-tl-rail">
                    <div className={`tp-tl-node${entry.topicId === analysis?.inflectionTopicId ? ' inflect' : ''}`} />
                  </div>
                  <div className="tp-tl-body">
                    <div className="tp-tl-hl"><EntryRole role={entry.role} />{entry.title}</div>
                    <WrittenLate entry={entry} />
                    {entry.sources?.length > 0 && (
                      <div className="tp-tl-srcs">
                        {entry.sources.slice(0, 3).map((s, j) => (
                          <span key={j}>
                            <b>{s.source || 'Source'}</b>
                            {s.tier === 'secondary' && <span className="tp-tl-sec">secondary</span>}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : null
        )}
        {activeTab === 'timeline' && chapters.length > 0 && (fedInto.length > 0 || fedFrom.length > 0) && (
          <div className="tp-chapters-web">
            <SectionHeader as="h3" label="Chapters" />
            <p className="tp-chapters-note">
              CH1–CH{chapters.length} above group this story&apos;s own timeline. Links are between whole stories — we
              don&apos;t know which event in this story drove each one, so they&apos;re listed once below, not
              pinned to a chapter.
            </p>
            {fedInto.length > 0 && <FedIntoToggle label="Show linked news — feeds into" links={fedInto} direction="into" story={linkStory} />}
            {fedFrom.length > 0 && <FedIntoToggle label="Show linked news — fed in from earlier" links={fedFrom} direction="from" story={linkStory} />}
          </div>
        )}

        {activeTab === 'actors' && analysis?.keyActors?.length > 0 && (
          <div className="tp-actors-list">
            {analysis.keyActors.map((a, i) => (
              <div key={i} className="tp-actor-card">
                <div className="tp-actor-av">{(a.name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()}</div>
                <div className="tp-actor-body">
                  <div className="tp-actor-name">{a.name}</div>
                  <div className="tp-actor-role">{a.role}</div>
                </div>
                <div className="tp-actor-count">
                  <b>{a.mentionCount}</b>
                  <span>mentions</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'sources' && (
          <div className="tp-sources-list">
            <div className="tp-sources-hd">
              {sourceCounts.outlets} outlets · {sourceCounts.primary} primary · {sourceCounts.secondary} secondary
            </div>
            {sourceRollup.map((s, i) => (
              <div key={i} className="tp-source-row">
                <div className="tp-source-name">{s.name}</div>
                <div className="tp-source-count">{s.count} item{s.count !== 1 ? 's' : ''}</div>
                <div className={`tp-source-tier${s.tier === 'secondary' ? ' sec' : ''}`}>
                  {s.tier === 'secondary' ? 'Secondary' : 'Primary'}
                </div>
              </div>
            ))}
          </div>
        )}

        </div>

      </EditorialShell>
      )}
    </div>
  );
}
