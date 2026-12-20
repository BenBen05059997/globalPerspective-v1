import { geoEqualEarth, geoPath } from 'd3-geo';
import { land, FRAME } from '@/shared/map/landGeometry.js';
import { ISO3_TO_NUM } from '@/shared/map/countryGeo.js';
import { resolveCountry } from '@/shared/lib/countries.js';

export const WIDTH = 360;
export const HEIGHT = 130;

const projection = geoEqualEarth().fitSize([WIDTH, HEIGHT], FRAME);
const path = geoPath(projection);

export const WORLD_PATH = path(land) || '';

let _byIso3 = null;
function featureByIso3() {
  if (_byIso3) return _byIso3;
  const numToIso3 = new Map(Object.entries(ISO3_TO_NUM).map(([iso3, num]) => [num, iso3]));
  _byIso3 = new Map();
  for (const f of land.features) {
    const iso3 = numToIso3.get(String(f.id));
    if (iso3 && !_byIso3.has(iso3)) _byIso3.set(iso3, f);
  }
  return _byIso3;
}

export function matchLandFeature(countryName) {
  const iso3 = resolveCountry(countryName)?.iso3;
  return (iso3 && featureByIso3().get(iso3)) || null;
}

export function centroidForCountry(countryName) {
  const feature = matchLandFeature(countryName);
  if (!feature) return null;
  const c = path.centroid(feature);
  return Number.isFinite(c?.[0]) && Number.isFinite(c?.[1]) ? c : null;
}
