import { usePreferences } from '@/shared/hooks/usePreferences';
import { useMembership } from '@/shared/hooks/useMembership';
import { useDeskChanges } from '@/features/account/hooks/useDeskChanges';
import { useDailyBrief, MAX_LOOKBACK_DAYS } from '@/shared/hooks/useDailyBrief';
import { pausedSince } from '@/shared/lib/freshness';
import DeskSinceLastVisit from '@/features/account/components/DeskSinceLastVisit';
import DeskFollowing from '@/features/account/components/DeskFollowing';
import { SavedPanel } from '@/features/account/components/SavedPanel';
import '@/features/account/components/Desk.css';
import Card from '@/shared/ui/Card.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';

export default function DeskPanel({ savedItems, savedLoading, onUnsave }) {
  const { isMember } = useMembership();
  const { prefs, loading: prefsLoading } = usePreferences();
  const followedCountries = prefs.followedCountries || [];

  const fetchCountries = isMember ? followedCountries : [];
  const { results, loading: changesLoading } = useDeskChanges(fetchCountries);

  const { brief: latestBrief, loading: briefLoading, error: briefError } = useDailyBrief();
  const paused = pausedSince({
    newestAnalysisAt: latestBrief?.generatedAt,
    searched: !briefLoading && !briefError,
    lookbackDays: MAX_LOOKBACK_DAYS,
  });

  return (
    <div className="desk-grid">
      <DeskSinceLastVisit
        isMember={isMember}
        followedCountries={followedCountries}
        countryResults={results}
        loading={prefsLoading || changesLoading}
        paused={paused}
      />
      <div className="desk-right">
        <DeskFollowing
          isMember={isMember}
          followedCountries={followedCountries}
          countryResults={results}
        />
        <Card as="section" pad="sm" className="desk-saved">
          <SectionHeader label="SAVED" />
          <SavedPanel savedItems={savedItems} savedLoading={savedLoading} onUnsave={onUnsave} />
        </Card>
      </div>
    </div>
  );
}
