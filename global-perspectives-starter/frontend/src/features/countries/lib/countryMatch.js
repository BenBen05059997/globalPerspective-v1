import { parentCountry } from '@/shared/lib/countries.js';

export function countryMatcher(countryName) {
  const iso3 = parentCountry(countryName)?.iso3;
  if (!iso3) return (regions) => (regions || []).includes(countryName);
  return (regions) => (regions || []).some((r) => r === countryName || parentCountry(r)?.iso3 === iso3);
}
