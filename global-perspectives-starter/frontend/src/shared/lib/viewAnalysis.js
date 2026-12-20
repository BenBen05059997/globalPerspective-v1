const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export function analysisFromView(view) {
  const a = view?.analysis;
  return isObject(a) && Object.keys(a).length ? a : null;
}
