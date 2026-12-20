const filled = (s) => (typeof s === 'string' && s.trim() ? s.trim() : '');

export const branchLine = (b) => filled(b?.trigger) || filled(b?.text);

export const branchScenario = (b) => (filled(b?.trigger) && filled(b?.text) ? filled(b.text) : null);

export function branchPercent(b) {
  const v = [b?.p, b?.scenarioP].find((x) => typeof x === 'number' && Number.isFinite(x));
  return v === undefined ? null : Math.round(v);
}
