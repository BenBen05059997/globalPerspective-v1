import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { buildDeskRows, isStaleSince, readLastVisit, writeLastVisit } from '@/features/account/lib/desk';
import EntityLink from '@/shared/ui/EntityLink.jsx';
import { ROUTE } from '@/shared/lib/links.js';
import Card from '@/shared/ui/Card.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';

export default function DeskSinceLastVisit({ isMember, followedCountries, countryResults, loading, paused }) {
  const lastVisitRef = useRef(undefined);
  if (lastVisitRef.current === undefined) lastVisitRef.current = readLastVisit();
  const lastVisitIso = lastVisitRef.current;

  useEffect(() => {
    if (loading) return undefined;
    const timer = setTimeout(() => writeLastVisit(), 10000);
    return () => {
      clearTimeout(timer);
      writeLastVisit();
    };
  }, [loading]);

  if (!isMember) {
    return (
      <Card as="section" pad="sm" className="desk-changes">
        <SectionHeader label="SINCE YOUR LAST VISIT" />
        <p className="desk-empty">
          Following countries is part of membership. <Link to="/membership">See membership →</Link>
        </p>
      </Card>
    );
  }

  if (!followedCountries || followedCountries.length === 0) {
    return (
      <Card as="section" pad="sm" className="desk-changes">
        <SectionHeader label="SINCE YOUR LAST VISIT" />
        <p className="desk-empty">
          You don't follow any country yet · <Link to={ROUTE.countries}>Follow from a country page.</Link>
        </p>
      </Card>
    );
  }

  if (loading) {
    return (
      <Card as="section" pad="sm" className="desk-changes">
        <SectionHeader label="SINCE YOUR LAST VISIT" />
        <div className="desk-skeleton-row" />
        <div className="desk-skeleton-row" />
        <div className="desk-skeleton-row" />
      </Card>
    );
  }

  const erroredCountries = countryResults.filter((r) => r.error).map((r) => r.country);
  const { rows, firstVisit, anyGated, newestAsOf } = buildDeskRows(countryResults, lastVisitIso);
  const staleLabel = isStaleSince(newestAsOf);

  return (
    <Card as="section" pad="sm" className="desk-changes">
      <SectionHeader label="SINCE YOUR LAST VISIT" />

      {firstVisit && (
        <p className="desk-note">First visit on this browser — showing the latest changes.</p>
      )}

      {rows.length === 0 && !firstVisit && erroredCountries.length < countryResults.length && (
        <p className="desk-empty">No changes since your last visit.</p>
      )}

      {rows.map((r) => (
        <div key={r.key} className="desk-row">
          <div className="desk-row-head">
            {r.dateLabel} · <EntityLink kind="country" id={r.country}>{r.country.toUpperCase()}</EntityLink>
            {r.axisLine ? ` · ${r.axisLine}` : ''}
          </div>
          {r.triggerTitle && (
            <div className="desk-row-after">
              After: {r.triggerHref ? <EntityLink kind="story" to={r.triggerHref} topic={{ title: r.triggerTitle }}>{r.triggerTitle}</EntityLink> : r.triggerTitle}
              {r.triggerDateLabel ? ` (${r.triggerDateLabel})` : ''}
            </div>
          )}
          {r.why && (
            <div className="desk-row-why">
              <span className="desk-row-why-label">MODEL JUDGMENT · stored explanation · </span>
              {r.why}
            </div>
          )}
        </div>
      ))}

      {erroredCountries.map((c) => (
        <p key={c} className="desk-error-line">Couldn't load changes for {c}.</p>
      ))}

      {anyGated && <p className="desk-note">Earlier changes are part of membership.</p>}
      {staleLabel && (
        <p className="desk-note">No new changes since {staleLabel}{paused ? ' — analysis paused.' : '.'}</p>
      )}
    </Card>
  );
}
