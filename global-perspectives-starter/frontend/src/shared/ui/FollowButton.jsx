import { Link } from 'react-router';
import { useMembership } from '@/shared/hooks/useMembership';
import { usePreferences } from '@/shared/hooks/usePreferences';
import Button from '@/shared/ui/Button.jsx';
import '@/shared/ui/ActionButtons.css';

function Bell({ filled }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function FollowButton({ country, signInHref = null }) {
  const { isMember, available, loading: memLoading } = useMembership();
  const { isFollowing, follow, saving, endpointMissing } = usePreferences();

  if (!country || endpointMissing || !available) return null;
  if (memLoading) return null;

  if (!isMember) {
    return (
      <>
        <Button compact to="/membership"
          title={`Follow ${country} to see changes in your account desk — a member feature`}>
          <Bell /> Follow <span className="follow-button__members">· Members</span>
        </Button>
        {signInHref ? <Link to={signInHref}>Sign in</Link> : null}
      </>
    );
  }

  const following = isFollowing(country);
  return (
    <Button
      compact
      onClick={() => follow(country, !following)}
      disabled={saving}
      selected={following}
      title={following
        ? `You follow ${country}; changes show in your account desk. Click to stop.`
        : `Follow ${country} to see changes in your account desk.`}
    >
      <Bell filled={following} /> {following ? 'Following' : 'Follow'}
    </Button>
  );
}
