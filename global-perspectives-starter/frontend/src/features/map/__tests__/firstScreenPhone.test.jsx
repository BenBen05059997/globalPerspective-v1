// The first screen on phones (first screen SPEC §4, BOARD ruling 8), on the real 6 Dec files: the map at 25% of the screen height
// with a 150 px floor; only Map key floats on it, Globe | Radar and the layer switch sit at the top of the Map key sheet; MAP shows
// the lead's card under the map and "All 21 stories →"; LIST every story as a row; ALERTS the alerts of no story.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { topicsHook, world, NOW, LEAD } from '@/features/map/__tests__/firstScreenData.js';

// The card's kicker: "Last change of our read · " then the move, kept on one line in its own span.
const kicker = (move) => (_, el) => el?.classList?.contains('gp-lc__k') && el.textContent === `Last change of our read · ${move}`;

const S = vi.hoisted(() => ({ hook: null, world: null, radar: null }));

vi.mock('@/features/map/hooks/useWorld.js', () => ({
  useWorld: () => ({ world: S.world, situations: S.world?.situations || [], loading: false, error: null, stale: false }),
  useSituationDetail: () => ({ detail: null, status: 'ready' }),
}));
vi.mock('@/shared/data/useGeminiTopics.js', () => ({ useGeminiTopics: () => S.hook }));
vi.mock('@/shared/hooks/useDailyBrief.js', () => ({ useDailyBrief: () => ({ brief: null }), MAX_LOOKBACK_DAYS: 30 }));
vi.mock('@/features/threads', () => ({
  useWebIndex: () => ({ index: null, loading: false, failed: false }), deriveFromIndex: () => ({ fedInto: [], fedFrom: [] }),
}));
vi.mock('@/features/briefings', () => ({ useWeeklyBrief: () => ({ brief: null }) }));
vi.mock('@/features/countries', () => ({ CountryCardV2: () => null }));
vi.mock('@/features/map/hooks/useStoryCardData.js', () => ({
  useStoryCardData: () => ({ loading: false, summary: null, analysis: null, summaryError: false, analysisError: false, fetchError: false }),
}));
vi.mock('@/shared/api/linksView.js', () => ({ useLinksView: () => ({ data: null }) }));
vi.mock('@/features/map/hooks/usePausedSince.js', () => ({ usePausedSince: () => ({ paused: null }) }));
vi.mock('@/features/map/hooks/useCountryRiskLayer.js', () => ({ useCountryRiskLayer: () => ({ drawn: [], hiddenOld: 0, loading: false }) }));
vi.mock('@/shared/hooks/useIsPhone.js', () => ({ useIsPhone: () => true, default: () => true, PHONE_BREAKPOINT: 900 }));
vi.mock('@/shared/map/RadarMap.jsx', () => ({ default: (p) => { S.radar = p; return <div data-testid="radar" />; } }));

async function renderHome() {
  const SituationHome = (await import('@/features/map/SituationHome.jsx')).default;
  return render(<MemoryRouter><SituationHome /></MemoryRouter>);
}
const tab = (name) => screen.getByRole('tab', { name });
const innerHeight = window.innerHeight;

beforeEach(() => {
  localStorage.clear(); vi.resetModules();
  S.hook = topicsHook(); S.world = world(); S.radar = null;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(window, 'innerHeight', { value: innerHeight, configurable: true });
});

describe('first screen — phone', () => {
  it('the map is 25% of the screen height with a 150 px floor', async () => {
    Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
    const tall = await renderHome();
    expect(S.radar.height).toBe(211);
    tall.unmount();
    vi.resetModules();
    Object.defineProperty(window, 'innerHeight', { value: 480, configurable: true });
    await renderHome();
    expect(S.radar.height).toBe(150);
  });

  it('MAP: the lead\'s card (title h2) under the map, then "All 21 stories →", which opens LIST with focus on its panel', async () => {
    await renderHome();
    const panel = screen.getByRole('tabpanel');
    const card = panel.querySelector('article.sh-lead');
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent('Tanker fires in the Strait of Hormuz');
    expect(within(card).getByText(kicker('84 → 80 on Dec 6'))).toBeInTheDocument();
    expect(panel.querySelector('[data-story-id]')).toBeNull(); // no rows on MAP
    fireEvent.click(within(panel).getByRole('button', { name: 'All 21 stories →' }));
    expect(tab(/^list$/i)).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('tabpanel')));
  });

  it('map file failed: the Map summary hint says the feed is unavailable, never "quiet"; the card still shows', async () => {
    S.world = null;
    await renderHome();
    const hint = document.querySelector('.sh-fold-brief .gp-fold__hint');
    expect(hint.textContent).toBe('situation feed unavailable');
    expect(document.querySelector('article.sh-lead')).toBeInTheDocument();
  });

  it('LIST: every story as a row, the lead as row 1 (not a second card)', async () => {
    await renderHome();
    fireEvent.click(tab(/^list$/i));
    const panel = screen.getByRole('tabpanel');
    const ids = [...panel.querySelectorAll('[data-story-id]')].map((b) => b.getAttribute('data-story-id'));
    expect(ids).toEqual(S.hook.firstScreen.order);
    expect(ids[0]).toBe(LEAD);
    expect(panel.querySelector('.sh-lead')).toBeNull();
  });

  it('ALERTS: the 17 alerts of no story under their own header; the badge counts its rows', async () => {
    await renderHome();
    expect(tab(/alerts/i).textContent).toMatch(/17$/);
    fireEvent.click(tab(/alerts/i));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByRole('heading', { level: 2, name: /Other alerts on the map\s?· 17/ })).toBeInTheDocument();
    expect(panel.querySelectorAll('.al-card')).toHaveLength(17);
  });

  it('only Map key floats on the map; the layer switch and its Lead story row are in the Map key sheet', async () => {
    await renderHome();
    const controls = document.querySelector('.sh-controls');
    expect(within(controls).getAllByRole('button')).toHaveLength(1);
    expect(within(controls).queryByRole('radio')).toBeNull();
    fireEvent.click(within(controls).getByRole('button', { name: /Map key/ }));
    const legend = screen.getByRole('region', { name: /how to read the map/i });
    expect(within(legend).getByRole('radio', { name: 'How serious, by country' })).toBeInTheDocument();
    const strong = within(legend).getByText('Strong · where its newest step happened').closest('.sh-leg');
    expect(strong).not.toHaveClass('sh-leg-off'); // the lead is lit: nothing is selected
  });

  it('Map key is a square of four dots named "Map key"; the radar\'s own "Scan again" is off and lives in the sheet', async () => {
    await renderHome();
    const key = within(document.querySelector('.sh-controls')).getByRole('button', { name: 'Map key' });
    expect(key.querySelectorAll('.sh-key-dot')).toHaveLength(4);
    expect(S.radar.scanControl).toBe(false);
    const before = S.radar.scanSignal;
    fireEvent.click(key);
    fireEvent.click(within(screen.getByRole('region', { name: /how to read the map/i })).getByRole('button', { name: 'Scan again' }));
    expect(S.radar.scanSignal).toBe(before + 1);
    expect(screen.queryByRole('region', { name: /how to read the map/i })).toBeNull(); // the sheet closed
    expect(document.activeElement).toBe(key);
  });

  it('a switch in the Map key sheet applies, closes the sheet and returns focus to Map key (C15)', async () => {
    await renderHome();
    const key = within(document.querySelector('.sh-controls')).getByRole('button', { name: 'Map key' });
    fireEvent.click(key);
    fireEvent.click(within(screen.getByRole('region', { name: /how to read the map/i })).getByRole('radio', { name: 'How serious, by country' }));
    expect(screen.queryByRole('region', { name: /how to read/i })).toBeNull();
    expect(document.activeElement).toBe(key);
    expect(S.radar.countryRisk).toBeDefined();
  });

  it('"How serious, by country" layer: no card on MAP, "Countries by level →" opens LIST; no ALERTS badge; an alert brings the stories layer back (C14)', async () => {
    localStorage.setItem('gp_map_layer', 'risk');
    await renderHome();
    const panel = screen.getByRole('tabpanel');
    expect(panel.querySelector('.sh-lead')).toBeNull();
    expect(within(panel).queryByRole('button', { name: /All 21 stories/ })).toBeNull();
    expect(tab(/alerts/i).textContent).toBe('Alerts');
    fireEvent.click(within(panel).getByRole('button', { name: 'Countries by level →' }));
    expect(tab(/^list$/i)).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('region', { name: 'Country risk feed' })).toBeInTheDocument();
    fireEvent.click(tab(/alerts/i));
    fireEvent.click(screen.getByRole('tabpanel').querySelector('.al-card'));
    expect(tab(/^map$/i)).toHaveAttribute('aria-selected', 'true');
    expect(S.radar.situations.length).toBeGreaterThan(0); // the stories layer again: pins are drawn
    expect(document.querySelector('.sheet')).toBeInTheDocument();
  });

  it('every pin in a story: ALERTS has no header and no badge, only the sentence (C19)', async () => {
    const linked = new Set([...Object.keys(S.hook.stories), ...Object.keys(S.hook.threadStories)]);
    S.world.situations = S.world.situations.filter((s) => linked.has(s.leadThreadId || s.threadId));
    await renderHome();
    expect(tab(/alerts/i).textContent).toBe('Alerts');
    fireEvent.click(tab(/alerts/i));
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).queryByRole('heading')).toBeNull();
    expect(within(panel).getByText('Every alert on the map is linked to a story in the list.')).toBeInTheDocument();
  });

  it('selecting a row from LIST lands on MAP with the sheet at half; the lighting is off while it is open', async () => {
    await renderHome();
    fireEvent.click(tab(/^list$/i));
    fireEvent.click(screen.getByRole('tabpanel').querySelector('[data-story-id="thread-ukraine-launches-biggest-drone-83434b"]'));
    expect(tab(/^map$/i)).toHaveAttribute('aria-selected', 'true');
    expect(document.querySelector('.sheet')).toHaveClass('sheet-half');
    expect(S.radar.shading.filter((e) => e.lead)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(S.radar.shading.filter((e) => e.lead).length).toBeGreaterThan(0);
  });
});
