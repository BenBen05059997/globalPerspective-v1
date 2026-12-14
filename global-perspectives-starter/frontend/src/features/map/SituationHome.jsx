import { useMemo, useCallback, useState, useEffect, useRef, useId, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams, Link } from 'react-router';
import { useWorld, useSituationDetail } from '@/features/map/hooks/useWorld.js';
import { useDailyBrief } from '@/shared/hooks/useDailyBrief.js';
import { usePausedSince } from '@/features/map/hooks/usePausedSince.js';
import { useWeeklyBrief } from '@/features/briefings';
import { useGeminiTopics } from '@/shared/data/useGeminiTopics.js';
import HudStatusLine from '@/features/map/components/HudStatusLine.jsx';
import { gdacsStatus } from '@/features/map/lib/gdacsStatus.js';
import HudBriefPanel from '@/features/map/components/HudBriefPanel.jsx';
import HudSensorPanel from '@/features/map/components/HudSensorPanel.jsx';
import Tabs, { tabPanelProps } from '@/shared/ui/Tabs.jsx';
import Button from '@/shared/ui/Button.jsx';
import TierChip from '@/shared/ui/TierChip.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import BottomSheet from '@/shared/ui/BottomSheet.jsx';
import { phoneSheetStopFor, mapScrollTop } from '@/features/map/lib/phoneSheet.js';
import { useIsPhone, PHONE_BREAKPOINT } from '@/shared/hooks/useIsPhone.js';
import { hudCompactSummary } from '@/features/map/lib/hudCompact.js';
import RadarMap from '@/shared/map/RadarMap.jsx';
import { iso3Name, buildLede, TIER_LABEL } from '@/shared/lib/situationLabels.js';
import { AXES, AXIS_LABELS } from '@/shared/lib/riskTiers.js';
import { freshnessState, olderLabel } from '@/shared/lib/freshness.js';
import { gdacsLevelBadge } from '@/shared/map/gdacsLevel.js';
import { changeNote, differingStoryTitle } from '@/features/map/lib/situationText.js';
import { storiesForShading } from '@/features/map/lib/storyShading.js';
import { defaultMapView, normalizeStoredView } from '@/shared/map/globeSpin.js';
import { usePeek } from '@/shared/hooks/usePeek.js';
import { peekData } from '@/shared/lib/peekData.js';
import StoryPeek from '@/shared/ui/StoryPeek.jsx';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';
import { endFullBoot } from '@/shared/ui/boot/staticBoot.js';
import { reportFetchError } from '@/shared/api/errorSink.js';
import { deriveBootSensors } from '@/features/map/lib/bootSensors.js';
import StoryCard from '@/features/map/components/StoryCard.jsx';
import OrientationBanner from '@/features/map/components/OrientationBanner.jsx';
import FoldRow from '@/shared/ui/FoldRow.jsx';
import StoryList from '@/features/map/components/StoryList.jsx';
import OtherAlerts, { RedAlertLines } from '@/features/map/components/OtherAlerts.jsx';
import MapLegend from '@/features/map/components/MapLegend.jsx';
import { useWebIndex, deriveFromIndex } from '@/features/threads';
import { linkedStoryLines } from '@/features/map/lib/cardMentions.js';
import { buildLinkArcs } from '@/shared/map/storyLinkArcs.js';
import MapAbout from '@/features/map/components/MapAbout.jsx';
import { alertStackItems, alertEmptyText, alertStackNote, alertRows } from '@/features/map/lib/alertStack.js';
import {
  threadStoryMap, storyIdOfAlert, withStoryLevels, storyRows, leadIdOf, pinGroups, isoDay,
} from '@/features/map/lib/firstScreen.js';
import { withLeadLighting } from '@/features/map/lib/leadLighting.js';
import { crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import { storyName } from '@/shared/ui/StoryCard.jsx';
import { markerKind, situationFreshness } from '@/shared/map/legend.js';
import { storyHref, countryHref } from '@/shared/lib/links.js';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import {
  situationForFocus, topicForStory, situationForThread, topicFromWebIndex, countryForParam, countryCardName, isUnknownCountryCode, withFocusOutline,
} from '@/features/map/lib/deepLinks.js';
import { useCountryRiskLayer } from '@/features/map/hooks/useCountryRiskLayer.js';
import { riskPeekData } from '@/shared/map/countryRiskLayer.js';
import HudCountryRiskFeed from '@/features/map/components/HudCountryRiskFeed.jsx';
import { CountryCardV2 } from '@/features/countries';
import { normalizeLayer, DEFAULT_LAYER } from '@/features/map/lib/layerMode.js';
import '@/features/map/SituationHome.css';
import { SITE_TITLE } from '@/shared/lib/siteTitle.js';

const KINDS_IN_KEY_BELOW = 1100; // px: below it the promise box takes the phone form (see kindsInKey)
// Phone map height: a share of the screen height with a floor (first-screen BOARD ruling: the card's level, title and last-change
// line must show without scrolling at 360 x 640). One pair, so a change is one line.
const PHONE_MAP_SHARE = 0.25;
const PHONE_MAP_MIN = 150; // px
const phoneMapHeight = (h) => Math.max(PHONE_MAP_MIN, Math.round(h * PHONE_MAP_SHARE));
// A desktop viewport this tall or less has a short column: the lead's card takes its compact form (SPEC §11.1).
const SHORT_COLUMN_MAX = 820; // px

// deck.gl is heavy — code-split so it loads only on this route.
const SituationMap3D = lazy(() => import('@/shared/map/SituationMap3D.jsx'));

function canUse3D() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}
const USE_3D = typeof window !== 'undefined' && canUse3D();

// The boot screen is a once-per-page-load thing: after it has opened the console, coming back to `/`
// from another page in the same session re-mounts the console without showing it again.
let bootShown = false;

// One shared empty list for map props: an inline `[]` is a new array every render, which re-ran the
// radar/globe draw effect on every render and dropped keyboard focus from the SVG nodes.
const NO_ITEMS = [];

const GONE_TEXT = 'That situation is no longer being tracked — it may have closed since the link was shared.';
const FEED_UNAVAILABLE_TEXT = 'The situation feed is unavailable right now.';
const STORY_UNAVAILABLE_TEXT = 'Stories could not be loaded right now, so this link cannot be opened.';
const STORY_GONE_TEXT = 'That story is not on the map: it is not in today’s stories, has no situation, and is not in the story-web index.';
const BACK_TEXT = '← Today’s stories';
const ALL_IN_STORIES_TEXT = 'Every alert on the map is linked to a story in the list.';
const STATE_LABEL = { emerging: 'New', escalating: 'Getting worse', peak: 'Ongoing', cooling: 'Easing', closed: 'Ended' };
const TIER_WEIGHT = { high: 3, elevated: 2, moderate: 1, low: 0 };

function fmtAgo(iso) {
  if (!iso) return '—';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
}
function fmtIn(iso) {
  if (!iso) return '';
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (mins <= 0) return 'shortly';
  if (mins < 60) return `in ${mins} min`;
  return `in ${Math.floor(mins / 60)}h`;
}
function fmtSince(iso) {
  const d = new Date(iso); const days = (Date.now() - d.getTime()) / 86400000;
  if (days < 1) return 'earlier today';
  if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function fmtShortDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// A merged situation (several story threads) keeps the oldest member's threadId, which is not the story its label names; the
// tracker now writes `leadThreadId`, the story the label names (CONTRACT). Link that; a merged one without it gets no link.
const isMerged = (s) => s?.threadIds?.length > 1;
const storyLinkId = (s) => s?.leadThreadId || (s?.threadId && !isMerged(s) ? s.threadId : null);

// Structured metrics for the detail panel. VS-PRIOR / outlet count are carried inside the
// tracker's `what_changed` string today ("5 outlets · coverage 1.67× prior"); parse them here
// so the metric row works now, and prefer the structured evidence fields when present.
function metricsFor(selected, ev) {
  const wc = selected?.what_changed || '';
  const outlets = ev.outlets ?? (wc.match(/(\d+)\s+outlets?/)?.[1] != null ? Number(wc.match(/(\d+)\s+outlets?/)[1]) : null);
  const spread = (selected?.iso3_affected?.length) || (ev.spread_new_iso3?.length) || null;
  let ratio = ev.coverage_ratio ?? null;
  if (ratio == null) { const m = wc.match(/coverage\s+([\d.]+)\s*[×x]/i); if (m) ratio = Number(m[1]); }
  return { outlets, spread, ratio };
}

// "Also reported as": the other titles of the stories the tracker grouped into this situation (the lead
// story's title is the heading). A disclosure, collapsed by default; nothing is drawn when there are none.
function AlsoReported({ titles }) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (!Array.isArray(titles) || !titles.length) return null;
  return (
    <div className="sh-also">
      <button type="button" className="sh-also-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
        <span>Also reported as</span>
        <span className="sh-also-count">{titles.length}</span>
        <span aria-hidden="true" className="sh-also-caret">{open ? '▾' : '▸'}</span>
      </button>
      <ul id={listId} className="sh-also-list" hidden={!open}>
        {titles.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  );
}

// SituationDetail — the situation half of the rail (M2–M6), factored out in M7 so the exact same
// markup can render inside the phone bottom sheet (showBack=false there — the sheet's own
// Collapse/Close buttons replace the "back" affordance) without duplicating it.
function SituationDetail({ selected, fromStoryTitle = null, fromStoryId = null, ev, isGdacs, m, affected, detailStatus = 'ready', onBack, showBack = true }) {
  return (
    <div className="sh-detail">
      {showBack ? (
        <button className="sh-back" onClick={onBack}>{BACK_TEXT}</button>
      ) : null}
      <div className="sh-detail-head">
        <span className="sh-meta-row">
          <TierChip tier={selected.tier} />
          <span className="sh-axis" style={{ color: `var(--hue-${selected.axis})` }}>{AXIS_LABELS[selected.axis] || selected.axis}</span>
          <span className="sh-statelbl">{STATE_LABEL[selected.state] || selected.state}</span>
          {isGdacs ? <span className="sh-prov">UN/EU GDACS</span>
            : (selected.escalating ? <span className="sh-esc">▲ escalating</span> : null)}
        </span>
        <h2 className="sh-detail-title">{selected.verb_label}</h2>
        {fromStoryTitle ? <p className="sh-fromstory">From the story: <EntityLink kind="story" id={fromStoryId} topic={{ title: fromStoryTitle }}>{fromStoryTitle}</EntityLink></p> : null}
        <div className="sh-substamp">
          {isGdacs && ev.gdacs_severity_text ? <span>{ev.gdacs_severity_text}</span> : (changeNote(selected) ? <span>{changeNote(selected)}</span> : null)}
          <span className="sh-dim"> · first seen {fmtAgo(selected.opened_at)} · updated {fmtAgo(selected.last_change_at)}</span>
        </div>
      </div>

      {affected.length ? (
        <div className="sh-affected">
          <SectionHeader as="h3" label="Affected" />
          <span className="sh-chips">{affected.slice(0, 5).map((c) => <EntityLink key={c} kind="country" id={c} className="sh-country">{iso3Name(c)}</EntityLink>)}
            {affected.length > 5 ? <span className="sh-country sh-more">+{affected.length - 5}</span> : null}</span>
        </div>
      ) : null}

      {isGdacs ? null : <AlsoReported key={selected.id} titles={selected.also_reported_as} />}

      {isGdacs ? (
        <>
          <dl className="sh-metrics">
            {(gdacsLevelBadge(selected, ev) || ev.gdacs_level) ? <div><dt>Alert level</dt><dd className="sh-alert">{gdacsLevelBadge(selected, ev) || ev.gdacs_level}</dd></div> : null}
            {ev.gdacs_severity_text ? <div><dt>Severity</dt><dd>{ev.gdacs_severity_text.replace(/\s*\(.*\)$/, '')}</dd></div> : null}
            <div><dt>Type</dt><dd>{ev.category || selected.axis}</dd></div>
          </dl>
          <div className="sh-official">
            <SectionHeader as="h3" label="Official source" />
            {ev.gdacs_report_url
              ? <a className="sh-report" href={ev.gdacs_report_url} target="_blank" rel="noreferrer">Official UN/EU GDACS report →</a>
              : <span className="sh-report">UN/EU GDACS</span>}
            <span className="sh-dim">Global Disaster Alert and Coordination System</span>
          </div>
          <p className="sh-note">This alert is passed through from the GDACS feed unchanged. The tier comes from the reported hazard values, not from coverage — no AI analysis is generated at this level.</p>
        </>
      ) : (
        <>
          <dl className="sh-metrics">
            {m.outlets != null ? <div><dt>Outlets</dt><dd>{m.outlets}</dd></div> : null}
            {m.spread != null ? <div><dt>Spread</dt><dd>{`${m.spread} ${m.spread === 1 ? 'country' : 'countries'}`}</dd></div> : null}
            <div><dt>vs prior</dt><dd className={m.ratio && m.ratio >= 1.5 ? 'sh-hot' : ''}>{m.ratio ? `${m.ratio}×` : 'new'}</dd></div>
          </dl>
          {ev.headlines?.length ? (
            <div className="sh-evidence">
              <SectionHeader as="h3" label="Evidence" count={`${ev.headlines.length} shown`} />
              <ul className="sh-heads">
                {ev.headlines.slice(0, 6).map((h) => (
                  <li key={h.url}><a href={h.url} target="_blank" rel="noreferrer">{h.title}</a><span className="sh-src">{h.domain}</span></li>
                ))}
              </ul>
            </div>
          ) : detailStatus === 'loading' ? (
            <p className="sh-consolidating">Loading the evidence…</p>
          ) : detailStatus !== 'ready' ? (
            <p className="sh-consolidating">The evidence list is not available for this situation right now.</p>
          ) : (
            <p className="sh-consolidating">Coverage is still consolidating; {m.outlets ?? 'few'} source{m.outlets === 1 ? '' : 's'} so far. Rechecked on the next cycle. The tier will move on its own if the count or the spread changes.</p>
          )}
        </>
      )}

      {(storyLinkId(selected) || (isGdacs && ev.gdacs_report_url)) && (
        <div className="sh-detail-foot">
          {storyLinkId(selected)
            ? <Link to={storyHref(storyLinkId(selected))}>Full analysis →</Link>
            : <a href={ev.gdacs_report_url} target="_blank" rel="noreferrer">Official UN/EU GDACS report →</a>}
        </div>
      )}
    </div>
  );
}

export default function SituationHome() {
  const { world, situations: trackerSituations, loading, error, stale, retry: retryWorld } = useWorld();
  const [params, setParams] = useSearchParams();
  useEffect(() => { document.title = SITE_TITLE; }, []);
  const focus = params.get('focus');
  const storyParam = params.get('story');
  const countryParam = params.get('country');

  // ?focus= (a situation), ?story= (a topic) and ?country= (S4 country card) are mutually
  // exclusive selections (M5a spec, extended for the country card).
  const select = useCallback((id) => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (id) { n.set('focus', id); n.delete('story'); n.delete('country'); } else { n.delete('focus'); }
      return n;
    }, { replace: true });
  }, [setParams]);

  const selectStory = useCallback((topic) => {
    const id = topic?.threadId || topic?.topicId || null;
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (id) { n.set('story', id); n.delete('focus'); n.delete('country'); } else { n.delete('story'); }
      return n;
    }, { replace: true });
  }, [setParams]);

  // S4: selecting a country in the COUNTRY RISK layer (or its feed) opens the card in place —
  // it used to navigate straight to /weekly/country/:name, leaving the map. Same URL shape as
  // ?focus=/?story= so it shares the phone sheet + Esc/back plumbing below.
  const selectCountryName = useCallback((name) => {
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (name) { n.set('country', name); n.delete('focus'); n.delete('story'); } else { n.delete('country'); }
      return n;
    }, { replace: true });
  }, [setParams]);

  // M5a — stories (current topics feed) reused as-is from the existing public hook; no re-fetch. The first screen reads the
  // builder's stamps from the same file (index/today.json): `stories`, `firstScreen` (lead and order), the view's build time.
  const {
    topics, updatedAt: topicsUpdatedAt, generatedDate: topicsGeneratedDate,
    settled: topicsSettled, error: topicsError, refetch: refetchTopics, stories: editionStories,
    firstScreen, viewUpdatedAt, threadStories: viewThreadStories,
  } = useGeminiTopics();
  const rows = useMemo(() => storyRows({ stories: editionStories, firstScreen, topics }), [editionStories, firstScreen, topics]);
  // A map pin's story (CONTRACT "per map alert"): its story id, else the story of the edition entry that carries its thread.
  const knownStories = useMemo(() => new Set([...Object.keys(editionStories || {}), ...rows.map((r) => r.id)]), [editionStories, rows]);
  const threadMap = useMemo(() => threadStoryMap(topics, viewThreadStories), [topics, viewThreadStories]);
  const storyIdOf = useCallback((s) => storyIdOfAlert(s, knownStories, threadMap), [knownStories, threadMap]);
  const storyOfAlert = useCallback((s) => editionStories?.[storyIdOf(s)] || null, [editionStories, storyIdOf]);
  // One level on this screen (first-screen decision 5): a pin of a story with a read shows the story's level, everywhere below.
  const situations = useMemo(() => withStoryLevels(trackerSituations, storyIdOf, editionStories), [trackerSituations, storyIdOf, editionStories]);

  // R4a: brightness = freshness — a situation not updated in 30+ days is hidden from the map and
  // every list that mirrors it, and counted instead (alertStack.hiddenCount), never dropped silently.
  const open = useMemo(
    () => situations.filter((s) => s.state !== 'closed' && s.centroid && situationFreshness(s) !== 'hidden'),
    [situations],
  );
  const alertStack = useMemo(() => alertStackItems(situations), [situations]);
  // Every open pin has one button (SPEC §3f): Red official alerts on their line, a listed story's pins in its row's fold, the
  // rest under "Other alerts on the map".
  const listedIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const pins = useMemo(() => pinGroups(alertStack.items, storyIdOf, listedIds), [alertStack.items, storyIdOf, listedIds]);
  const otherRowCount = useMemo(() => alertRows(pins.other).length, [pins.other]);
  const ranked = useMemo(() => {
    return [...open].sort((a, b) => {
      const t = (TIER_WEIGHT[b.tier] || 0) - (TIER_WEIGHT[a.tier] || 0);
      if (t) return t;
      if (!!b.escalating !== !!a.escalating) return b.escalating ? 1 : -1;
      return new Date(b.last_change_at || 0) - new Date(a.last_change_at || 0);
    });
  }, [open]);
  const hero = ranked[0] || null;
  const globeLabelIds = useMemo(() => ranked.slice(0, 3).map((s) => s.id), [ranked]);

  // "Since you last looked" — compare each situation's opened_at against the last visit stamp
  // (this browser only). v1 is new-only; "escalated since your visit" needs a tier_changed_at
  // field the bundle doesn't carry yet (design 3f). Stamp THIS visit on mount.
  const [lastSeen] = useState(() => { try { return localStorage.getItem('gp_map_last_seen'); } catch { return null; } });
  useEffect(() => { try { localStorage.setItem('gp_map_last_seen', new Date().toISOString()); } catch { /* storage blocked */ } }, []);
  const newIds = useMemo(() => {
    if (!lastSeen) return null;
    const cut = new Date(lastSeen).getTime(); const s = new Set();
    for (const x of open) if (x.opened_at && new Date(x.opened_at).getTime() > cut) s.add(x.id);
    return s.size ? s : null;
  }, [open, lastSeen]);
  const newCount = newIds ? newIds.size : 0;

  // Boot screen (shared BootLoader): three sensors, each ticked ONLY by real data — News desk =
  // the stories feed settled, Disaster alerts = world/latest.json arrived with a checked GDACS
  // source, Map = the globe/radar drew its first frame. See features/map/lib/bootSensors.js.
  const [bootOpen, setBootOpen] = useState(() => !bootShown);
  const [bootForced, setBootForced] = useState(false);
  const [mapDrawn, setMapDrawn] = useState(false);
  const [mapError, setMapError] = useState(null);
  const [mapAttempt, setMapAttempt] = useState(0);
  const bootSensors = useMemo(() => deriveBootSensors({
    topics, topicsSettled, topicsError, world, worldLoading: loading, worldError: error,
    mapDrawn, mapFailed: !!mapError,
  }), [topics, topicsSettled, topicsError, world, loading, error, mapDrawn, mapError]);
  const onMapFirstDraw = useCallback(() => setMapDrawn(true), []);
  const onMapDrawError = useCallback((e) => setMapError(e || new Error('map failed to draw')), []);
  // A failed sensor is reported once to the client error sink (and again only after it recovers).
  // A world fetch error is already reported by useWorld, so the disaster sensor adds a report only for a missing bundle.
  const reportedSensors = useRef(new Set());
  useEffect(() => {
    for (const sn of bootSensors) {
      if (sn.state !== 'fail') { reportedSensors.current.delete(sn.id); continue; }
      if (reportedSensors.current.has(sn.id)) continue;
      reportedSensors.current.add(sn.id);
      if (sn.id === 'disaster' && error) continue; // useWorld already reported this failure
      const cause = sn.id === 'news' ? new Error(String(topicsError || 'stories feed failed'))
        : sn.id === 'disaster' ? new Error('world bundle missing or without a checked GDACS source')
          : mapError;
      reportFetchError(`boot-sensor-${sn.id}`, cause);
    }
  }, [bootSensors, topicsError, error, mapError]);
  // RETRY re-runs only what failed; anything that already arrived is left alone.
  const retryBoot = useCallback(() => {
    for (const sn of bootSensors) {
      if (sn.state !== 'fail') continue;
      if (sn.id === 'news') refetchTopics();
      else if (sn.id === 'disaster') retryWorld();
      else { setMapError(null); setMapDrawn(false); setMapAttempt((n) => n + 1); }
    }
  }, [bootSensors, refetchTopics, retryWorld]);
  const bootDone = useCallback(() => { bootShown = true; endFullBoot(); setBootOpen(false); }, []);
  const bootOverlay = bootOpen && typeof document !== 'undefined' ? createPortal(
    <BootLoader
      sensors={bootSensors} variant="full" ready={bootForced || bootSensors.every((sn) => sn.state === 'ok')}
      onRetry={retryBoot} onContinue={() => setBootForced(true)} onDone={bootDone}
    />,
    document.body,
  ) : null;
  const topicsAsOf = topicsUpdatedAt || topicsGeneratedDate || null;
  const topicsAgeDays = topicsAsOf ? (Date.now() - new Date(topicsAsOf).getTime()) / 86400000 : null;
  const topicsFreshness = topicsAgeDays != null ? freshnessState(topicsAgeDays) : null;
  // The edition day: the day today.json was built (`updatedAt`), else the latest run's. The header's date and the strip's right end.
  const editionDay = isoDay(viewUpdatedAt || topicsUpdatedAt);
  // The lead story's card (first-screen decision 2): the builder's `leadId` with its stamp, unless the edition is hidden (30+ days).
  const leadId = leadIdOf(firstScreen, editionStories);
  const leadStory = leadId && topicsFreshness !== 'hidden' ? editionStories[leadId] : null;
  const lead = useMemo(() => (leadStory ? { id: leadId, story: leadStory } : null), [leadId, leadStory]);
  // No lead though the edition has high or elevated stories: every one of them is behind its read (SPEC §6), said plainly.
  const noLead = Boolean(firstScreen && !leadId && rows.some((r) => r.story?.tier === 'high' || r.story?.tier === 'elevated'));
  // The list's state: still loading (nothing to draw yet), failed (nothing to draw), else ready.
  const listStatus = rows.length || editionStories ? 'ready' : (topicsError ? 'failed' : (topicsSettled ? 'ready' : 'loading'));
  const shading = useMemo(() => storiesForShading(topics, situations), [topics, situations]);
  const visibleShading = useMemo(
    () => (topicsFreshness === 'hidden' ? [] : shading.map((e) => ({ ...e, dim: topicsFreshness === 'older' }))),
    [shading, topicsFreshness]
  );
  // ?story=<id> (features/map/lib/deepLinks.js): today's topic first; else the situation carrying that
  // thread (shown as the situation); else the thread from the story-web index (any thread, not only
  // today's). Each fallback waits for its own data so a slow feed never flashes the wrong card.
  const storyTopic = useMemo(() => topicForStory(topics, storyParam, editionStories), [topics, storyParam, editionStories]);
  const storySituation = useMemo(
    () => (storyParam && !storyTopic && topicsSettled ? situationForThread(situations, storyParam) : null),
    [storyParam, storyTopic, topicsSettled, situations],
  );
  // S8: when a story is selected, faint dashed lines to the stories it is judged linked to (strong + medium
  // only, approx. places). One cached `web_index` read, fetched once a ?story= is set (it also resolves
  // a thread that is not in today's feed).
  const { index: webIndex, loading: webIndexLoading, failed: webFailed } = useWebIndex(Boolean(storyParam && (storySituation || !storyTopic || storyTopic.threadId)));
  const indexStory = useMemo(
    () => (storyParam && !storyTopic && !storySituation && topicsSettled && world ? topicFromWebIndex(webIndex, storyParam) : null),
    [storyParam, storyTopic, storySituation, topicsSettled, world, webIndex],
  );
  const selectedStory = storyTopic || indexStory;
  // Arrived from a story page onto the situation that carries it: the story's own title, so the card can say
  // so when the situation's heading (its lead story's title) reads differently (lib/situationText.js).
  const fromStoryTitle = useMemo(
    () => (storySituation ? differingStoryTitle(storySituation, webIndex?.threads?.[storyParam]?.title) : null),
    [storySituation, webIndex, storyParam],
  );
  // The title only exists when webIndex holds this thread, so ?story= is a real thread id then.
  const fromStoryId = fromStoryTitle ? storyParam : null;
  // A ?story= that resolves nowhere, once everything it could resolve against has answered.
  const storySourcesFailed = Boolean(topicsError || webFailed);
  const storyMissing = Boolean(storyParam && topicsSettled && world && !webIndexLoading && !storySourcesFailed && !selectedStory && !storySituation);
  const storyUnavailable = Boolean(storyParam && topicsSettled && !webIndexLoading && storySourcesFailed && !selectedStory && !storySituation);
  const storyFocusId = selectedStory ? (selectedStory.threadId || selectedStory.topicId) : null;
  const storyFocusIso3 = selectedStory && Array.isArray(selectedStory.iso3) ? selectedStory.iso3[0] || null : null;
  // ?country=<ISO3 | name>: fly to and outline the country (the card opens in the rail).
  const countryFocus = useMemo(() => (storyParam || focus ? null : countryForParam(countryParam)), [storyParam, focus, countryParam]);
  const countryName = countryCardName(countryParam);
  const countryUnknown = isUnknownCountryCode(countryParam);
  const mapFocusIso3 = storyFocusIso3 || countryFocus?.iso3 || null;
  // The same index rows, as the story card's "Linked stories" lines (distinct stories, strongest first).
  const cardLinks = useMemo(() => (webIndex && selectedStory?.threadId
    ? linkedStoryLines(deriveFromIndex(webIndex, selectedStory.threadId))
    : null), [webIndex, selectedStory]);
  const linkArcs = useMemo(() => {
    if (!webIndex || !selectedStory || !selectedStory.threadId) return [];
    const d = deriveFromIndex(webIndex, selectedStory.threadId);
    return buildLinkArcs({ threadId: selectedStory.threadId, links: [...d.fedInto, ...d.fedFrom], threads: webIndex.threads, focalIso3: storyFocusIso3 });
  }, [webIndex, selectedStory, storyFocusIso3]);

  // One shared hover/focus preview instance for the map's shaded countries and today's story rows. Story selection from a
  // shaded country reuses selectStory above.
  // R4b: the SITUATIONS / COUNTRY RISK layer switch. `?layer=` in the URL wins (a shareable deep
  // link), else the remembered choice (this browser only), else SITUATIONS.
  // The URL is read on every render, so back/forward and same-page links to another ?layer= switch it.
  const urlLayer = normalizeLayer(params.get('layer'));
  const [savedLayer, setLayerState] = useState(() => {
    if (urlLayer) return urlLayer;
    try {
      const stored = normalizeLayer(localStorage.getItem('gp_map_layer'));
      if (stored) return stored;
    } catch { /* storage blocked */ }
    return DEFAULT_LAYER;
  });
  const layer = urlLayer || savedLayer;
  const setLayer = useCallback((next) => {
    setLayerState(next);
    try { localStorage.setItem('gp_map_layer', next); } catch { /* storage blocked */ }
    setParams((p) => {
      const n = new URLSearchParams(p);
      if (next === DEFAULT_LAYER) n.delete('layer'); else n.set('layer', next);
      return n;
    }, { replace: true });
  }, [setParams]);
  const riskMode = layer === 'risk';
  const countryRiskLayer = useCountryRiskLayer(riskMode);
  const riskByIso3 = useMemo(() => new Map(countryRiskLayer.drawn.map((c) => [c.iso3, c])), [countryRiskLayer.drawn]);

  const mapPeek = usePeek();
  // Selecting a country opens the card in the rail/sheet where the hovered row used to be — close
  // any lingering hover/focus preview so it doesn't float over the card (it has nothing left to
  // anchor to once the rail's content changes).
  const openCountryPage = useCallback((entry) => {
    mapPeek.close();
    if (entry?.name) selectCountryName(entry.name);
  }, [selectCountryName, mapPeek]);

  // The map lights the lead story (first-screen decision 6) while the card shows, on the stories layer, with nothing selected:
  // its newest step's country strongly, its other countries faintly (lib/leadLighting.js). A selection takes over.
  const lit = Boolean(lead && !riskMode && !focus && !storyParam && !countryParam);
  const lightLead = useMemo(() => (lit ? {
    storyId: lead.id, title: storyName(lead.story.name, lead.story.title) || lead.story.title, category: lead.story.category,
    primaryIso3: lead.story.newestStep?.primaryIso3 || null, iso3: lead.story.iso3,
  } : null), [lit, lead]);
  // The focused country (story or ?country=) is outlined even when no story of today's feed shades it. While the lead is lit,
  // every other story's country is dimmed (the existing `dim` channel), so the lit countries read as the lead's.
  const mapShading = useMemo(() => {
    const base = lightLead ? visibleShading.map((e) => (e.dim ? e : { ...e, dim: true })) : visibleShading;
    return withLeadLighting(withFocusOutline(base, mapFocusIso3, selectedStory?.title || countryFocus?.name), lightLead);
  }, [visibleShading, mapFocusIso3, selectedStory, countryFocus, lightLead]);
  const shadingByIso3 = useMemo(() => new Map(mapShading.map((e) => [e.iso3, e])), [mapShading]);
  const hoveredCountry = !riskMode && mapPeek.openId ? shadingByIso3.get(mapPeek.openId) : null;
  const hoveredRiskCountry = riskMode && mapPeek.openId ? riskByIso3.get(mapPeek.openId) : null;
  const selectStoryByCountry = useCallback((iso3) => {
    const entry = shadingByIso3.get(iso3);
    if (entry?.top && !entry.outlineOnly) selectStory(entry.top);
  }, [shadingByIso3, selectStory]);

  const counts = useMemo(() => {
    const c = { conflict: 0, political: 0, economic: 0, humanitarian: 0 };
    for (const s of open) if (c[s.axis] != null) c[s.axis]++;
    return c;
  }, [open]);
  const newsAxesEmpty = counts.conflict + counts.political + counts.economic === 0;

  // Honesty status line + sensor panel (M2). useDailyBrief() with no date looks up the newest
  // published daily brief (shared/hooks/useDailyBrief.js). No new endpoint.
  const { brief: latestBrief } = useDailyBrief();
  // Same computation as the site-wide line: the newest generation time across the brief, the stories feed
  // (reported by useGeminiTopics above) and any country briefing already loaded.
  const { paused } = usePausedSince();

  // F4 (review R2): the "Elsewhere" teasers below used to claim a fixed cadence ("summarised each
  // morning", "each week") regardless of whether the pipeline is actually running. Show the real
  // latest-edition date (computed, never typed) and a paused note when applicable instead.
  const { brief: latestWeeklyBrief } = useWeeklyBrief();
  const latestDailyEditionLabel = fmtShortDate(latestBrief?.generatedAt);
  const latestWeeklyEditionLabel = latestWeeklyBrief?.weekOf ? fmtShortDate(latestWeeklyBrief.weekOf + 'T00:00:00Z') : null;

  // F4 (review R2): "the map is quiet" used to show even while GDACS is live and only the news
  // layer is paused — say precisely what's true instead (no disaster alerts open, news paused
  // since a computed date) rather than the blanket "quiet" claim.
  const emptyLede = useMemo(() => (paused ? alertEmptyText(paused) : null), [paused]);
  const ledeBase = useMemo(() => buildLede(open, hero, emptyLede), [open, hero, emptyLede]);
  const lede = newCount && lastSeen ? `${ledeBase} · ${newCount} new since ${fmtSince(lastSeen)}` : ledeBase;

  const tierCounts = useMemo(() => {
    const c = { high: 0, elevated: 0, moderate: 0, low: 0 };
    for (const s of open) if (c[s.tier] != null) c[s.tier]++;
    return c;
  }, [open]);
  // "News situations" = anything not sourced straight from GDACS (today that's everything with
  // an axis of conflict/political/economic, plus any non-GDACS humanitarian situation).
  const newsSituationCount = useMemo(() => open.filter((s) => s.source !== 'gdacs').length, [open]);
  // One freshness stamp for the whole page: the map file's own age (desktop sensor row, phone header).
  const mapFileUpdated = world?.generated_at ? `updated ${fmtAgo(world.generated_at)}` : '';
  const mapFileText = mapFileUpdated ? `Map file ${mapFileUpdated}` : '';
  const sensorRows = useMemo(() => {
    if (!world) return [];
    const rows = [];
    if (world.sources?.gdacs) {
      rows.push({ key: 'gdacs', name: 'Disaster alerts (GDACS)', ok: true, text: `live · checked ${fmtAgo(world.sources.gdacs)}` });
    }
    if (world.sources?.news) {
      const checked = fmtAgo(world.sources.news);
      const text = newsSituationCount > 0
        ? `checked ${checked}`
        : (paused ? `checked ${checked} · 0 new stories · ${paused.text}` : `checked ${checked} · 0 new stories`);
      rows.push({ key: 'news', name: 'News desk', ok: newsSituationCount > 0, text });
    }
    if (world.generated_at) {
      rows.push({ key: 'map', name: 'Map file', ok: true, text: `${mapFileUpdated} · next ${fmtIn(world.next_expected_at)}` });
    }
    return rows;
  }, [world, newsSituationCount, paused, mapFileUpdated]);

  // The status line says "disaster alerts live" only when the world file's GDACS source was checked within 2h
  // ("last checked <date>" when not; nothing when unknown) — never a standing claim.
  const gdacs = useMemo(() => gdacsStatus(world), [world]);

  // ?focus= by id or by an old id the situation absorbed; ?story= of a thread that has a situation.
  const selected = useMemo(() => situationForFocus(situations, focus) || storySituation, [situations, focus, storySituation]);
  // A deep link to an expired/archived situation — said only once the world file really loaded without it.
  const focusMissing = Boolean(focus && world && !selected);
  const worldUnavailable = !world && !loading;          // failed or never generated: say so, never "loading" forever
  // The detail file is keyed by the RESOLVED situation (an old alias or a ?story= link has no file under its own id).
  const { detail, status: detailStatus } = useSituationDetail(selected?.id || null);
  const ev = detail?.evidence || {};
  const isGdacs = selected?.source === 'gdacs';
  const m = selected ? metricsFor(selected, ev) : null;
  const affected = selected?.iso3_affected?.length ? selected.iso3_affected : [];

  // F2.12: a single, one-line polite live region for selection changes — replaces the old
  // aria-live="polite" on the whole rail, which used to read out the entire ~1,400-char detail
  // panel on every selection.
  const [announcement, setAnnouncement] = useState('');
  const hadSelectionRef = useRef(false);
  useEffect(() => {
    const title = selected ? selected.verb_label : (selectedStory ? selectedStory.title : null);
    if (title) {
      setAnnouncement(`Selected: ${title}`);
      hadSelectionRef.current = true;
    } else if (hadSelectionRef.current) {
      setAnnouncement('Selection cleared');
      hadSelectionRef.current = false;
    }
  }, [selected, selectedStory]);

  // What the map focuses (fly + highlight) and what card it shows.
  const focusId = selected ? selected.id : (focus || null);

  // M4: the console has two modes, GLOBE and RADAR — the old deck.gl "flat" mode is gone (radar,
  // drawn with SVG/canvas, replaces it as both the phone default and the no-WebGL fallback: see
  // RadarMap.jsx and globeSpin.defaultMapView). Desktop opens on the spinning globe when WebGL
  // works; phones and no-WebGL devices open on radar. A stored prior choice (this browser only)
  // always wins over the computed default; a pre-M4 stored 'flat' migrates to 'radar'.
  const [view, setViewMode] = useState(() => {
    try {
      const norm = normalizeStoredView(localStorage.getItem('gp_map_view'));
      if (norm) return norm;
    } catch { /* storage blocked */ }
    return defaultMapView(typeof window !== 'undefined' ? window.innerWidth : 0, USE_3D);
  });
  const setView = (v) => { setViewMode(v); try { localStorage.setItem('gp_map_view', v); } catch { /* storage blocked */ } };
  const showGlobe = USE_3D && view === 'globe';

  // Radar's "◉ scanned" mark on the feed (M4): fired by RadarMap's sweep, cleared a few seconds
  // later. Never scrolls the feed or moves focus — it only toggles a class on an existing row.
  const [scannedIds, setScannedIds] = useState(() => new Set());
  const scanTimers = useRef(new Map());
  const markScanned = useCallback((id) => {
    setScannedIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
    const timers = scanTimers.current;
    if (timers.has(id)) clearTimeout(timers.get(id));
    timers.set(id, setTimeout(() => {
      setScannedIds((prev) => { if (!prev.has(id)) return prev; const n = new Set(prev); n.delete(id); return n; });
      timers.delete(id);
    }, 3000));
  }, []);
  useEffect(() => { const timers = scanTimers.current; return () => { for (const t of timers.values()) clearTimeout(t); }; }, []);

  // L2: the "Key" legend is collapsed by default and remembered per viewer (this browser only) —
  // it used to render as an always-visible block over the map's bottom-left corner.
  const [legendOpen, setLegendOpen] = useState(() => {
    try { return localStorage.getItem('gp_map_legend_open') === '1'; } catch { return false; }
  });
  const setLegendPersist = useCallback((next) => {
    setLegendOpen(next);
    try { localStorage.setItem('gp_map_legend_open', next ? '1' : '0'); } catch { /* storage blocked */ }
  }, []);
  // F2.14: Esc closes the Key legend and returns focus to the button that opened it.
  const legendBtnRef = useRef(null);
  useEffect(() => {
    if (!legendOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setLegendPersist(false);
        legendBtnRef.current?.focus?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [legendOpen, setLegendPersist]);
  // F2.5: one breakpoint rule everywhere (useIsPhone's PHONE_BREAKPOINT, `< 900`) — this used to
  // switch at `<= 900` while useIsPhone and the CSS switched at `< 900` (i.e. `max-width: 900px`),
  // so at exactly 900px this panel sized itself for phone while the phone tab bar/CSS still
  // thought it was desktop, and neither nav rendered.
  const [phoneMapH, setPhoneMapH] = useState(() => phoneMapHeight(typeof window !== 'undefined' ? window.innerHeight : 640));
  const [shortViewport, setShortViewport] = useState(() => typeof window !== 'undefined' && window.innerHeight <= SHORT_COLUMN_MAX);
  useEffect(() => {
    const onResize = () => {
      setShortViewport(window.innerHeight <= SHORT_COLUMN_MAX);
      if (window.innerWidth < PHONE_BREAKPOINT) setPhoneMapH(phoneMapHeight(window.innerHeight));
    };
    window.addEventListener('resize', onResize); return () => window.removeEventListener('resize', onResize);
  }, []);
  // R4a desktop console: the map fills the band between the HUD columns, so its size is measured
  // from that band (ResizeObserver) instead of a fixed 620px.
  const bandRef = useRef(null);
  const [band, setBand] = useState(() => ({
    w: typeof window !== 'undefined' ? Math.max(320, window.innerWidth - 740) : 700,
    h: typeof window !== 'undefined' ? Math.max(360, window.innerHeight - 52) : 620,
  }));

  // M7: phone layout (< 900px) — MAP (default) · LIST · ALERTS tabs, one screen at a time (P1).
  // On MAP, a selection opens as a bottom sheet instead of the desktop rail.
  const isPhone = useIsPhone();
  // Below 1100 px the promise box takes the phone form (the sentence and × only) and the story kinds move to Map key,
  // so the box stays short and the globe is not covered (design round 6, 8-design.md).
  const kindsInKey = useIsPhone(KINDS_IN_KEY_BELOW);
  useEffect(() => {
    if (isPhone || !bandRef.current || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) setBand((b) => (b.w === Math.round(r.width) && b.h === Math.round(r.height) ? b : { w: Math.round(r.width), h: Math.round(r.height) }));
    });
    ro.observe(bandRef.current);
    return () => ro.disconnect();
  }, [isPhone]);
  const mapH = isPhone ? phoneMapH : band.h;
  // Desktop: the map band starts under the open Map box, so the globe is sized and centred in the free area and shows whole
  // (design round 8). Box closed (or empty): the band uses the full height, as before.
  const toplineRef = useRef(null);
  const [mapTop, setMapTop] = useState(0);
  // The view bar's height: the Map key panel and the map's own foot (credit, spin / scan) sit above it, however it wraps.
  const viewbarRef = useRef(null);
  const [viewbarH, setViewbarH] = useState(38);
  useEffect(() => {
    const el = viewbarRef.current;
    if (isPhone || !el || typeof ResizeObserver !== 'function') return undefined;
    const ro = new ResizeObserver(() => setViewbarH(Math.round(el.offsetHeight) || 38));
    ro.observe(el);
    return () => ro.disconnect();
  }, [isPhone]);
  useEffect(() => {
    const el = toplineRef.current;
    if (isPhone || !el || typeof ResizeObserver !== 'function') return undefined;
    const measure = () => setMapTop(el.offsetHeight > 0 ? Math.round(el.offsetTop + el.offsetHeight) : 0);
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [isPhone]);

  // The honesty status line sits in the console top bar on desktop /map (Layout renders an empty
  // slot there, #gp-console-status); rendered inline when no slot exists (phone, tests).
  const [statusSlot, setStatusSlot] = useState(null);
  useEffect(() => {
    setStatusSlot(isPhone ? null : (typeof document !== 'undefined' ? document.getElementById('gp-console-status') : null));
  }, [isPhone]);

  // "About this map" drawer (desktop): the old below-the-fold content, reachable without a page
  // scroll. Esc closes it and focus returns to the button that opened it.
  const [aboutOpen, setAboutOpen] = useState(false);
  const aboutBtnRef = useRef(null);
  const aboutPanelRef = useRef(null);
  useEffect(() => {
    if (!aboutOpen) return undefined;
    aboutPanelRef.current?.focus?.();
    const onKey = (e) => { if (e.key === 'Escape') { setAboutOpen(false); aboutBtnRef.current?.focus?.(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aboutOpen]);
  // "?" in the site nav links to /?about=1: open the About drawer (desktop) or scroll to the About
  // section under the tabs (phone), then drop the param so the next "?" works. The Key stays one click away.
  const foldRef = useRef(null);
  const aboutParam = params.get('about');
  const openAbout = useCallback(() => {
    if (isPhone) {
      requestAnimationFrame(() => { foldRef.current?.scrollIntoView?.({ block: 'start' }); foldRef.current?.focus?.({ preventScroll: true }); });
    } else {
      setAboutOpen(true);
    }
  }, [isPhone]);
  useEffect(() => {
    if (!aboutParam) return;
    openAbout();
    setParams((p) => { const n = new URLSearchParams(p); n.delete('about'); return n; }, { replace: true });
  }, [aboutParam, openAbout, setParams]);
  const [phoneTab, setPhoneTab] = useState('map');
  // Phones: "Scan again" in the Map key sheet runs the radar's sweep again (RadarMap `scanSignal`).
  const [scanSignal, setScanSignal] = useState(0);
  // "All N stories →" on the phone MAP tab: the LIST tab from its top, with focus on its panel.
  const showList = useCallback(() => {
    setPhoneTab('list');
    requestAnimationFrame(() => {
      window.scrollTo?.({ top: 0, behavior: 'auto' });
      document.getElementById(tabPanelProps('sh', 'list').id)?.focus?.({ preventScroll: true });
    });
  }, []);
  const [sheetStop, setSheetStop] = useState('half');
  const selectionId = focus || storyParam || countryParam || null;
  const prevSelectionRef = useRef(null);
  useEffect(() => {
    // Selecting anything (from LIST, ALERTS, or the map itself) always lands on the MAP tab with
    // the sheet at half — "list-select → map + half" from the M7 spec.
    if (isPhone && selectionId && selectionId !== prevSelectionRef.current) {
      setPhoneTab('map');
      // A country opens at `peek` (its card is long and `half` hid the whole visible map);
      // situations and stories keep `half`. Then scroll the map pane into view so the selection is visible.
      setSheetStop(phoneSheetStopFor({ focus, storyParam, countryParam }));
      setTimeout(() => { // not cleared on purpose: StrictMode re-runs this effect and the 2nd run is a no-op
        const map = document.querySelector('.sh-mapwrap');
        if (!map) return;
        const nav = document.querySelector('.gp-nav');
        const pos = nav ? window.getComputedStyle(nav).position : '';
        const headerHeight = nav && (pos === 'sticky' || pos === 'fixed') ? nav.getBoundingClientRect().height : 0;
        const top = mapScrollTop({ mapTop: map.getBoundingClientRect().top, scrollY: window.scrollY, headerHeight });
        if (top != null) window.scrollTo({ top, behavior: 'auto' });
      }, 60);
      prevSelectionRef.current = selectionId;
      return;
    }
    prevSelectionRef.current = selectionId;
  }, [isPhone, selectionId, focus, storyParam, countryParam]);
  const closeSelection = useCallback(() => {
    if (focus) select(null);
    else if (storyParam) selectStory(null);
    else if (countryParam) selectCountryName(null);
  }, [focus, storyParam, countryParam, select, selectStory, selectCountryName]);
  // Desktop focus (SPEC §7). Selecting from the column moves focus to the detail's back button (a pin clicked on the map does
  // not move focus). Closing (back or Escape) returns it to the story's row, else the fold that holds the pin (the lead card's
  // own fold), else the Red line of the alert, else the "Other alerts" fold, else the list. Phone: the BottomSheet owns its focus.
  const focusDetailRef = useRef(false);
  const fromColumn = useCallback((fn) => (arg) => { focusDetailRef.current = true; fn(arg); }, []);
  const focusAfterCloseRef = useRef(null);
  const closeAndReturn = useCallback(() => {
    const sid = storyParam || (selected ? storyIdOf(selected) : null);
    focusAfterCloseRef.current = { storyId: sid && listedIds.has(sid) ? sid : null, pinId: selected?.id || null };
    closeSelection();
  }, [storyParam, selected, storyIdOf, listedIds, closeSelection]);
  useEffect(() => {
    if (isPhone || !selectionId || !focusDetailRef.current) return;
    focusDetailRef.current = false;
    document.querySelector('.sh-rail .sh-back, .sh-rail .ccv2-back')?.focus?.();
  }, [isPhone, selectionId]);
  useEffect(() => {
    const want = focusAfterCloseRef.current;
    if (isPhone || selectionId || !want) return;
    focusAfterCloseRef.current = null;
    const col = document.querySelector('.sh-col');
    const byAttr = (attr, v) => (v ? [...(col?.querySelectorAll(`[${attr}]`) || [])].find((el) => el.getAttribute(attr) === v) : null);
    const target = byAttr('data-story-id', want.storyId) || byAttr('data-pins-of', want.storyId)
      || [...(col?.querySelectorAll('.sh-redline') || [])].find((el) => el.getAttribute('data-situation-id') === want.pinId)
      || (want.pinId && pins.other.some((p) => p.id === want.pinId) ? col?.querySelector('.sh-otheralerts > summary') : null)
      || col?.querySelector('.sh-list');
    target?.focus?.();
  }, [isPhone, selectionId, pins.other]);
  // Desktop: Esc closes the open card (situation, story or country) through the same close action as its back button. Phone:
  // the BottomSheet already closes on Esc, so this stays out of its way. Anything else that owns Esc (inputs, dialogs/menus,
  // the Key legend, the About drawer, a handler that already ran) wins.
  useEffect(() => {
    if (isPhone || !selectionId) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented || legendOpen || aboutOpen) return;
      const t = e.target;
      if (t && t.closest && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="menu"], [role="listbox"]')) return;
      closeAndReturn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPhone, selectionId, closeAndReturn, legendOpen, aboutOpen]);
  const selectedStoryTitle = selectedStory ? (storyName(selectedStory.name, selectedStory.title) || selectedStory.title) : null;
  const sheetTitle = selected ? selected.verb_label : (selectedStoryTitle || countryName || null);
  const sheetSubtitle = selected
    ? (AXIS_LABELS[selected.axis] || selected.axis)
    : (selectedStory ? (selectedStory.category || null) : null);
  // F2.3: a stale `?story=` link resolves to no topic (selectedStory stays null) but `selectionId`
  // was still truthy, so the sheet used to open empty. Only open once the selection actually
  // resolves to something the sheet has content for — a live situation, a live story, the country
  // card, or the honest "no longer tracked" message for an expired `?focus=`.
  const phoneSheetOpen = isPhone && phoneTab === 'map' && !!(selected || selectedStory || countryParam || focusMissing || storyMissing || storyUnavailable);
  const hudSummary = useMemo(
    () => hudCompactSummary(world ? tierCounts : null, sensorRows, paused, worldUnavailable),
    [world, tierCounts, sensorRows, paused, worldUnavailable],
  );

  // Legend "present" flags: which token items are actually on the map right now (the Key dims the
  // rest with "none now" instead of describing things that aren't drawn).
  const legendPresent = useMemo(() => {
    const kinds = new Set(); const tiers = new Set(); const fresh = new Set(); const axes = new Set();
    for (const s of open) {
      kinds.add(markerKind(s)); tiers.add(s.tier); axes.add(s.axis); fresh.add(situationFreshness(s));
    }
    let neutral = false;
    if (visibleShading.length) {
      kinds.add('story');
      if (topicsFreshness) fresh.add(topicsFreshness);
      for (const e of visibleShading) { if (e.crisisType === 'neutral') neutral = true; else axes.add(e.crisisType); }
    }
    return { kinds, tiers, fresh, axes, neutral };
  }, [open, visibleShading, topicsFreshness]);

  // Situation brief's LEAD line: the lead story when the card shows one (the screen never names two leads); else the top-ranked
  // open situation; else the first story in the latest stories feed, labelled as exactly that and dated (never "lead by
  // severity" — the stories feed carries no rank). A story page link when one exists, else select it here.
  const storiesDateLabel = fmtShortDate(topicsAsOf);
  const briefLead = useMemo(() => {
    if (lead) {
      const place = lead.story.newestStep?.primaryIso3 ? iso3Name(lead.story.newestStep.primaryIso3) : null;
      return {
        kicker: ['Lead story', TIER_LABEL[lead.story.tier], place].filter(Boolean).join(' · '),
        title: storyName(lead.story.name, lead.story.title) || lead.story.title,
        href: storyHref(lead.id),
        onOpen: () => selectStory({ threadId: lead.id }),
      };
    }
    if (hero) {
      const place = hero.affected_names?.[0] || (hero.iso3_affected?.[0] ? iso3Name(hero.iso3_affected[0]) : null);
      return {
        kicker: `Lead situation · ${TIER_LABEL[hero.tier] || hero.tier}${place ? ` · ${place}` : ''}`,
        title: hero.verb_label,
        href: storyLinkId(hero) ? storyHref(storyLinkId(hero)) : null,
        onOpen: () => select(hero.id),
      };
    }
    if (topicsFreshness === 'hidden') return null;
    const t = topics.find((x) => x && x.title);
    if (!t) return null;
    return {
      kicker: `First in the latest stories${storiesDateLabel ? ` · ${storiesDateLabel}` : ''}`,
      title: t.title,
      older: topicsFreshness === 'older',
      href: t.threadId ? storyHref(t.threadId) : null,
      onOpen: () => selectStory(t),
    };
  }, [lead, hero, topics, topicsFreshness, storiesDateLabel, select, selectStory]);

  const firstReadable = topicsFreshness !== 'hidden' && topics.find((t) => t?.title && t.threadId);
  const readingFallback = firstReadable ? { title: firstReadable.title, href: storyHref(firstReadable.threadId) } : null;

  const alertNote = alertStackNote(alertStack.items, paused);
  const alertEmpty = alertEmptyText(paused);
  const coverageNote = world && newsAxesEmpty
    ? 'Tracking severe natural disasters (UN/EU GDACS). Conflict, political and economic situations arrive with the news layer.'
    : null;
  const worldDateLabel = fmtShortDate(world?.generated_at);

  // Map controls: GLOBE | RADAR, layer, Key. On the desktop console they sit in the bottom view bar with "About". On the phone
  // only Map key floats over the map; the two switches open at the top of the Map key sheet (first-screen BOARD ruling: on a
  // short map they would cover the lead's countries).
  // In the phone's Map key sheet a switch (or "Scan again") applies, closes the sheet and returns focus to the Map key button, so
  // the change is seen on the map (SPEC §11.5, C15). On the desktop view bar the switches only switch.
  const closeKeySheet = useCallback(() => { setLegendPersist(false); legendBtnRef.current?.focus?.(); }, [setLegendPersist]);
  const fromSheet = (fn) => (isPhone ? (v) => { fn(v); closeKeySheet(); } : fn);
  const switches = (
    <>
      {USE_3D ? (
        <Tabs
          variant="segmented" idBase="sh-mode" label="Map mode" className="sh-onmap" active={view} onChange={fromSheet(setView)}
          tabs={[{ key: 'globe', label: 'Globe' }, { key: 'radar', label: 'Radar' }]}
        />
      ) : null}
      <Tabs
        variant="segmented" idBase="sh-layer" label="Map layer" className="sh-onmap sh-layer" active={riskMode ? 'risk' : 'situations'} onChange={fromSheet(setLayer)}
        tabs={[{ key: 'situations', label: 'Stories & alerts' }, { key: 'risk', label: 'How serious, by country' }]}
      />
      {/* Phones: the radar's "Scan again" lives in the sheet, not on the short map (SPEC §11.4). */}
      {isPhone && !showGlobe && !riskMode ? (
        <Button compact className="sh-onmap sh-scan" onClick={fromSheet(() => setScanSignal((n) => n + 1))}>Scan again</Button>
      ) : null}
    </>
  );
  // Map key: the four crisis dots and the words; where room is short (phones, a desktop under 1180 px) a 44 px square with the
  // dots only, named "Map key" for assistive tech.
  const keyButton = (
      <Button
        ref={legendBtnRef}
        compact
        className="sh-onmap sh-key"
        onClick={() => setLegendPersist(!legendOpen)}
        aria-expanded={legendOpen}
        aria-controls="sh-legend-panel"
        aria-label="Map key"
      >
        {AXES.map((a) => <span key={a} className="sh-key-dot" style={{ background: `var(--hue-${a})` }} />)}
        <span className="sh-key-word"> Map key</span>
      </Button>
  );

  // The map itself (globe/radar + legend) is identical on desktop and the phone MAP tab — built
  // once here so neither copy can drift from the other.
  const mapPane = (
    <>
      <div className="sh-mapinner">
        {/* Focus order (low, review): on the phone the controls render before the map itself so
            Tab reaches them before the map's own focusable content. */}
        {isPhone ? <div className="sh-controls">{keyButton}</div> : null}

        {showGlobe ? (
          <Suspense fallback={<div className="sh-maploading" style={{ height: mapH }}><BootLoader variant="inline" /></div>}>
            <SituationMap3D
              key={mapAttempt} onFirstDraw={onMapFirstDraw} onDrawError={onMapDrawError}
              situations={riskMode ? NO_ITEMS : situations} labelIds={riskMode ? NO_ITEMS : globeLabelIds} focusId={focusId}
              onSelect={select} height={mapH} width={isPhone ? (typeof window !== 'undefined' ? window.innerWidth - 24 : null) : band.w}
              shading={riskMode ? NO_ITEMS : mapShading} linkArcs={riskMode ? NO_ITEMS : linkArcs} storyFocusIso3={mapFocusIso3}
              onSelectCountry={selectStoryByCountry}
              onHoverCountry={(iso3, anchor) => mapPeek.openOnHover(iso3, anchor)}
              onFocusCountry={(iso3, anchor) => mapPeek.openOnFocus(iso3, anchor)}
              onLeaveCountry={() => mapPeek.close()}
              countryRisk={riskMode ? countryRiskLayer.drawn : NO_ITEMS}
              onSelectCountryRisk={openCountryPage}
              onHoverCountryRisk={(entry, anchor) => mapPeek.openOnHover(entry.iso3, anchor)}
              onFocusCountryRisk={(entry, anchor) => mapPeek.openOnFocus(entry.iso3, anchor)}
              onLeaveCountryRisk={() => mapPeek.close()}
            />
          </Suspense>
        ) : (
          <RadarMap
            key={mapAttempt} onFirstDraw={onMapFirstDraw}
            situations={riskMode ? NO_ITEMS : situations} focusId={focusId}
            onSelect={select} onScan={markScanned} height={mapH} beamCards={!isPhone}
            scanControl={!isPhone} scanSignal={scanSignal}
            shading={riskMode ? NO_ITEMS : mapShading} linkArcs={riskMode ? NO_ITEMS : linkArcs} storyFocusIso3={mapFocusIso3}
            onSelectCountry={selectStoryByCountry}
            onHoverCountry={(iso3, anchor) => mapPeek.openOnHover(iso3, anchor)}
            onFocusCountry={(iso3, anchor) => mapPeek.openOnFocus(iso3, anchor)}
            onLeaveCountry={() => mapPeek.close()}
            countryRisk={riskMode ? countryRiskLayer.drawn : NO_ITEMS}
            onSelectCountryRisk={openCountryPage}
            onHoverCountryRisk={(entry, anchor) => mapPeek.openOnHover(entry.iso3, anchor)}
            onFocusCountryRisk={(entry, anchor) => mapPeek.openOnFocus(entry.iso3, anchor)}
            onLeaveCountryRisk={() => mapPeek.close()}
          />
        )}
        {hoveredCountry && !hoveredCountry.outlineOnly ? (
          <StoryPeek
            id={`peek-country-${hoveredCountry.iso3}`}
            data={peekData(hoveredCountry.top, { asOf: topicsAsOf })}
            style={mapPeek.style}
          />
        ) : null}
        {hoveredRiskCountry ? (
          <StoryPeek
            id={`peek-risk-${hoveredRiskCountry.iso3}`}
            data={riskPeekData(hoveredRiskCountry)}
            style={mapPeek.style}
          />
        ) : null}

        {isPhone && open.length === 0 && world ? (
          <div className="sh-quiet">{emptyLede || 'No situations open right now.'}</div>
        ) : null}

        {legendOpen ? (
          <MapLegend
            kinds={kindsInKey}
            present={legendPresent}
            hiddenCount={alertStack.hiddenCount}
            storiesOlderLabel={topicsFreshness === 'older' && topicsAsOf ? olderLabel(topicsAsOf) : null}
            onClose={() => setLegendPersist(false)}
            layer={layer}
            riskHiddenOld={countryRiskLayer.hiddenOld}
            linksNow={linkArcs.length}
            lead={{ hue: lead ? crisisHueForCategory(lead.story.category) : null, on: lit }}
            controls={isPhone ? switches : null}
          />
        ) : null}
      </div>
      {isPhone && coverageNote ? <p className="sh-coverage">{coverageNote}</p> : null}
    </>
  );

  // The map's country card links to the country's own page (a region or unknown name has none).
  const countryHrefNow = countryParam && !countryUnknown ? countryHref(countryName) : null;
  const unknownCountryText = `“${(countryParam || '').trim()}” is not a country code or name we recognise.`;
  const countryPageLink = countryHrefNow ? (
    <div className="sh-detail-foot"><Link to={countryHrefNow}>Open the country page →</Link></div>
  ) : null;

  // Today's stories (first screen SPEC §3): the same props for the desktop column, the phone MAP card and the phone LIST.
  const selectStoryId = useCallback((id) => selectStory({ threadId: id }), [selectStory]);
  const listProps = {
    rows, lead, noLead, status: listStatus, freshness: topicsFreshness, editionDay, pinsByStory: world ? pins.byStory : null,
    focusId, activeId: storyParam, onSelectStory: fromColumn(selectStoryId), onSelectPin: fromColumn(select), peek: mapPeek, asOf: topicsAsOf,
    short: !isPhone && shortViewport,
  };
  const redLines = world ? <RedAlertLines alerts={pins.red} focusId={focusId} onSelect={fromColumn(select)} /> : null;
  // Phone ALERTS in the "How serious, by country" layer: a pin is a story-layer thing, so the layer switches back first.
  // One address change (two calls would each start from the same old address).
  const selectPinFromAlerts = useCallback((id) => {
    if (!riskMode) { select(id); return; }
    setLayerState(DEFAULT_LAYER);
    try { localStorage.setItem('gp_map_layer', DEFAULT_LAYER); } catch { /* storage blocked */ }
    setParams((p) => {
      const n = new URLSearchParams(p);
      n.delete('layer'); n.set('focus', id); n.delete('story'); n.delete('country');
      return n;
    }, { replace: true });
  }, [riskMode, select, setParams]);
  const otherAlertsProps = {
    items: world ? pins.other : [], hiddenCount: alertStack.hiddenCount, note: alertNote, focusId, newIds, scannedIds,
    onSelect: fromColumn(select), storyOf: storyOfAlert, failed: listStatus === 'failed',
  };

  // The rail's content (desktop) and the sheet's body (phone) share the exact same branches —
  // only the situation/story detail's "back" affordance differs (the sheet has Collapse/Close).
  const railContent = focusMissing ? (
    <div className="sh-detail sh-gone">
      <button className="sh-back" onClick={closeAndReturn}>{BACK_TEXT}</button>
      <p className="sh-muted sh-gone-text">{GONE_TEXT}</p>
    </div>
  ) : (storyMissing || storyUnavailable) ? (
    <div className="sh-detail sh-gone">
      <button className="sh-back" onClick={closeAndReturn}>{BACK_TEXT}</button>
      <p className="sh-muted sh-gone-text">{storyMissing ? STORY_GONE_TEXT : STORY_UNAVAILABLE_TEXT}</p>
    </div>
  ) : selected ? (
    <SituationDetail selected={selected} fromStoryTitle={fromStoryTitle} fromStoryId={fromStoryId} ev={ev} isGdacs={isGdacs} m={m} affected={affected} detailStatus={detailStatus} onBack={closeAndReturn} />
  ) : selectedStory ? (
    <StoryCard key={storyFocusId} topic={selectedStory} asOf={selectedStory.fromIndex ? null : topicsAsOf} webThreads={webIndex?.threads || null} linked={cardLinks} onBack={closeAndReturn} />
  ) : countryParam ? (
    countryUnknown ? (
      <div className="sh-detail sh-gone">
        <button className="sh-back" onClick={closeAndReturn}>{BACK_TEXT}</button>
        <p className="sh-muted sh-gone-text">{unknownCountryText}</p>
      </div>
    ) : (
      <>
        <CountryCardV2 key={countryParam} name={countryName} situations={open} onBack={closeAndReturn} />
        {countryPageLink}
      </>
    )
  ) : riskMode ? (
    <HudCountryRiskFeed
      drawn={countryRiskLayer.drawn} hiddenOld={countryRiskLayer.hiddenOld} loading={countryRiskLayer.loading}
      focusIso3={mapPeek.openId} onSelect={openCountryPage} peek={mapPeek}
    />
  ) : (
    <StoryList variant="column" {...listProps}>
      <OtherAlerts {...otherAlertsProps} />
    </StoryList>
  );

  const sheetBody = focusMissing ? (
    <p className="sh-muted sh-gone-text">{GONE_TEXT}</p>
  ) : (storyMissing || storyUnavailable) ? (
    <p className="sh-muted sh-gone-text">{storyMissing ? STORY_GONE_TEXT : STORY_UNAVAILABLE_TEXT}</p>
  ) : selected ? (
    <SituationDetail selected={selected} fromStoryTitle={fromStoryTitle} fromStoryId={fromStoryId} ev={ev} isGdacs={isGdacs} m={m} affected={affected} detailStatus={detailStatus} onBack={closeSelection} showBack={false} />
  ) : selectedStory ? (
    <StoryCard key={storyFocusId} topic={selectedStory} asOf={selectedStory.fromIndex ? null : topicsAsOf} webThreads={webIndex?.threads || null} linked={cardLinks} onBack={closeSelection} />
  ) : countryParam ? (
    countryUnknown ? (
      <p className="sh-muted sh-gone-text">{unknownCountryText}</p>
    ) : (
      <>
        <CountryCardV2 key={countryParam} name={countryName} situations={open} variant="sheet" />
        {countryPageLink}
      </>
    )
  ) : null;

  const statusLine = <HudStatusLine paused={paused} gdacs={gdacs} />;
  // "news 12 min ago · disaster alerts 4 min ago": the same fmtAgo ages the sensor rows print.
  const dataChecksHint = [
    world?.sources?.news ? `news ${fmtAgo(world.sources.news)}` : null,
    world?.sources?.gdacs ? `disaster alerts ${fmtAgo(world.sources.gdacs)}` : null,
  ].filter(Boolean).join(' · ') || null;
  const aboutContent = (
    <MapAbout
      paused={paused} latestDailyEditionLabel={latestDailyEditionLabel} latestWeeklyEditionLabel={latestWeeklyEditionLabel}
      ranked={ranked} onSelect={select} coverageNote={isPhone ? null : coverageNote}
    />
  );
  const staleBanner = stale ? <div className="sh-banner">The situation feed hasn’t updated recently — showing the last known state.</div> : null;

  if (!isPhone) {
    // R4a · desktop full-bleed console: the map is the page. One HUD column floats over its left (first screen SPEC §1): the
    // Red official alert lines, then today's stories (the lead's card, the rows, the other alerts) or the selected detail,
    // then Map summary and Data checks. The promise line sits at the top of the free band, view controls at its bottom.
    // Nothing below the fold: "About this map" opens the old fold as a drawer. DOM order = Tab order: the column before the map.
    return (
      <div className={`sh-root gp-console sh-console${stale ? ' sh-stale' : ''}`} style={{ '--sh-map-top': `${mapTop}px`, '--sh-viewbar-h': `${viewbarH}px` }}>
        <h1 className="sh-sr-only">Situation map — Global Perspectives</h1>
        <div className="sh-sr-only" role="status" aria-live="polite">{announcement}</div>
        {bootOverlay}
        {statusSlot ? createPortal(statusLine, statusSlot) : <div className="sh-status-inline">{statusLine}</div>}

        <div className="sh-topline" ref={toplineRef}>
          <OrientationBanner phone={kindsInKey} />
          {staleBanner}
        </div>

        <div className="sh-col sh-col-left">
          {redLines}
          <aside className="sh-rail">{railContent}</aside>
          {/* SPEC §2: the situation brief folds into a closed row; opened, it is the same panel. */}
          <FoldRow className="sh-fold-brief" title="Map summary" hint="lead story and counts by level">
            <HudBriefPanel
              heading={worldDateLabel ? `Situation brief · ${worldDateLabel}` : 'Situation brief'}
              counts={world ? tierCounts : null}
              lede={worldUnavailable ? FEED_UNAVAILABLE_TEXT : (world ? lede : 'Loading the world…')}
              lead={world ? briefLead : null} readingFallback={readingFallback}
            />
          </FoldRow>
          {/* SPEC §2: sensor status folds into a closed row; its hint carries the two ages, the panel stays the same inside. */}
          {sensorRows.length ? (
            <FoldRow className="sh-fold-checks" title="Data checks" hint={dataChecksHint}>
              <HudSensorPanel rows={sensorRows} />
            </FoldRow>
          ) : null}
        </div>

        <div className="sh-band" ref={bandRef}>
          <div className="sh-mapwrap">{mapPane}</div>
        </div>

        <div className="sh-viewbar" role="toolbar" aria-label="Map controls" ref={viewbarRef}>
          {switches}
          {keyButton}
          <Button
            ref={aboutBtnRef} compact className="sh-onmap" onClick={() => setAboutOpen((v) => !v)}
            aria-expanded={aboutOpen} aria-controls="sh-about-panel"
          >
            About this map
          </Button>
        </div>

        {aboutOpen ? (
          <section id="sh-about-panel" className="sh-about" role="region" aria-label="About this map" tabIndex={-1} ref={aboutPanelRef}>
            <Button variant="icon" className="sh-about-close" onClick={() => { setAboutOpen(false); aboutBtnRef.current?.focus?.(); }} label="Close about this map">×</Button>
            <div className="sh-fold sh-fold-drawer">{aboutContent}</div>
            <nav className="sh-about-links" aria-label="Site">
              <Link to="/about">About</Link>
              <Link to="/membership">Membership</Link>
              <Link to="/privacy">Privacy</Link>
              <Link to="/disclosures">Disclosures</Link>
              <Link to="/contact">Contact</Link>
            </nav>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`sh-root gp-console${stale ? ' sh-stale' : ''}`}>
      {/* Review (low): /map had no <h1> — visually-hidden, the visible lede above already carries
          the page's heading look. */}
      <h1 className="sh-sr-only">Situation map — Global Perspectives</h1>
      <div className="sh-sr-only" role="status" aria-live="polite">{announcement}</div>
      {bootOverlay}
      {/* SPEC §2 phone: the sentence and key line come first; the old header lines fold into "Map summary" below. */}
      <OrientationBanner phone />

      {statusLine}

      {staleBanner}

      {/* M7 phone pattern (P1): one tab switch — MAP (default, radar) · LIST · ALERTS. */}
      <Tabs
        variant="phone" idBase="sh" label="Map view" active={phoneTab} onChange={setPhoneTab}
        tabs={[
          { key: 'map', label: 'Map' },
          { key: 'list', label: 'List' },
          { key: 'alerts', label: 'Alerts', count: (!riskMode && otherRowCount) || undefined },
        ]}
      />

      {phoneTab === 'map' ? (
        <div {...tabPanelProps('sh', 'map')} className="sh-phone-panel">
          {/* The map first, so the MAP tab shows a map on its first screen (design round 8); then the lead's card and a way to
              the whole list (first screen SPEC §4). */}
          <div className="sh-mapwrap">{mapPane}</div>
          {redLines}
          {/* The "How serious, by country" layer draws countries, not stories: no card; LIST holds the country list (SPEC §11.5). */}
          {riskMode ? (
            <Button className="sh-allstories" onClick={showList}>Countries by level →</Button>
          ) : (
            <>
              <StoryList variant="lead" {...listProps} />
              {listStatus === 'ready' && rows.length && topicsFreshness !== 'hidden' ? (
                <Button className="sh-allstories" onClick={showList}>All {rows.length} {rows.length === 1 ? 'story' : 'stories'} →</Button>
              ) : null}
            </>
          )}
          <FoldRow className="sh-fold-brief" title="Map summary" hint={hudSummary}>
            <div className="sh-lede">{worldUnavailable ? FEED_UNAVAILABLE_TEXT : (world ? lede : 'Loading the world…')}</div>
            <div className="sh-sub">Global news intelligence, scored and mapped.{world?.next_expected_at ? ` Next update ${fmtIn(world.next_expected_at)}.` : ''}</div>
            <div className="sh-live">
              <span className={`sh-dot${stale ? ' sh-dot-stale' : ''}`} />
              {stale ? 'Data delayed · ' : ''}{mapFileText}
              {world?.next_expected_at && !stale ? <span className="sh-next"> · next {fmtIn(world.next_expected_at)}</span> : null}
            </div>
            <div className="sh-hud-row">
              {world ? <HudBriefPanel counts={tierCounts} lead={briefLead} readingFallback={readingFallback} /> : null}
              {sensorRows.length ? <HudSensorPanel rows={sensorRows} /> : null}
            </div>
          </FoldRow>
          {/* The stale-feed filter creates a containing block for fixed descendants.
              Keep the detail sheet fixed to the phone viewport. */}
          {phoneSheetOpen ? createPortal(
            <BottomSheet
              stop={sheetStop}
              onStopChange={setSheetStop}
              onClose={closeSelection}
              title={sheetTitle}
              subtitle={sheetSubtitle}
            >
              {sheetBody}
            </BottomSheet>, document.body,
          ) : null}
        </div>
      ) : phoneTab === 'list' ? (
        <div {...tabPanelProps('sh', 'list')} className="sh-phone-panel">
          {redLines}
          {riskMode ? (
            <HudCountryRiskFeed
              drawn={countryRiskLayer.drawn} hiddenOld={countryRiskLayer.hiddenOld} loading={countryRiskLayer.loading}
              focusIso3={mapPeek.openId} onSelect={openCountryPage} peek={mapPeek}
            />
          ) : (
            <StoryList variant="list" {...listProps} />
          )}
        </div>
      ) : (
        <div {...tabPanelProps('sh', 'alerts')} className="sh-phone-panel">
          {/* The pins that belong to no story of the list (the stories' own pins are in their rows on LIST). */}
          {redLines}
          {world ? (
            <OtherAlerts
              {...otherAlertsProps} folded={false} onSelect={selectPinFromAlerts}
              emptyText={alertStack.items.length ? ALL_IN_STORIES_TEXT : alertEmpty}
            />
          ) : (
            worldUnavailable ? <p className="sh-muted">{FEED_UNAVAILABLE_TEXT}</p> : <BootLoader variant="inline" className="gp-boot--tight" label="Loading alerts" text="Loading alerts" />
          )}
        </div>
      )}

      <section className="sh-fold" id="sh-fold" ref={foldRef} tabIndex={-1} aria-label="About this map">{aboutContent}</section>
    </div>
  );
}
