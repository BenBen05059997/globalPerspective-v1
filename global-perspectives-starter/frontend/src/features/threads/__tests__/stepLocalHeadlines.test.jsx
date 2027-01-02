import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

const M = vi.hoisted(() => ({
  fetchRecordView: vi.fn(),
  reportFetchError: vi.fn(),
}));
vi.mock('@/shared/api/recordViews.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, fetchRecordView: M.fetchRecordView };
});
vi.mock('@/shared/api/errorSink.js', () => ({ reportFetchError: M.reportFetchError }));
vi.mock('@/shared/hooks/useStoryLinkLine', () => ({ useStoryLinkLine: () => null }));

import StoryLife from '@/features/threads/components/StoryLife.jsx';
import { clearLocalStepCache, localStepViewPath } from '@/features/threads/hooks/useStepLocalHeadlines.js';
import { viewEntriesToThread } from '@/features/threads/lib/viewEntries.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturesDir = path.resolve(here, '../../../../fixtures/record-views');
const loadFixture = (rel) => JSON.parse(fs.readFileSync(path.join(fixturesDir, rel), 'utf8'));

const houthiStory = loadFixture('stories/thread-houthi-attacks-on-saudi-arabia-ed2d26.json');
const houthiLocal = loadFixture('local/thread-houthi-attacks-on-saudi-arabia-ed2d26/2a0dcdafa3238aba27c2b32f31d7bd0ef3ff00f0.json');
const ukraineStory = loadFixture('stories/thread-ukraine-launches-biggest-drone-83434b.json');
const ukraineStrikesLocal = loadFixture('local/thread-ukraine-launches-biggest-drone-83434b/7a2ed878ece77c3e223f809a4fa4aa0f03e37d0b.json');
const ukraineTalksLocal = loadFixture('local/thread-ukraine-launches-biggest-drone-83434b/bea4061283ba70c1ffaf4b6f4498e2efaedbc94f.json');
const uaeStory = loadFixture('stories/thread-uae-orders-trial-of-flydubai-c-92c70f.json');
const uaeLocal = loadFixture('local/thread-uae-orders-trial-of-flydubai-c-92c70f/0812dbc047ceaafda939eb5edd3fe1995153a856.json');
const keringStory = loadFixture('stories/thread-gucci-parent-kering-shares-sli-da7dc4.json');
const keringLocal = loadFixture('local/thread-gucci-parent-kering-shares-sli-da7dc4/fc6317238680c77b925dabe8c2c4af78488ba862.json');

function threadFromStoryView(view) {
  const entries = [...viewEntriesToThread(view)].reverse();
  const regions = [...new Set(entries.flatMap((e) => e.regions || []))];
  return { threadId: view.threadId, entries, regions };
}

function mountStory(view, { isPhone = false, threadId = view.threadId, stampOver = {} } = {}) {
  const thread = threadFromStoryView(view);
  const stamp = {
    id: view.threadId,
    born: view.born,
    stepCount: view.stepCount,
    stepDays: view.stepDays,
    outletCount: view.sourceIds.length,
    firstStep: view.firstStep,
    newestStep: view.newestStep,
    ...stampOver,
  };
  return render(
    <MemoryRouter>
      <StoryLife
        thread={thread}
        stamp={stamp}
        analysis={null}
        displayTitle={view.title}
        name={view.name}
        category={view.category}
        isPhone={isPhone}
        threadId={threadId}
      />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  clearLocalStepCache();
  M.fetchRecordView.mockReset();
  M.reportFetchError.mockReset();
  M.fetchRecordView.mockResolvedValue(null);
});

describe('Step local headlines (all design states)', () => {
  it.each(['storyId', 'eventId'])('rejects a response for another %s before display or caching', async (field) => {
    M.fetchRecordView.mockResolvedValueOnce({
      ...houthiLocal,
      story: { ...houthiLocal.story, [field]: 'other-id' },
    });
    const { unmount } = mountStory(houthiStory);
    expect(await screen.findByText('Local reports are temporarily unavailable.')).toBeInTheDocument();
    expect(M.reportFetchError).toHaveBeenCalledWith('local-step-view', expect.any(Error));
    expect(screen.queryByRole('button', { name: /Compare headlines/ })).toBeNull();
    unmount();

    M.fetchRecordView.mockResolvedValueOnce(houthiLocal);
    mountStory(houthiStory);
    expect(await screen.findByRole('button', { name: /Compare headlines/ })).toBeInTheDocument();
    expect(M.fetchRecordView).toHaveBeenCalledTimes(2);
  });

  it('keeps every earlier check reachable and historical outlets out of the current count', async () => {
    const first = houthiLocal.earlierReads[0];
    const second = {
      runAt: '2026-12-29T22:30:00Z',
      outlets: [houthiLocal.outlets[0].outlet],
      internationalSources: [{ outlet: 'Example', title: 'Second snapshot', url: 'https://example.org/report' }],
    };
    M.fetchRecordView.mockResolvedValue({
      ...houthiLocal,
      earlierReads: [first, second],
      items: houthiLocal.items.map((row) => row.item.outlet === second.outlets[0]
        ? { ...row, readAt: second.runAt } : row),
      outlets: houthiLocal.outlets.map((o) => o.outlet === second.outlets[0] ? { ...o, readAt: second.runAt } : o),
    });
    mountStory(houthiStory);
    fireEvent.click(await screen.findByRole('button', { name: /Compare headlines/ }));
    expect(screen.getByText('7 outlets read in 2 countries')).toBeInTheDocument();
    expect(screen.getByText(/Matched 29 Dec, 22:30 UTC/)).toBeInTheDocument();
    expect(screen.getAllByText(/Earlier check ·/)).toHaveLength(2);
    fireEvent.click(screen.getByText('Earlier check · 29 Dec, 22:30 UTC'));
    expect(screen.getByRole('link', { name: 'Second snapshot' })).toHaveAttribute('href', 'https://example.org/report');
  });

  it('reports a failed latest read even when an earlier headline is still available', async () => {
    M.fetchRecordView.mockResolvedValue({
      ...uaeLocal,
      outlets: uaeLocal.outlets.map((o) => o.outlet === uaeLocal.items[0].item.outlet
        ? { ...o, state: 'could not be read', reason: 'timeout' } : o),
    });
    mountStory(uaeStory);
    fireEvent.click(await screen.findByRole('button', { name: /Compare headlines · 2 from 2 outlets/ }));
    expect(screen.getByText(/could not be read: timeout · earlier headline retained/)).toBeInTheDocument();
    expect(screen.getByText(/5 outlets read/)).toBeInTheDocument();
  });

  it('puts labeled English above linked original text, drops unsafe URLs and retains untranslated headlines', async () => {
    const [first, second] = uaeLocal.items;
    const invalid = { ...first, item: { ...first.item, itemId: 'duplicate', headline: 'Bad link', link: 'javascript:void(0)' } };
    M.fetchRecordView.mockResolvedValue({
      ...uaeLocal, items: [first, { ...second, translation: null }, invalid],
      internationalSources: [{ outlet: 'Example', title: 'No safe link', url: 'javascript:void(0)' }],
    });
    mountStory(uaeStory, { isPhone: true });
    fireEvent.click(await screen.findByRole('button', { name: /Compare headlines · 2 from 2 outlets/ }));
    const original = screen.getByRole('link', { name: first.item.headline });
    expect(original).toHaveAttribute('href', first.item.link);
    expect(original).toHaveAttribute('dir', 'rtl');
    expect(original.previousElementSibling).toHaveAttribute('lang', 'en');
    expect(original.previousElementSibling).toHaveTextContent('AI translation ' + first.translation);
    expect(screen.getByRole('link', { name: second.item.headline })).toHaveAttribute('href', second.item.link);
    expect(screen.getAllByText('AI translation')).toHaveLength(1);
    expect(screen.getByText('No safe link (no link)')).toBeInTheDocument();
    expect(screen.queryByText('Bad link')).toBeNull();
  });

  it('desktop comparison keeps source order and attribution, supports Escape and nested disclosures', async () => {
    M.fetchRecordView.mockResolvedValue(houthiLocal);
    mountStory(houthiStory);

    const origBtn = screen.getByRole('button', { name: /^View 3 reports for/ });
    const localBtn = await screen.findByRole('button', { name: /Compare headlines · 7 from 4 outlets/ });
    fireEvent.click(origBtn);
    expect(origBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(origBtn, { key: 'Escape' });
    expect(origBtn).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(origBtn);
    fireEvent.click(localBtn);
    expect(localBtn).toHaveAttribute('aria-expanded', 'true');
    localBtn.focus();
    fireEvent.keyDown(localBtn, { key: 'Escape' });
    expect(localBtn).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(localBtn);

    fireEvent.click(localBtn);
    expect(screen.getByRole('heading', { name: /International press/ })).toBeInTheDocument();
    expect(screen.getByText(/Middle East Eye · 29 Dec, 20:13 UTC/)).toBeInTheDocument();
    expect(screen.getByText('8 outlets read in 2 countries')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Local press/ })).toBeInTheDocument();

    const press = document.querySelector('.sl-local-press');
    expect(within(press).getByRole('heading', { level: 3, name: 'Yemen' })).toBeInTheDocument();
    expect(within(press).getByRole('heading', { level: 3, name: 'Saudi Arabia' })).toBeInTheDocument();
    expect(within(press).getByText('Kind not on our list')).toBeInTheDocument();
    expect(within(press).getByText('State outlet')).toBeInTheDocument();

    const asharq = within(press).getByText('الشرق الأوسط');
    expect(asharq).toHaveAttribute('lang', 'ar');
    expect(asharq).toHaveAttribute('dir', 'rtl');

    const moreBtn = screen.getByText('3 more from Yemeni Press');
    expect(moreBtn.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(moreBtn);
    const ypGroup = within(press).getByText('Yemeni Press').closest('.sl-local-outlet-group');
    const ypTimes = [...ypGroup.querySelectorAll('.sl-local-meta')]
      .map((el) => el.textContent)
      .filter((t) => t.includes('feed time'));
    expect(ypTimes.map((t) => t.split(' · ')[0])).toEqual([
      '29 Dec, 16:53 UTC',
      '29 Dec, 07:35 UTC',
      '29 Dec, 07:09 UTC',
      '29 Dec, 06:07 UTC',
    ]);

    expect(screen.getAllByText('AI translation').length).toBeGreaterThan(0);

    const firstReadBtn = screen.getByText('Earlier check · 29 Dec, 17:19 UTC');
    fireEvent.click(firstReadBtn);
    expect(screen.getByText(/no longer in this step’s list/)).toBeInTheDocument();

    const details = screen.getByText('Coverage details').closest('details');
    expect(details).not.toHaveAttribute('open');
    expect(details.textContent).toContain('Yemeni Press · matching headlines');
    expect(details.textContent).toContain('Saba News AdenState outlet · matching headline · list starts 29 Dec, 14:30 UTC, after the step');
    expect(details.textContent).toContain('Okaz · matching headline · list starts 29 Dec, 19:30 UTC, after the step');

    expect(screen.getByText(/provisional death tolls/)).toBeVisible();

    const card = document.querySelector('.sl-step-card--local');
    fireEvent.keyDown(card, { key: 'Escape' });
    expect(localBtn).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(localBtn);
  });

  it('desktop discloses changed reports and preserves earlier saved sources', async () => {
    const driftedHouthi = {
      ...houthiStory,
      entries: [{
        ...houthiStory.entries[0],
        sources: [{
          sourceId: 's-live',
          outlet: 'Reuters',
          url: 'https://www.reuters.com/world/middle-east/mocha-live-update',
          title: 'Live Mocha report',
          outletCountry: null,
          outletType: null,
          publishedAt: '2026-12-30T03:00:00.000Z',
        }],
      }],
    };
    M.fetchRecordView.mockResolvedValue(houthiLocal);
    mountStory(driftedHouthi);

    const localBtn = await screen.findByRole('button', { name: /Compare headlines · 7 from 4 outlets/ });
    fireEvent.click(localBtn);

    const drift = document.querySelector('.sl-local-drift');
    expect(drift.textContent).toContain('Saved international reports · 30 Dec, 01:09 UTC');
    const earlier = screen.getByText('Earlier check · 29 Dec, 17:19 UTC').closest('details');
    expect(earlier.textContent).toContain('Yemeni Press');
    expect(earlier.querySelectorAll('a')).toHaveLength(2);
    expect(document.querySelector('.sl-local-intl').textContent).toContain('no longer in this step’s list');
  });

  it('phone stacked layout: one international lead before local headlines with the other saved reports and coverage accessible', async () => {
    const driftedHouthi = {
      ...houthiStory,
      entries: [{
        ...houthiStory.entries[0],
        sources: [{
          sourceId: 's-live',
          outlet: 'Reuters',
          url: 'https://www.reuters.com/world/middle-east/mocha-live-update',
          title: 'Live Mocha report',
          outletCountry: null,
          outletType: null,
          publishedAt: '2026-12-30T03:00:00.000Z',
        }],
      }],
    };
    M.fetchRecordView.mockResolvedValue(houthiLocal);
    mountStory(driftedHouthi, { isPhone: true });

    const localBtn = await screen.findByRole('button', { name: /Compare headlines · 7 from 4 outlets/ });
    fireEvent.click(localBtn);

    const grid = document.querySelector('.sl-local-grid--phone');
    expect(grid.firstElementChild).toHaveClass('sl-local-intl');
    expect(grid.lastElementChild).toHaveClass('sl-local-press');
    expect(screen.getByText('Step changed')).toBeInTheDocument();
    const more = screen.getByText('2 more international reports');
    expect(more.closest('details')).not.toHaveAttribute('open');
    expect(grid.querySelector('.sl-local-intl > .sl-local-row > a')).toHaveAttribute('href', houthiLocal.internationalSources[0].url);
    fireEvent.click(more);
    expect(more.closest('details')).toHaveAttribute('open');
    expect(screen.getByText('Death toll from Saudi strike on Yemen\'s Red Sea port city rises to 37, says health ministry')).toBeInTheDocument();

    expect(document.querySelector('.sl-local-ledger-grid--phone')).not.toBeNull();
  });

  it('Houthi step with current sources empty: phone and desktop both label Current reports unavailable and keep all 3 saved report URLs reachable without falsely claiming a live change', async () => {
    const emptySourcesHouthi = {
      ...houthiStory,
      entries: [{ ...houthiStory.entries[0], sources: [] }],
    };
    const expectedUrls = houthiLocal.internationalSources.map((s) => s.url);
    expect(expectedUrls).toHaveLength(3);

    M.fetchRecordView.mockResolvedValue(houthiLocal);
    const { unmount: unmountPhone } = mountStory(emptySourcesHouthi, { isPhone: true });

    fireEvent.click(await screen.findByRole('button', { name: /Compare headlines · 7 from 4 outlets/ }));
    const phoneDrift = document.querySelector('.sl-local-drift');
    expect(phoneDrift.textContent).toContain('Current reports unavailable');
    expect(phoneDrift.textContent).not.toContain('Step changed');
    const savedList = document.querySelector('.sl-local-intl');
    fireEvent.click(within(savedList).getByText('2 more international reports'));
    const phoneHrefs = [...savedList.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(phoneHrefs).toEqual(expectedUrls);
    expect(savedList.textContent).not.toContain('no longer in this step’s list');
    unmountPhone();

    clearLocalStepCache();
    M.fetchRecordView.mockResolvedValue(houthiLocal);
    const { unmount: unmountDesktop } = mountStory(emptySourcesHouthi, { isPhone: false });

    fireEvent.click(await screen.findByRole('button', { name: /Compare headlines · 7 from 4 outlets/ }));
    const desktopDrift = document.querySelector('.sl-local-drift');
    expect(desktopDrift.textContent).toContain('Current reports unavailable');
    expect(desktopDrift.textContent).not.toContain('Step changed');
    const desktopIntl = document.querySelector('.sl-local-intl');
    const desktopHrefs = [...desktopIntl.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(desktopHrefs).toEqual(expectedUrls);
    expect(desktopIntl.textContent).not.toContain('no longer in this step’s list');
    unmountDesktop();

    clearLocalStepCache();
    const emptySourcesKering = {
      ...keringStory,
      entries: [{ ...keringStory.entries[0], sources: [] }],
    };
    M.fetchRecordView.mockResolvedValue(keringLocal);
    mountStory(emptySourcesKering, { isPhone: true });
    expect(await screen.findByText(/No local report linked to this update/)).toBeInTheDocument();
    const noMatchDrift = document.querySelector('.sl-local-drift');
    expect(noMatchDrift.textContent).toContain('Current reports unavailable');
    expect(noMatchDrift.textContent).not.toContain('Step changed');
    fireEvent.click(within(noMatchDrift).getByText('6 saved reports'));
    expect([...noMatchDrift.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(keringLocal.internationalSources.map((s) => s.url.replaceAll('&amp;', '&')));
  });

  it('Russia and Ukraine: switches across 3 real steps (not-run 404, event+reaction, wrong pass excluded), and non-Latin outlets carry lang', async () => {
    M.fetchRecordView.mockImplementation((rel) => {
      if (rel === localStepViewPath(ukraineStory.threadId, 'bea4061283ba70c1ffaf4b6f4498e2efaedbc94f')) {
        return Promise.resolve(ukraineTalksLocal);
      }
      if (rel === localStepViewPath(ukraineStory.threadId, '7a2ed878ece77c3e223f809a4fa4aa0f03e37d0b')) {
        return Promise.resolve(ukraineStrikesLocal);
      }
      return Promise.resolve(null);
    });

    mountStory(ukraineStory);

    const talksBtn = await screen.findByRole('button', { name: /Compare headlines · 7 from 4 outlets/ });
    fireEvent.click(talksBtn);
    expect(screen.getByText('Local feed times · 30 Dec 2026, 13:54–15:33 UTC')).toBeVisible();
    expect(screen.getByText(/Путин и Трамп договорились/)).toBeInTheDocument();
    expect(screen.getByText(/January as a possible date/)).toBeVisible();
    expect(screen.getByText(/that Putin would like to end the war/)).toBeInTheDocument();
    expect(screen.queryByText(/Галузин/)).toBeNull();
    const kommersant = within(document.querySelector('.sl-local-press')).getByText('Коммерсантъ');
    expect(kommersant).toHaveAttribute('lang', 'ru');

    fireEvent.click(screen.getByRole('button', { name: /^(?!View).*Russia and Ukraine Exchange Deadly Strikes/ }));
    const strikesBtn = await screen.findByRole('button', { name: /Compare headlines · 15 from 4 outlets/ });
    fireEvent.click(strikesBtn);
    expect(screen.getByText('Local feed times including follow-ups · 30 Dec 2026, 02:31–15:40 UTC')).toBeVisible();
    expect(screen.getByText(/На Київщині внаслідок російського удару/).closest("a")).toHaveAttribute("href", "https://lb.ua/society/2026/12/30/791942_kiyivschini_vnaslidok_rosiyskogo.html");
    const bbc = screen.getByText(ukraineStrikesLocal.internationalSources[0].title);
    expect(new URL(bbc.href).searchParams.get('at_campaign')).toBe('rss');
    const reactions = screen.getByText('Reactions and follow-ups');
    expect(reactions.closest('details')).not.toHaveAttribute('open');
    fireEvent.click(reactions);
    const ukHeadline = screen.getByText(/Зеленський обговорив із Макроном/);
    expect(ukHeadline).toHaveAttribute('lang', 'uk');
    expect(ukHeadline).not.toHaveAttribute('dir');

    fireEvent.click(screen.getByRole('button', { name: /^(?!View).*Zelensky Says Ukraine Struck Russia/ }));
    await waitFor(() => {
      expect(screen.getByText('No local check on file for this update.')).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /Compare headlines/ })).toBeNull();
  });

  it('UAE flydubai: excludes 2 wrong passes, preserves sitemap/feed labels, keeps barred and filtered-out distinct, counts only read countries', async () => {
    M.fetchRecordView.mockResolvedValue(uaeLocal);
    mountStory(uaeStory);

    const localBtn = await screen.findByRole('button', { name: /Compare headlines · 2 from 2 outlets/ });
    fireEvent.click(localBtn);

    expect(screen.getByText(/النائب العام يحيل المتهم/)).toBeInTheDocument();
    expect(screen.getByText(/إحالة المتهم في اختطاف طائرة/)).toBeInTheDocument();
    expect(screen.queryByText(/علي بوجسيم/)).toBeNull();
    expect(screen.queryByText('آخر ديسمبر')).toBeNull();
    expect(screen.queryByText(/Local feed times/)).toBeNull();
    expect(screen.getByText(/30 Dec, 09:17 UTC · sitemap time, may be an update/)).toBeInTheDocument();
    expect(screen.getByText(/30 Dec, 09:01 UTC · feed time/)).toBeInTheDocument();

    const skyOutlet = within(document.querySelector('.sl-local-press')).getByText('سكاي نيوز عربية');
    expect(skyOutlet).toHaveAttribute('lang', 'ar');
    expect(skyOutlet).toHaveAttribute('dir', 'rtl');

    const details = screen.getByText('Coverage details').closest('details');
    const walla = within(details).getByText('וואלה');
    expect(walla).toHaveAttribute('lang', 'he');
    expect(walla).toHaveAttribute('dir', 'rtl');
    expect(details.textContent).toContain('nothing left to match: all 9 items collected were filtered out before the match');
    expect(details.textContent).toContain('not read: its terms bar automated reading');
  });

  it('Kering no-match state + step changed in no-match state + all-unread count safeguard', async () => {
    const driftedKering = {
      ...keringStory,
      entries: [{
        ...keringStory.entries[0],
        sources: [{
          sourceId: 's-new',
          outlet: 'Reuters',
          url: 'https://www.reuters.com/business/kering-changed',
          title: 'Kering changed report',
          outletCountry: null,
          outletType: null,
          publishedAt: '2026-12-30T21:00:00.000Z',
        }],
      }],
    };
    M.fetchRecordView.mockResolvedValue(keringLocal);
    const { unmount } = mountStory(driftedKering);

    expect(await screen.findByText('No local report linked to this update · 31 Dec, 01:10 UTC')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Compare headlines/ })).toBeNull();
    expect(screen.getByText('Step changed')).toBeInTheDocument();
    fireEvent.click(screen.getByText('6 saved reports'));
    expect(screen.getByText(/Gucci battles PR disaster/)).toBeInTheDocument();

    unmount();
    clearLocalStepCache();
    const allBarred = {
      ...keringLocal,
      outlets: [
        { country: 'FRA', outlet: 'Barred A', kind: 'private', language: 'fr', state: 'barred', reason: null, oldestItemTime: null, counts: { collected: null, clean: null } },
        { country: 'ITA', outlet: 'Unread B', kind: 'private', language: 'it', state: 'could not be read', reason: null, oldestItemTime: null, counts: { collected: 0, clean: null } },
      ],
    };
    M.fetchRecordView.mockResolvedValue(allBarred);
    mountStory(keringStory);
    expect(await screen.findByText('No local outlets could be read · 31 Dec, 01:10 UTC')).toBeInTheDocument();
    expect(screen.getByText('Coverage details').closest('details').textContent).toContain('Unread B · could not be read');
    expect(screen.getByText('Coverage details').closest('details').textContent).not.toContain('could not be read:');
  });

  it('loading state, 404 (not cached), error-sink reporting (no "not run" line), and canonical/merged story id lookup', async () => {
    let resolvePending;
    M.fetchRecordView.mockImplementationOnce(() => new Promise((r) => { resolvePending = r; }));
    const { unmount: unmountLoad } = mountStory(keringStory);
    expect(screen.queryByText(/No local check on file/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Compare headlines/ })).toBeNull();
    resolvePending(null);
    expect(await screen.findByText('No local check on file for this update.')).toBeInTheDocument();
    unmountLoad();

    M.fetchRecordView.mockResolvedValueOnce(keringLocal);
    const { unmount: unmountSecond } = mountStory(keringStory);
    expect(await screen.findByText(/No local report linked to this update/)).toBeInTheDocument();
    unmountSecond();

    clearLocalStepCache();
    const err = new Error('503 service unavailable');
    M.fetchRecordView.mockRejectedValueOnce(err);
    const { unmount: unmountErr } = mountStory(keringStory);
    await waitFor(() => {
      expect(M.reportFetchError).toHaveBeenCalledWith('local-step-view', err);
    });
    expect(screen.queryByText(/No local check on file/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Compare headlines/ })).toBeNull();
    unmountErr();

    clearLocalStepCache();
    M.fetchRecordView.mockResolvedValue(null);
    const mergedStory = {
      ...keringStory,
      entries: [{
        ...keringStory.entries[0],
        fromThreadId: 'thread-original-source',
      }],
    };
    mountStory(mergedStory, { threadId: 'thread-alias-url', stampOver: { id: 'thread-canonical-id' } });
    await waitFor(() => {
      expect(M.fetchRecordView).toHaveBeenCalledWith(
        'local/thread-original-source/fc6317238680c77b925dabe8c2c4af78488ba862.json',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it('reaction-only file, cross-year time, undated item, grouped no-times "cannot tell" line, whitespace note omitted, and real note rendered', async () => {
    const reactionOnly = {
      schemaVersion: 1,
      runAt: '2026-12-30T01:09:00Z',
      story: {
        storyId: 'thread-edge',
        eventId: 'abcdef1234567890abcdef1234567890abcdef12',
        title: 'Mongolia enthronement',
        countries: ['MNG', 'CHN'],
        time: '2026-12-29T08:00:00Z',
      },
      internationalSources: [
        { outlet: 'BBC', title: 'Mongolia enthrones top Buddhist leader', url: 'https://bbc.example/mng', publishedAt: '2025-12-29T08:00:00Z' },
      ],
      outlets: [
        { country: 'MNG', outlet: 'GoGo.mn', kind: null, language: 'mn', state: 'matched', reason: null, oldestItemTime: null, counts: { collected: 20, clean: 20 } },
        { country: 'CHN', outlet: 'Xinhuanet', kind: 'state', language: 'zh', state: 'nothing found', reason: null, oldestItemTime: null, counts: { collected: 50, clean: 50 } },
        { country: 'CHN', outlet: 'China Daily', kind: 'state', language: 'en', state: 'nothing found', reason: null, oldestItemTime: null, counts: { collected: 30, clean: 30 } },
        { country: 'CHN', outlet: 'Caixin', kind: 'private', language: 'zh', state: 'nothing found', reason: null, oldestItemTime: null, counts: { collected: 20, clean: 20 } },
        { country: 'CHN', outlet: 'People’s Daily', kind: 'party', language: 'zh', state: 'nothing found', reason: null, oldestItemTime: null, counts: { collected: 40, clean: 40 } },
      ],
      items: [
        {
          item: {
            itemId: 'i1',
            country: 'MNG',
            outlet: 'GoGo.mn',
            kind: null,
            language: 'mn',
            headline: 'Богд гэгээнээ ширээнд нь залж',
            link: 'https://gogo.mn/r/kqqv5m',
            time: null,
            timeSource: 'first-seen',
            undated: true,
          },
          check: 'related_reaction',
          translation: 'The Bogd Gegeen is seated on his throne',
        },
        {
          item: {
            itemId: 'i2',
            country: 'MNG',
            outlet: 'GoGo.mn',
            kind: null,
            language: 'mn',
            headline: 'Cross-year archive reaction',
            link: 'https://gogo.mn/r/crossyear',
            time: '2025-12-28T10:15:00Z',
            timeSource: 'page',
            undated: false,
          },
          check: 'related_reaction',
          translation: 'Cross-year translated reaction',
        },
      ],
      note: '   \n\t  ',
    };

    const edgeStory = {
      ...keringStory,
      threadId: 'thread-edge',
      title: 'Mongolia enthronement',
      entries: [{
        ...keringStory.entries[0],
        eventId: 'abcdef1234567890abcdef1234567890abcdef12',
        title: 'Mongolia enthronement',
        sources: [{ sourceId: 's1', outlet: 'BBC', url: 'https://bbc.example/mng', title: 'Mongolia enthrones top Buddhist leader', outletCountry: null, outletType: null, publishedAt: '2025-12-29T08:00:00Z' }],
      }],
    };

    M.fetchRecordView.mockResolvedValue(reactionOnly);
    const { unmount } = mountStory(edgeStory);

    const localBtn = await screen.findByRole('button', { name: /Compare headlines · 2 from 1 outlet/ });
    fireEvent.click(localBtn);

    const panel = document.querySelector('.sl-step-card--local');
    expect(within(panel).queryByText(/same event/i)).toBeNull();
    expect(within(panel).getByText('Reactions and follow-ups').closest('details')).toHaveAttribute('open');
    expect(within(panel).getByText('Time unknown')).toBeInTheDocument();
    expect(within(panel).getByText(/28 Dec 2025, 10:15 UTC · page time/)).toBeInTheDocument();
    expect(within(panel).getByText(/29 Dec 2025, 08:00 UTC/)).toBeInTheDocument();
    expect(within(panel).queryByText(/AI comparison of reports/)).toBeNull();

    const details = within(panel).getByText('Coverage details').closest('details');
    expect(details.textContent).toContain('these four lists carry no times, so we cannot tell whether they reach back to the step');
    unmount();

    clearLocalStepCache();
    M.fetchRecordView.mockResolvedValue({ ...reactionOnly, note: 'GoGo.mn highlights the ceremony.' });
    mountStory(edgeStory);
    fireEvent.click(await screen.findByRole('button', { name: /Compare headlines · 2 from 1 outlet/ }));
    expect(screen.getByText('AI comparison of reports')).toBeInTheDocument();
    expect(screen.getByText('GoGo.mn highlights the ceremony.')).toBeInTheDocument();
  });
});
