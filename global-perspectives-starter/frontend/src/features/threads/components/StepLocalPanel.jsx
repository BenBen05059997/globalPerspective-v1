import { useId, useMemo, useRef, useState } from 'react';
import { reportFields } from '@/shared/lib/storyReports.js';
import Button from '@/shared/ui/Button.jsx';
import Card from '@/shared/ui/Card.jsx';
import FoldRow from '@/shared/ui/FoldRow.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import '@/shared/ui/ClaimTag.css';
import { useStepLocalHeadlines } from '@/features/threads/hooks/useStepLocalHeadlines.js';
import { buildLocalViewModel, formatUtcTime, normalizeUrl } from '@/features/threads/lib/localHeadlines.js';
import '@/features/threads/components/StepLocalPanel.css';

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function OutletName({ primaryName, primaryNonLatin, language, rtl, asBold = false }) {
  const props = primaryNonLatin
    ? { lang: language || undefined, dir: rtl ? 'rtl' : undefined }
    : {};
  if (asBold) return <b className="sl-local-led-name" {...props}>{primaryName}</b>;
  return <span className="sl-local-outlet-name" {...props}>{primaryName}</span>;
}

function Headline({ item }) {
  return (
    <div className="sl-local-row">
      {item.translation && (
        <p className="sl-local-en" lang="en">
          <span className="claim-tag">AI translation</span> {item.translation}
        </p>
      )}
      <a
        className={item.translation ? 'sl-local-original' : 'sl-local-en'}
        lang={item.language || undefined}
        dir={item.rtl ? 'rtl' : undefined}
        href={item.link}
        target="_blank"
        rel="noopener noreferrer"
      >
        {item.headline}
      </a>
      <p className="sl-local-meta">
        {item.undated ? <span className="claim-tag sl-tag-warn">Time unknown</span> : item.timeFormatted}
        {item.timeSourceLabel && ` · ${item.timeSourceLabel}`}
        {item.earlierCheck && ` · Matched ${item.earlierCheck}`}
      </p>
    </div>
  );
}

function OutletGroup({ group }) {
  const [lead, ...rest] = group.items;
  return (
    <div className="sl-local-outlet-group">
      <p className="sl-local-outlet">
        <OutletName {...group} />
        {group.nativeName && (
          <span className="sl-local-native" lang={group.language || undefined} dir={group.rtl ? 'rtl' : undefined}>
            {group.nativeName}
          </span>
        )}
        <span className={`claim-tag${group.kind.warn ? ' sl-tag-warn' : ''}`}>{group.kind.label}</span>
      </p>
      <Headline item={lead} />
      {rest.length > 0 && (
        <details className="sl-local-more">
          <summary>{rest.length} more from {group.primaryName}</summary>
          {rest.map((item) => <Headline key={item.id} item={item} />)}
        </details>
      )}
    </div>
  );
}

function LocalSections({ sections }) {
  return sections.map((country) => (
    <div key={country.iso3} className="sl-local-country-block">
      <h3 className="sl-local-country">{country.country}</h3>
      {country.outlets.map((group) => <OutletGroup key={group.outlet} group={group} />)}
    </div>
  ));
}

function SourceRow({ src, refYear, liveUrlSet }) {
  const { url, source, title, publishedAt } = reportFields(src);
  const timeText = formatUtcTime(publishedAt, { refYear });
  const removed = liveUrlSet && url && !liveUrlSet.has(normalizeUrl(url));
  return (
    <div className="sl-local-row">
      {url ? (
        <a className="sl-local-en" href={url} target="_blank" rel="noopener noreferrer">{title || source}</a>
      ) : (
        <p className="sl-local-en">{title || source} (no link)</p>
      )}
      <p className="sl-local-meta">
        {source}
        {timeText && ` · ${timeText}`}
        {removed && ' · no longer in this step’s list'}
      </p>
    </div>
  );
}

function ReportList({ sources, refYear, liveUrlSet, compact = false }) {
  if (!sources.length) return <p className="sl-local-led">No international reports saved with this check.</p>;
  const rows = sources.map((src, i) => (
    <SourceRow key={i} src={src} refYear={refYear} liveUrlSet={liveUrlSet} />
  ));
  if (!compact || rows.length === 1) return rows;
  return (
    <>
      {rows[0]}
      <details className="sl-local-more">
        <summary>{plural(rows.length - 1, 'more international report', 'more international reports')}</summary>
        {rows.slice(1)}
      </details>
    </>
  );
}

function LedgerBody({ ledgerByCountry, isPhone }) {
  return (
    <div className={`sl-local-ledger-grid${isPhone ? ' sl-local-ledger-grid--phone' : ''}`}>
      {ledgerByCountry.map((country) => (
        <div key={country.iso3} className="sl-local-ledger-country">
          <SectionHeader as="p" label={`${country.country} · ${plural(country.totalCount, 'outlet', 'outlets')}`} />
          {country.outlets.map((o) => (
            <p key={o.outlet} className="sl-local-led">
              <OutletName
                primaryName={o.primaryName}
                primaryNonLatin={o.primaryNonLatin}
                language={o.language}
                rtl={o.rtl}
                asBold
              />
              {o.kind.warn || o.kind.label === 'Exile' ? (
                <span className={`claim-tag sl-led-tag${o.kind.warn ? ' sl-tag-warn' : ''}`}>{o.kind.label}</span>
              ) : null}
              {' · '}
              {o.summary}
              {o.detail ? ` · ${o.detail}` : ''}
              {o.earlierCheck && ` · Checked ${o.earlierCheck}`}
            </p>
          ))}
          {country.noTimesGroup ? (
            <p className="sl-local-led">
              {country.noTimesGroup.outlets.map((o, idx) => (
                <span key={o.outlet}>
                  {idx > 0 ? ', ' : ''}
                  <OutletName
                    primaryName={o.primaryName}
                    primaryNonLatin={o.primaryNonLatin}
                    language={o.language}
                    rtl={o.rtl}
                    asBold
                  />
                </span>
              ))}
              {' · '}
              {country.noTimesGroup.summary}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Comparison({ model, isPhone, liveUrlSet }) {
  return (
    <div className={`sl-local-grid${isPhone ? ' sl-local-grid--phone' : ''}`}>
      <div className="sl-local-intl">
        <SectionHeader label="International press" count={model.internationalSources.length} />
        <ReportList
          sources={model.internationalSources}
          refYear={model.refYear}
          liveUrlSet={model.liveDrift ? liveUrlSet : null}
          compact={isPhone}
        />
      </div>
      <div className="sl-local-press">
        <SectionHeader label="Local press" count={model.matchedCount} />
        {model.feedWindow && <p className="sl-local-meta">Local feed times{model.reactionCount > 0 ? ' including follow-ups' : ''} · {model.feedWindow}</p>}
        <LocalSections sections={model.sameStep} />
        {model.reactions.length > 0 && (
          <FoldRow title="Reactions and follow-ups" hint={model.reactionCount} defaultOpen={!model.sameStep.length}>
            <LocalSections sections={model.reactions} />
          </FoldRow>
        )}
      </div>
    </div>
  );
}

function CheckDetails({ model, isPhone, liveUrlSet }) {
  const coverage = model.readOutlets
    ? `${plural(model.readOutlets, 'outlet', 'outlets')} read in ${plural(model.readCountryCount, 'country', 'countries')}`
    : 'No outlets read';
  return (
    <>
      {model.earlierReads.map((read) => (
        <FoldRow key={read.runAt} title={`Earlier check · ${read.runAtShort || read.runAt}`} hint={read.outletNames.join(', ')} hintBelow>
          {read.storyTitle && <p className="sl-local-led">{read.storyTitle}</p>}
          <ReportList sources={read.internationalSources} refYear={model.refYear} liveUrlSet={liveUrlSet} />
        </FoldRow>
      ))}
      {model.ledgerByCountry.length > 0 && (
        <FoldRow title="Coverage details" hint={coverage} hintBelow={isPhone}>
          <p className="sl-local-meta">
            Checked {model.runAtFull || model.runAt} · step {model.shortStepId} · headlines and available snippets only · feed times may reflect updates
          </p>
          <p className="sl-local-led">{model.ledgerSummary}</p>
          <LedgerBody ledgerByCountry={model.ledgerByCountry} isPhone={isPhone} />
        </FoldRow>
      )}
    </>
  );
}

function LocalCheck({ model, liveSources, isPhone }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);
  const id = useId();
  const hasMatches = model.matchedCount > 0;
  const changed = model.liveDrift || model.currentSourcesMissing;
  const liveUrlSet = new Set(liveSources.map((s) => normalizeUrl(s?.url)).filter(Boolean));
  const compareSet = model.currentSourcesMissing
    ? new Set(model.internationalSources.map((s) => normalizeUrl(s?.url)).filter(Boolean))
    : liveUrlSet;
  const checkTime = model.runAtShort ? ` · ${model.runAtShort}` : '';

  return (
    <div className="sl-step-extra" onKeyDown={(event) => {
      if (event.key !== 'Escape' || !open) return;
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }}>
      {hasMatches ? (
        <Button
          compact
          ref={trigger}
          className="sl-compare-btn"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
        >
          Compare headlines · {model.matchedCount} from {plural(model.matchedOutletCount, 'outlet', 'outlets')}
        </Button>
      ) : (
        <p className="sl-local-plain">
          {model.readOutlets === 0 ? 'No local outlets could be read' : 'No local report linked to this update'}
          {checkTime}
        </p>
      )}

      <div id={id} hidden={hasMatches && !open}>
        {(!hasMatches || open) && (
          <Card pad={isPhone ? 'sm' : 'md'} className="sl-step-card sl-step-card--local">
            {changed && (
              <div className="sl-local-drift">
                <p className="sl-local-led">
                  <span className="claim-tag sl-tag-warn">{model.currentSourcesMissing ? 'Current reports unavailable' : 'Step changed'}</span>
                  Saved international reports{checkTime}
                </p>
                {!hasMatches && (
                  <FoldRow title={plural(model.internationalSources.length, 'saved report', 'saved reports')}>
                    <ReportList sources={model.internationalSources} refYear={model.refYear} liveUrlSet={model.liveDrift ? liveUrlSet : null} />
                  </FoldRow>
                )}
              </div>
            )}
            {hasMatches && (
              <p className="sl-local-meta">Last checked {model.runAtFull || model.runAt}. Publishers may update the linked articles.</p>
            )}
            {hasMatches && model.note && (
              <div className="sl-local-note">
                <SectionHeader as="p" label="AI comparison of reports" />
                <p className="sl-local-led">{model.note}</p>
              </div>
            )}
            {hasMatches && <Comparison model={model} isPhone={isPhone} liveUrlSet={liveUrlSet} />}
            <CheckDetails model={model} isPhone={isPhone} liveUrlSet={compareSet} />
          </Card>
        )}
      </div>
    </div>
  );
}

export default function StepLocalPanel({ storyId, entry, isPhone }) {
  const { data, loading, error } = useStepLocalHeadlines(storyId, entry?.eventId);
  const model = useMemo(() => buildLocalViewModel(data, entry?.sources), [data, entry]);
  if (loading) return null;
  if (!model) return (
    <p className="sl-note">
      {error ? 'Local reports are temporarily unavailable.' : 'No local check on file for this update.'}
    </p>
  );
  return (
    <LocalCheck
      key={`${storyId}:${entry.eventId}`}
      model={model}
      liveSources={entry.sources || []}
      isPhone={isPhone}
    />
  );
}
