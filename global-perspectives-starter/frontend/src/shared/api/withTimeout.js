export function withTimeout(ms, run, externalSignal) {
  const ctrl = new AbortController();
  let timedOut = false;
  let timer;
  const onExternal = () => ctrl.abort();
  return new Promise((resolve, reject) => {
    ctrl.signal.addEventListener('abort', () => {
      reject(timedOut ? new Error(`Request timed out after ${ms / 1000}s`) : new DOMException('Aborted', 'AbortError'));
    }, { once: true });
    if (externalSignal) {
      if (externalSignal.aborted) onExternal();
      else externalSignal.addEventListener('abort', onExternal, { once: true });
    }
    if (ctrl.signal.aborted) return;
    timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
    Promise.resolve().then(() => run(ctrl.signal)).then(resolve, reject);
  }).finally(() => {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternal);
  });
}
