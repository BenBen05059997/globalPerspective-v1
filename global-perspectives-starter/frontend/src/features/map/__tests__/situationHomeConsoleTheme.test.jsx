import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SituationHome from '@/features/map/SituationHome.jsx';

vi.mock('@/features/map/hooks/useWorld.js', () => ({
  useWorld: () => ({ world: null, situations: [], loading: false, error: null, asOf: null, stale: false }),
  useSituationDetail: () => ({ detail: null }),
}));

vi.mock('@/shared/hooks/useDailyBrief.js', () => ({
  useDailyBrief: () => ({ brief: null, servedDateKey: null, loading: false, error: null }),
  MAX_LOOKBACK_DAYS: 30,
}));

vi.mock('@/shared/data/useGeminiTopics.js', () => ({
  useGeminiTopics: () => ({ topics: [], loading: false, error: null, isStale: false, updatedAt: null, generatedDate: null }),
}));

describe('SituationHome — console theme class', () => {
  it('renders the page root with sh-root and gp-console together', () => {
    const { container } = render(<MemoryRouter><SituationHome /></MemoryRouter>);
    const root = container.querySelector('.sh-root');
    expect(root).toBeInTheDocument();
    expect(root.classList.contains('gp-console')).toBe(true);
  });
});
