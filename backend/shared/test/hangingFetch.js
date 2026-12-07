'use strict';
// For the time-limit tests of the outbound calls (no network). A hung call is a fetch that never answers: it ends only when the
// caller's own AbortSignal fires, so a call site without a time limit fails the test at once instead of hanging it.
//   const asked = shortTimeouts(t);        // every AbortSignal.timeout(ms) now fires after 5 ms; `asked` collects the ms the code asked for
//   globalThis.fetch = hangingFetch();     // or pass it where the code takes a fetch
//   ... run the code, assert its own failure path, and that every limit in `asked` is below the function's Lambda timeout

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

/**
 * Makes AbortSignal.timeout(ms) fire after `after` ms for the test `t` (restored when it ends), with the reason the real one gives
 * (a DOMException named TimeoutError). -> the list of ms values asked for, in call order. The real one's timer does not keep the
 * process alive, so a test waiting on it alone would end early; this one's does.
 */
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
