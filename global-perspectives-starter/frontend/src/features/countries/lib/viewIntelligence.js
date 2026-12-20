export function intelligenceFromCountryView(view) {
  const intel = view?.intelligence;
  return intel && typeof intel === 'object' && !Array.isArray(intel) && intel.generatedAt ? intel : null;
}
