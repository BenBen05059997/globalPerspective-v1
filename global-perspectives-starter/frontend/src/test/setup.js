import '@testing-library/jest-dom';

window.SENSITIVE_PROXY_ENDPOINT = 'https://mock-api.test/proxy';
window.GOOGLE_MAPS_API_KEY = '';
window.FIREBASE_CONFIG = {
  apiKey: 'test-key',
  authDomain: 'test.firebaseapp.com',
  projectId: 'test-project',
  appId: 'test-app-id',
};

class MockIntersectionObserver {
  constructor() { this.observe = vi.fn(); this.unobserve = vi.fn(); this.disconnect = vi.fn(); }
}
globalThis.IntersectionObserver = MockIntersectionObserver;

class MockResizeObserver {
  constructor() { this.observe = vi.fn(); this.unobserve = vi.fn(); this.disconnect = vi.fn(); }
}
globalThis.ResizeObserver = MockResizeObserver;

globalThis.fetch = vi.fn(() =>
  Promise.resolve({
    ok: true,
    json: () => Promise.resolve({ success: true, data: {} }),
    text: () => Promise.resolve('{}'),
  })
);
