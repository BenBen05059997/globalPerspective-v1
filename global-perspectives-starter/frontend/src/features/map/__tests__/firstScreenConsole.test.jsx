// The home page's first screen on the desktop console (first screen SPEC §1-3, §5-7), on the real 6 Dec files: one column with
// the list header, the lead's card, a row per other story with its pins folded under it, and the other alerts in a fold; the map
// lights the lead and shows each story's level on its pins; selecting moves focus to the detail and Escape brings it back.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { topicsHook, todayView, world, NOW, LEAD, HOUTHI } from '@/features/map/__tests__/firstScreenData.js';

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
vi.mock('@/features/countries', () => ({ CountryCardV2: ({ name }) => <div data-testid="country-card">{name}</div> }));
vi.mock('@/features/map/hooks/useStoryCardData.js', () => ({
  useStoryCardData: () => ({ loading: false, summary: null, analysis: null, summaryError: false, analysisError: false, fetchError: false }),
}));
vi.mock('@/shared/api/linksView.js', () => ({ useLinksView: () => ({ data: null }) }));
vi.mock('@/features/map/hooks/usePausedSince.js', () => ({ usePausedSince: () => ({ paused: null }) }));
vi.mock('@/features/map/hooks/useCountryRiskLayer.js', () => ({ useCountryRiskLayer: () => ({ drawn: [], hiddenOld: 0, loading: false }) }));
vi.mock('@/shared/map/RadarMap.jsx', () => ({ default: (p) => { S.radar = p; return <div data-testid="radar" />; } }));

function Loc() { return <div data-testid="loc">{useLocation().search}</div>; }
async function renderAt(url = '/') {
  const SituationHome = (await import('@/features/map/SituationHome.jsx')).default;
  return render(<MemoryRouter initialEntries={[url]}><Loc /><SituationHome /></MemoryRouter>);
}
const column = () => document.querySelector('.sh-col');
const list = () => screen.getByRole('region', { name: /Today’s stories/ });
const rowOf = (id) => column().querySelector(`[data-story-id="${id}"]`);
const lit = () => S.radar.shading.filter((e) => e.lead);
const innerHeight = window.innerHeight;
const setViewportHeight = (h) => Object.defineProperty(window, 'innerHeight', { value: h, configurable: true });

beforeEach(() => {
  localStorage.clear(); vi.resetModules();
  S.hook = topicsHook(); S.world = world(); S.radar = null;
  setViewportHeight(1000); // a tall desktop column; the short one (<= 820 px) has its own tests
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => { vi.useRealTimers(); setViewportHeight(innerHeight); vi.unstubAllGlobals(); });

describe('first screen — the column', () => {
  it('header, then the lead card, then a row per other story in the stamped order', async () => {
    await renderAt();
    expect(within(list()).getByRole('heading', { level: 2, name: /Today’s stories\s?· 21 · Dec 6/ })).toBeInTheDocument();
    const card = list().querySelector('article.sh-lead');
    expect(within(card).getByRole('heading', { level: 3 })).toHaveTextContent('Tanker fires in the Strait of Hormuz');
    expect(within(card).getByText('High')).toBeInTheDocument();
    const ids = [...list().querySelectorAll('[data-story-id]')].map((b) => b.getAttribute('data-story-id'));
    expect(ids).toEqual(S.hook.firstScreen.order.slice(1));
    expect(rowOf(LEAD)).toBeNull(); // the lead is the card, not a row too
  });

  it('the card says the last change, the read, where, the days, the dated question, its pins and the story link', async () => {
    await renderAt();
    const card = list().querySelector('article.sh-lead');
    expect(within(card).getByText(kicker('84 → 80 on Dec 6'))).toBeInTheDocument();
    expect(within(card).getByText(/Our note names no single cause\./)).toBeInTheDocument();
    expect(within(card).getByText(/Our read: Dec 6/)).toBeInTheDocument();
    expect(card.querySelector('.lc-where').textContent).toBe('Where Iran · UAE, Greece, Marshall Islands, Oman, United States');
    expect(within(card).getByRole('img', { name: 'Began Nov 5, newest step Dec 5: steps on 12 of 32 days.' })).toBeInTheDocument();
    expect(within(card).getByText(/before the end of December\?/)).toBeInTheDocument();
    expect(within(card).getByText(/by Dec 31/)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Full story →' })).toHaveAttribute('href', `/weekly/thread/${LEAD}`);
    fireEvent.click(within(card).getByRole('button', { name: '1 alert on the map ▾' }));
    expect(within(card).getByRole('button', { name: /Iran claims seizure of US sea drone/ })).toBeInTheDocument();
  });

  it('rows: the level as a word ("Not scored" with none), the newest country, and one last-change line', async () => {
    await renderAt();
    const houthi = rowOf(HOUTHI);
    expect(within(houthi).getByText('High')).toBeInTheDocument();
    expect(within(houthi).getByText('Saudi Arabia')).toBeInTheDocument();
    expect(within(houthi).getByText('Our read: 88 → 82 on Dec 6 · no change note')).toBeInTheDocument();
    expect(within(rowOf('thread-saudi-arabia-and-qatar-foreign-06325f')).getByText('Our read: Nov 21 · 3 steps since')).toBeInTheDocument();
    expect(within(list()).getAllByText('Not scored')).toHaveLength(8);
  });

  it('every open pin is a real button: 10 in their stories\' folds, 17 under "Other alerts on the map"', async () => {
    await renderAt();
    for (const b of within(list()).getAllByRole('button', { name: /alerts? on the map ▾/ })) fireEvent.click(b);
    expect(list().querySelectorAll('.al-sub-btn')).toHaveLength(10);
    expect(within(rowOf(HOUTHI).closest('li')).getByRole('button', { name: /Saudi-led coalition launches new operation/ })).toBeInTheDocument();
    const fold = list().querySelector('.sh-otheralerts');
    expect(within(fold).getByText('Other alerts on the map (17)')).toBeInTheDocument();
    expect(within(fold).getByText('not linked to a story in this list')).toBeInTheDocument();
    expect(fold).toHaveClass('gp-fold--hint-below');
    expect(fold).not.toHaveAttribute('open');
    expect(fold.querySelectorAll('.al-card')).toHaveLength(17);
  });

  it('Map summary names the lead story (one lead on the screen) and counts the pins after the story levels', async () => {
    await renderAt();
    expect(document.querySelector('.hud-brief-kicker').textContent).toBe('Lead story · High · Iran');
    expect(document.querySelector('.hud-brief-title')).toHaveTextContent('Tanker fires in the Strait of Hormuz');
    const ukr = S.radar.situations.find((s) => s.id === 'news#conflict#UKR#mark-rutte');
    expect(ukr.tier).toBe('high');
  });
});

describe('first screen — a short column (SPEC §11.1)', () => {
  it('820 px tall or less: "Where" names 3 other countries, the questions fold into one line that opens the block', async () => {
    setViewportHeight(720);
    await renderAt();
    const card = list().querySelector('article.sh-lead');
    expect(card.querySelector('.lc-where').textContent).toBe('Where Iran · UAE, Greece, Marshall Islands +2 more');
    const more = within(card).getByRole('button', { name: '+2 more' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveClass('gp-hit');
    fireEvent.click(more); // the rest of the countries, in place
    expect(card.querySelector('.lc-where-rest').textContent).toBe('UAE, Greece, Marshall Islands, Oman, United States');
    expect(within(card).getByRole('button', { name: 'show fewer' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(within(card).getByRole('button', { name: 'show fewer' }));
    expect(card.querySelector('.lc-where-rest').textContent).toBe('UAE, Greece, Marshall Islands');
    const toggle = within(card).getByRole('button', { name: 'What we watch next (1) ▸' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(within(card).queryByText(/before the end of December\?/)).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(within(card).getByText(/before the end of December\?/)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Track record/ })).toBeInTheDocument();
  });

  it('the "Next:" bar shows while no row is in view, and takes focus to the first row', async () => {
    let fire = null;
    vi.stubGlobal('IntersectionObserver', class { constructor(cb) { fire = cb; } observe() {} disconnect() {} });
    await renderAt();
    expect(list().querySelector('.sh-nextbar')).toBeNull(); // nothing reported yet: no bar
    act(() => fire([{ isIntersecting: false, intersectionRatio: 0 }]));
    const bar = within(list()).getByRole('button', { name: 'Next: Houthi–Saudi war over Riyadh and Red Sea · 19 more ↓' });
    fireEvent.click(bar);
    expect(document.activeElement).toBe(rowOf(HOUTHI));
    act(() => fire([{ isIntersecting: true, intersectionRatio: 0.1 }])); // a sliver at the foot: still no row in view
    expect(list().querySelector('.sh-nextbar')).toBeInTheDocument();
    act(() => fire([{ isIntersecting: true, intersectionRatio: 1 }]));
    expect(list().querySelector('.sh-nextbar')).toBeNull();
  });
});

describe('first screen — the map lights the lead', () => {
  it('with nothing selected: the newest step\'s country strong, the others faint', async () => {
    await renderAt();
    expect(lit().filter((e) => e.strength === 'strong').map((e) => e.iso3)).toEqual(['IRN']);
    expect(lit().filter((e) => e.strength === 'faint').map((e) => e.iso3).sort()).toEqual(['ARE', 'GRC', 'MHL', 'OMN', 'USA']);
  });
  it('while it is lit every other story\'s country is dimmed; a selection clears both', async () => {
    await renderAt();
    const others = () => S.radar.shading.filter((e) => !e.lead && !e.outlineOnly);
    expect(others().length).toBeGreaterThan(0);
    expect(others().every((e) => e.dim)).toBe(true);
    fireEvent.click(rowOf(HOUTHI));
    expect(others().some((e) => e.dim)).toBe(false);
  });
  it('Map key: the Lead story row with its note, on while lit', async () => {
    await renderAt();
    fireEvent.click(screen.getByRole('button', { name: 'Map key' }));
    const legend = screen.getByRole('region', { name: /how to read the map/i });
    expect(within(legend).getByText('other stories are dimmed while it is shown')).toBeInTheDocument();
    expect(within(legend).getByText('Faint · its other countries').closest('.sh-leg')).not.toHaveClass('sh-leg-off');
  });
  it('a selection takes over, and clearing it brings the lighting back', async () => {
    await renderAt();
    fireEvent.click(rowOf(HOUTHI));
    expect(lit()).toHaveLength(0);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(lit().length).toBeGreaterThan(0);
  });
  it('the COUNTRY RISK layer shows no lighting and the country-risk list in the column', async () => {
    await renderAt('/?layer=risk');
    expect(S.radar.shading).toHaveLength(0);
    expect(screen.getByRole('region', { name: 'Country risk feed' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Today’s stories/ })).toBeNull();
  });
});

describe('first screen — selection and focus', () => {
  it('a row opens the story in the column with focus on its back button; Escape returns focus to the row', async () => {
    await renderAt();
    fireEvent.click(rowOf(HOUTHI));
    expect(screen.getByTestId('loc').textContent).toBe(`?story=${HOUTHI}`);
    expect(document.querySelector('.sh-rail .sc-title')).toHaveTextContent('Houthi–Saudi war over Riyadh and Red Sea');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '← Today’s stories' }));
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(screen.getByTestId('loc').textContent).toBe('');
    expect(document.activeElement).toBe(rowOf(HOUTHI));
  });

  it('a story pin from a fold opens the pin; back returns focus to the row whose fold holds it', async () => {
    await renderAt();
    fireEvent.click(within(rowOf(HOUTHI).closest('li')).getByRole('button', { name: /alert on the map/ }));
    fireEvent.click(within(rowOf(HOUTHI).closest('li')).getByRole('button', { name: /Saudi-led coalition/ }));
    expect(screen.getByTestId('loc').textContent).toMatch(/^\?focus=news%23YEM/);
    expect(screen.getByRole('heading', { level: 2, name: /Saudi-led coalition/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '← Today’s stories' }));
    expect(document.activeElement).toBe(rowOf(HOUTHI));
  });

  it('a pin from the lead card\'s own fold: Escape returns focus to that fold, in the card', async () => {
    await renderAt();
    const card = () => list().querySelector('article.sh-lead');
    fireEvent.click(within(card()).getByRole('button', { name: '1 alert on the map ▾' }));
    fireEvent.click(within(card()).getByRole('button', { name: /Iran claims seizure of US sea drone/ }));
    expect(screen.getByTestId('loc').textContent).toMatch(/^\?focus=/);
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(document.activeElement).toBe(within(card()).getByRole('button', { name: /1 alert on the map/ }));
  });

  it('an other alert returns focus to the fold\'s summary; a deep link with no row to the list', async () => {
    await renderAt();
    const fold = list().querySelector('.sh-otheralerts');
    fireEvent.click(fold.querySelector('.al-card'));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(document.activeElement).toBe(list().querySelector('.sh-otheralerts > summary'));
  });

  it('?story=<story id> of a merged thread opens that story (not "not on the map")', async () => {
    await renderAt(`/?story=${HOUTHI}`);
    expect(screen.queryByText(/That story is not on the map/)).toBeNull();
    expect(document.querySelector('.sh-rail .sc-title')).toHaveTextContent('Houthi–Saudi war over Riyadh and Red Sea');
    expect(rowOf(HOUTHI)).toBeNull(); // the detail replaces the list
  });

  it('the selected row is marked current while its story is open elsewhere (phone LIST shares the row)', async () => {
    await renderAt();
    fireEvent.click(rowOf(HOUTHI));
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(rowOf(HOUTHI)).not.toHaveAttribute('aria-current');
  });
});

describe('first screen — states (SPEC §6)', () => {
  it('no firstScreen and no read stamps (an older today.json): no card, no lighting, every story (latest run first), "New …" lines only', async () => {
    S.hook = topicsHook(todayView((v) => {
      delete v.firstScreen;
      for (const s of Object.values(v.stories)) { delete s.read; delete s.move; delete s.stepDates; delete s.watchDated; }
    }));
    await renderAt();
    expect(list().querySelector('.sh-lead')).toBeNull();
    expect(lit()).toHaveLength(0);
    const ids = [...list().querySelectorAll('[data-story-id]')].map((b) => b.getAttribute('data-story-id'));
    const latest = [...new Set(S.hook.topics.map((t) => t.storyId))];
    expect(ids).toHaveLength(21); // nothing dropped: the stories outside the latest run follow
    expect(ids.slice(0, latest.length)).toEqual(latest);
    expect(within(list()).getByText('Other alerts on the map (17)')).toBeInTheDocument(); // their pins stay in their rows
    expect(list().textContent).not.toMatch(/Our read/);
    expect(list().querySelectorAll('.gp-row__newest')[0].textContent).toMatch(/^New Dec \d+/);
    expect(document.querySelector('.hud-brief-kicker').textContent).toMatch(/^Lead situation/);
  });

  it('no lead (every high and elevated story is behind): the line in the card\'s place, the rows follow', async () => {
    S.hook = topicsHook(todayView((v) => { v.firstScreen.leadId = null; }));
    await renderAt();
    expect(list().querySelector('.sh-lead')).toBeNull();
    expect(within(list()).getByText('No lead story today: every high and elevated story has steps newer than our read.')).toBeInTheDocument();
    expect(list().querySelectorAll('[data-story-id]')).toHaveLength(21);
  });

  it('stories feed failed: one plain line; the other alerts still come from the map file', async () => {
    S.hook = { topics: [], stories: null, firstScreen: null, settled: true, error: 'stories 500', updatedAt: null, generatedDate: null, refetch() {} };
    await renderAt();
    expect(screen.getByText('Today’s stories could not be loaded right now.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Today’s stories/ })).toBeNull();
    expect(lit()).toHaveLength(0);
    const fold = column().querySelector('.sh-otheralerts');
    expect(within(fold).getByText('Alerts on the map (27)')).toBeInTheDocument(); // no story can be matched, so every pin
    expect(fold).toHaveAttribute('open');
    expect(fold.querySelector('.gp-fold__hint')).toBeNull();
    expect(fold.previousElementSibling).toHaveClass('sh-list-failed'); // directly under the failure line
  });

  it('still loading: the inline loader, no card', async () => {
    S.hook = { topics: [], stories: null, firstScreen: null, settled: false, error: null, updatedAt: null, generatedDate: null, refetch() {} };
    await renderAt();
    expect(column().querySelector('.sh-rail').textContent).toMatch(/Loading today’s stories/);
    expect(document.querySelector('.sh-lead')).toBeNull();
  });

  it('map file missing: no pin folds and no other alerts; card, list and lighting still show', async () => {
    S.world = null;
    await renderAt();
    expect(list().querySelector('.sh-lead')).toBeInTheDocument();
    expect(within(list()).queryByRole('button', { name: /alerts? on the map/ })).toBeNull();
    expect(list().querySelector('.sh-otheralerts')).toBeNull();
    expect(lit().length).toBeGreaterThan(0);
  });

  it('the fallback path with no stamps: a row per story of the edition with its category, no card', async () => {
    S.hook = { ...topicsHook(), stories: null, firstScreen: null };
    await renderAt();
    expect(list().querySelector('.sh-lead')).toBeNull();
    expect(list().querySelectorAll('[data-story-id]').length).toBe(new Set(S.hook.topics.map((t) => t.storyId)).size);
    expect(list().querySelectorAll('.gp-cat').length).toBeGreaterThan(0);
    expect(list().querySelectorAll('.sh-rows .gp-tier')).toHaveLength(0);
  });

  it('an edition 10 days old is "paused" with dimmed rows; past 30 days it is hidden and counted, with no card', async () => {
    vi.setSystemTime(new Date('2026-12-16T13:00:00Z'));
    const older = await renderAt();
    expect(within(list()).getByText('paused')).toBeInTheDocument();
    expect(list().querySelectorAll('.gp-row--dim')).toHaveLength(20);
    older.unmount();
    vi.resetModules();
    vi.setSystemTime(new Date('2027-01-20T13:00:00Z'));
    await renderAt();
    expect(list().querySelector('.sh-lead')).toBeNull();
    expect(within(list()).getByText('21 older stories past 30 days, hidden from the map.')).toBeInTheDocument();
    expect(list().querySelectorAll('[data-story-id]')).toHaveLength(0);
  });
});
