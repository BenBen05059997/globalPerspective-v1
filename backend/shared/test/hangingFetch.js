'use strict';

function hangingFetch() {
  const f = async (url, init = {}) => {
    f.calls.push({ url: String(url), init });
    if (!init.signal) throw new Error(`hangingFetch: ${url} was called without a signal, so nothing would end a hung call`);
    return new Promise((_, reject) => {
      if (init.signal.aborted) { reject(init.signal.reason); return; }
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    });
  };
  f.calls = [];
  return f;
}

function shortTimeouts(t, after = 5) {
  const asked = [];
  t.mock.method(AbortSignal, 'timeout', (ms) => {
    asked.push(ms);
    const c = new AbortController();
    setTimeout(() => c.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), after);
    return c.signal;
  });
  return asked;
}

module.exports = { hangingFetch, shortTimeouts };
