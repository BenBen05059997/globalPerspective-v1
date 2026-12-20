import { useMemo } from 'react';
import { Link } from 'react-router';
import { knownStoryTitles, linkMentions } from '@/features/map/lib/cardMentions.js';
import { useStoryCardData } from '@/features/map/hooks/useStoryCardData.js';
import { summaryFacts, firstSentences } from '@/shared/lib/cardText.js';
import { rootCauseSteps } from '@/shared/lib/rootCause.js';
import CategoryTag from '@/shared/ui/CategoryTag.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';
import { freshnessState } from '@/shared/lib/freshness.js';
import { storyHref } from '@/shared/lib/links.js';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import { StoryName, storyName } from '@/shared/ui/StoryCard.jsx';
import LinkSign from '@/shared/ui/LinkSign.jsx';
import { useLinksView } from '@/shared/api/linksView.js';
import { pairPlaces, signEligible } from '@/shared/lib/linkLine.js';

function fmtDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function Mentions({ text, known }) {
  const segs = useMemo(() => linkMentions(text, known), [text, known]);
  return segs.map((seg, i) => (seg.threadId
    ? <EntityLink kind="story" key={i} inline id={seg.threadId} topic={{ title: seg.text }} data-mention={seg.threadId}>{seg.text}</EntityLink>
    : <span key={i}>{seg.text}</span>));
}

export default function StoryCard({ topic, asOf, onBack, webThreads = null, linked = null }) {
  const { loading, summary, analysis, summaryError, analysisError } = useStoryCardData(topic);
  const known = useMemo(() => knownStoryTitles(webThreads, topic?.threadId || null), [webThreads, topic?.threadId]);
  const linksView = useLinksView(topic?.threadId || null).data;
  if (!topic) return null;

  const category = topic.category ? String(topic.category) : null;
  const name = storyName(topic.name, topic.title);
  const primaryCountry = topic.primaryCountry || (Array.isArray(topic.regions) ? topic.regions[0] : null);
  const topicOwnDate = topic.date || topic.publishedAt || topic.firstSeenAt || topic.updatedAt || null;
  const ownDateLabel = topicOwnDate ? fmtDate(topicOwnDate) : null;
  const feedDateLabel = !ownDateLabel ? fmtDate(asOf) : null;
  const effectiveAsOf = topicOwnDate || asOf;
  const ageDays = effectiveAsOf ? (Date.now() - new Date(effectiveAsOf).getTime()) / 86400000 : null;
  const isOlder = freshnessState(ageDays) === 'older';

  const summaryItems = !summaryError && summary?.content ? summaryFacts(summary.content, 3) : [];
  const summaryText = summaryItems.length ? summaryItems : null;
  const summaryDateLabel = fmtDate(summary?.generatedAt);
  const trajectoryText = !analysisError && analysis?.trajectory ? firstSentences(analysis.trajectory, 2) : null;
  const causeSteps = !analysisError && analysis?.rootCauseChain ? rootCauseSteps(analysis.rootCauseChain).slice(0, 3) : [];
  const analysisDateLabel = fmtDate(analysis?.generatedAt);

  const openFullStoryHref = topic.threadId ? storyHref(topic.threadId) : null;

  const linkedInto = linked?.into || [];
  const linkedFrom = linked?.from || [];
  const hasBody = summaryText || trajectoryText || causeSteps.length > 0 || linkedInto.length > 0 || linkedFrom.length > 0;

  return (
    <div className="sh-detail sc-card">
      <button className="sh-back" onClick={onBack}>← Today’s stories</button>

      <div className="sc-head">
        <div className="sc-head-row">
          <CategoryTag category={category} />
          {primaryCountry ? <EntityLink kind="country" id={primaryCountry} className="sc-country">{primaryCountry}</EntityLink> : null}
          {ownDateLabel ? <span className="sc-updated">updated {ownDateLabel}</span> : feedDateLabel ? <span className="sc-updated">stories from {feedDateLabel}</span> : null}
          {isOlder ? <span className="sh-older">older</span> : null}
        </div>
        <h2 className="sc-title">{name ? <StoryName name={name} /> : topic.title}</h2>
      </div>

      {loading ? (
        <BootLoader variant="inline" label="Loading the story card" text="Loading the story card" />
      ) : hasBody ? (
        <>
          {summaryText ? (
            <section className="sc-section">
              <SectionHeader as="h3" label="What is happening" />
              <ul className="sc-facts">{summaryText.map((f, i) => <li key={i} className="sc-text"><Mentions text={f} known={known} /></li>)}</ul>
              <p className="sc-model-tag">AI SUMMARY OF THE SOURCES{summaryDateLabel ? ` · ${summaryDateLabel}` : ''}</p>
            </section>
          ) : null}

          {trajectoryText ? (
            <section className="sc-section">
              <SectionHeader as="h3" label="What it means" />
              <p className="sc-text"><Mentions text={trajectoryText} known={known} /></p>
              <p className="sc-model-tag">MODEL JUDGMENT{analysisDateLabel ? ` · analysis ${analysisDateLabel}` : ''}</p>
            </section>
          ) : null}

          {causeSteps.length ? (
            <section className="sc-section">
              <SectionHeader as="h3" label="Why" />
              {causeSteps.map((step) => (
                <div key={step.key} className="sc-cause-step">
                  {step.label ? <span className="sc-cause-label">{step.label}</span> : null}
                  <p className="sc-text">
                    <span className="sc-basis sc-basis--inference" data-basis="inference">INFERENCE</span>
                    <Mentions text={step.text} known={known} />
                  </p>
                </div>
              ))}
              <p className="sc-model-tag">MODEL JUDGMENT · <span className="sc-basis sc-basis--inference">INFERENCE</span> model judgment, not a reported fact</p>
            </section>
          ) : null}

          {linkedInto.length || linkedFrom.length ? (
            <section className="sc-section" data-testid="card-linked">
              <SectionHeader as="h3" label="Linked stories" />
              {[['feeds', '→ Feeds into:', linkedInto], ['fed', '← Fed by:', linkedFrom]].flatMap(([dir, word, list]) => list.map((l) => (
                <p key={`${dir}-${l.id}`} className="gp-linkline gp-linkline--row" data-testid="card-link-row">
                  {signEligible(l.confidence) ? (
                    <span className="gp-linkline__sign">
                      <LinkSign dir={dir} mineCategory={category} otherCategory={webThreads?.[l.id]?.category || null} places={pairPlaces([topic.threadId], [linksView], l.id)} />
                    </span>
                  ) : null}
                  <span className="gp-linkline__dir">{word}</span>
                  <span className="gp-linkline__story"><EntityLink kind="story" inline id={l.id} topic={{ title: l.title }}>{l.title}</EntityLink>{l.confidence ? ` (${l.confidence})` : ''}</span>
                </p>
              )))}
              <p className="sc-model-tag"><span className="sc-basis sc-basis--inference">INFERENCE</span> model judgment from the story-web index, not a reported fact</p>
            </section>
          ) : null}
        </>
      ) : null}

      <div className="sh-detail-foot sc-foot">
        {openFullStoryHref ? <Link to={openFullStoryHref}>Open full story →</Link> : null}
      </div>
    </div>
  );
}
