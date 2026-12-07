// preloadReload: a vite:preloadError reloads the page once; a repeat inside the guard window, or storage that
// throws, never reloads and never crashes.
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { installPreloadReload } from '../preloadReload.js';

const reload = vi.fn();
const fire = () => {
  const event = new Event('vite:preloadError', { cancelable: true });
  event.payload = new Error('Failed to fetch dynamically imported module');
  window.dispatchEvent(event);
  return event;
};
const realLocation = window.location;

beforeAll(() => installPreloadReload()); // once per file: listeners on window would stack

beforeEach(() => {
  reload.mockClear();
  Object.defineProperty(window, 'location', { value: { ...realLocation, href: 'https://x.test/', reload }, configurable: true });
  window.sessionStorage.clear();
  delete window.CLIENT_ERRORS_ENDPOINT;
});
afterEach(() => {
  Object.defineProperty(window, 'location', { value: realLocation, configurable: true });
  vi.restoreAllMocks();
});

describe('preloadReload', () => {
  it('the event leads to exactly one reload', () => {
    const event = fire();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('a second event inside the guard window does not reload and is left to normal handling', () => {
    fire();
    const second = fire();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(second.defaultPrevented).toBe(false);
  });

  it('an old time stamp (outside the window) allows one more reload', () => {
    window.sessionStorage.setItem('gp:preloadReloadAt', String(Date.now() - 10 * 60 * 1000));
    fire();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('storage that throws does not reload and does not crash', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    expect(() => fire()).not.toThrow();
    expect(reload).not.toHaveBeenCalled();
  });
});
