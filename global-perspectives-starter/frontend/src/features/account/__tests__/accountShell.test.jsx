import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '@/shared/contexts/AuthContext';

let authUser = null;

vi.mock('firebase/app', () => ({
  initializeApp: vi.fn(() => ({})),
  getApps: vi.fn(() => []),
}));
vi.mock('firebase/auth', () => ({
  getAuth: vi.fn(() => ({})),
  onAuthStateChanged: vi.fn((auth, cb) => { cb(authUser); return vi.fn(); }),
  sendSignInLinkToEmail: vi.fn(),
  signInWithEmailLink: vi.fn(),
  isSignInWithEmailLink: vi.fn(() => false),
  signInWithPopup: vi.fn(),
  GoogleAuthProvider: vi.fn(),
  signOut: vi.fn(),
}));

const dailyBriefMock = vi.hoisted(() => vi.fn(() => Promise.resolve({ data: { generatedAt: new Date().toISOString() } })));
vi.mock('@/shared/api/restProxy', () => ({
  fetchSavedItems: vi.fn(() => Promise.resolve({ data: [] })),
  saveItem: vi.fn(),
  unsaveItem: vi.fn(() => Promise.resolve({})),
  fetchPrefs: vi.fn(() => Promise.resolve({ prefs: null })),
  savePrefs: vi.fn(() => Promise.resolve({})),
  followCountry: vi.fn(),
  unfollowCountry: vi.fn(),
  fetchMembership: vi.fn(() => Promise.resolve(null)),
  billingConfigured: () => false,
  fetchCountryHistory: vi.fn(() => Promise.resolve({ success: true, snapshots: [], driftNotes: [], driftNotesTotal: 0, driftNotesGated: false })),
  fetchDailyBrief: dailyBriefMock,
  fetchLatestDailyBrief: (...args) => dailyBriefMock(...args),
  fetchWeeklyBrief: vi.fn(() => Promise.resolve({ data: null })),
}));

import Account from '@/features/account/Account';

function renderAccount(path = '/account') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Account />
      </MemoryRouter>
    </AuthProvider>
  );
}

beforeEach(() => {
  authUser = { uid: 'u1', email: 'reader@example.com', isAnonymous: false, metadata: {} };
  try { localStorage.clear(); } catch { /* ignore */ }
  window.USER_PREFS_ENDPOINT = true;
});

describe('Account — signed out', () => {
  it('shows a calm console screen with no membership-only claims, and a sign-in button', async () => {
    authUser = null;
    renderAccount('/account');
    expect(await screen.findByText(/what an account gives you/i)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /account sections/i })).not.toBeInTheDocument();
    const signIn = screen.getByRole('link', { name: /sign in/i });
    expect(signIn).toHaveAttribute('href', '/signin');

    const body = document.body.textContent.toLowerCase();
    expect(body).not.toMatch(/member[- ]?only/);
    expect(body).not.toMatch(/Following countries, so/);
    expect(body).not.toMatch(/\$\d/);
  });
});

describe('Account — signed in shell', () => {
  it('renders four rail sections with the desk active by default (no ?tab=)', async () => {
    renderAccount('/account');
    const rail = await screen.findByRole('navigation', { name: /account sections/i });
    const buttons = within(rail).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Desk'),
        expect.stringContaining('Alerts & email'),
        expect.stringContaining('Plan'),
        expect.stringContaining('Profile & sign-in'),
      ])
    );
    expect(buttons).toHaveLength(4);
    const deskBtn = buttons.find((b) => b.textContent.startsWith('Desk'));
    expect(deskBtn).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: 'Your desk' })).toBeInTheDocument();
  });

  it.each([
    ['saved', 'Your desk'],
    ['notifications', 'What you will be told'],
    ['analysis', 'Your desk'],
    ['membership', 'Plan'],
    ['profile', 'Profile'],
    ['desk', 'Your desk'],
    ['alerts', 'What you will be told'],
    ['studio', 'Your desk'],
    ['plan', 'Plan'],
    ['bogus-value', 'Your desk'],
  ])('old/new ?tab=%s resolves to the right section (%s)', async (tabValue, expectedHeading) => {
    renderAccount(`/account?tab=${tabValue}`);
    expect(await screen.findByRole('heading', { name: expectedHeading })).toBeInTheDocument();
  });

  it('no ?tab= at all also resolves to desk', async () => {
    renderAccount('/account');
    expect(await screen.findByRole('heading', { name: 'Your desk' })).toBeInTheDocument();
  });

  it('the retired Studio key panel is gone: no rail entry, no key copy', async () => {
    renderAccount('/account?tab=studio');
    await screen.findByRole('heading', { name: 'Your desk' });
    const body = document.body.textContent.toLowerCase();
    expect(body).not.toMatch(/studio/);
    expect(body).not.toMatch(/api key/);
  });
});

describe('Account — Alerts & email real per-channel state (F1.4)', () => {
  it('shows breaking news and country change-alerts as paused/not sending, with disabled toggles', async () => {
    renderAccount('/account?tab=alerts');
    await screen.findByRole('heading', { name: 'What you will be told' });
    expect(await screen.findByText(/Breaking news alerts — paused, not sending/i)).toBeInTheDocument();
    expect(await screen.findByText(/Country change-alerts — paused, not sending/i)).toBeInTheDocument();
    const breakingSwitch = screen.getByRole('switch', { name: /Breaking news alerts/i });
    expect(breakingSwitch).toBeDisabled();
    expect(breakingSwitch).toHaveAttribute('aria-checked', 'false');
    const body = document.body.textContent;
    expect(body).not.toMatch(/Email delivery is live/i);
  });

  it('adds a "no edition since <date> while analysis is paused" note to the weekly brief when analysis is paused', async () => {
    const restProxy = await import('@/shared/api/restProxy');
    const oldGeneratedAt = new Date(Date.now() - 40 * 60 * 60 * 1000).toISOString();
    restProxy.fetchDailyBrief.mockResolvedValue({ data: { generatedAt: oldGeneratedAt } });
    restProxy.fetchWeeklyBrief.mockResolvedValue({ data: { weekOf: '2026-09-06' } });
    renderAccount('/account?tab=alerts');
    expect(await screen.findByText(/No edition since Sep 6 while analysis is paused/i)).toBeInTheDocument();
  });
});
