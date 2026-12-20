import { COUNTRIES } from '@/shared/lib/countries.js';

const REGION_BY_ISO3 = {};
const _reg = (region, codes) => codes.forEach((c) => { REGION_BY_ISO3[c] = region; });
_reg('the Middle East', ['ISR', 'PSE', 'IRN', 'IRQ', 'SAU', 'ARE', 'TUR', 'SYR', 'LBN', 'JOR', 'YEM', 'OMN', 'QAT', 'KWT', 'BHR']);
_reg('Europe', ['GBR', 'FRA', 'DEU', 'ITA', 'ESP', 'PRT', 'NLD', 'BEL', 'CHE', 'AUT', 'SWE', 'NOR', 'DNK', 'FIN', 'POL', 'CZE', 'GRC', 'IRL', 'ROU', 'HUN', 'UKR', 'SRB', 'HRV', 'BGR', 'SVK', 'SVN', 'ALB', 'BIH', 'XKX', 'MKD', 'MDA', 'BLR', 'RUS']);
_reg('North Africa', ['EGY', 'LBY', 'TUN', 'MAR', 'DZA']);
_reg('the Sahel', ['NER', 'MLI', 'BFA', 'TCD', 'SDN']);
_reg('East Africa', ['SSD', 'SOM', 'ETH', 'ERI', 'KEN', 'TZA', 'UGA', 'RWA', 'COD']);
_reg('West Africa', ['NGA', 'SEN', 'GHA', 'CIV', 'CMR', 'SLE', 'LBR', 'GIN']);
_reg('Southern Africa', ['MOZ', 'ZWE', 'ZMB', 'AGO', 'ZAF', 'MWI', 'MDG']);
_reg('East Asia', ['CHN', 'JPN', 'KOR', 'PRK', 'TWN', 'MNG']);
_reg('South Asia', ['IND', 'PAK', 'BGD', 'LKA', 'NPL', 'AFG']);
_reg('Southeast Asia', ['MMR', 'THA', 'VNM', 'PHL', 'IDN', 'MYS', 'SGP', 'KHM', 'LAO']);
_reg('Central Asia', ['KAZ', 'UZB', 'KGZ', 'TJK', 'TKM']);
_reg('the Caucasus', ['AZE', 'ARM', 'GEO']);
_reg('Latin America', ['BRA', 'MEX', 'ARG', 'COL', 'CHL', 'PER', 'VEN', 'ECU', 'BOL', 'PRY', 'URY', 'CUB', 'HTI', 'DOM', 'GTM', 'HND', 'SLV', 'NIC', 'PAN']);
_reg('North America', ['USA', 'CAN']);

export function iso3Name(code) {
  if (!code) return '';
  return COUNTRIES[code]?.name || code;
}

function regionOf(iso3List = []) {
  for (const c of iso3List) { if (REGION_BY_ISO3[c]) return REGION_BY_ISO3[c]; }
  return null;
}

const TIER_LABEL = { high: 'High', elevated: 'Elevated', moderate: 'Moderate', low: 'Low' };
export { TIER_LABEL };

export function buildLede(open = [], hero = null, emptyMessage = null) {
  const highs = open.filter((s) => s.tier === 'high');
  const elevated = open.filter((s) => s.tier === 'elevated');
  const escalating = open.filter((s) => s.escalating);
  let head;
  if (highs.length) head = `${highs.length} high-tier situation${highs.length === 1 ? '' : 's'} active`;
  else if (elevated.length) head = `No high-tier situations · ${elevated.length} elevated worth watching`;
  else if (open.length) head = `${open.length} situation${open.length === 1 ? '' : 's'} tracked · none high`;
  else return emptyMessage || 'The map is quiet — no situations open right now.';

  const focus = (hero && regionOf(hero.iso3_affected || [])) ? hero
    : (escalating.find((s) => s.tier === 'high') || highs[0] || elevated[0] || hero);
  const region = focus ? regionOf(focus.iso3_affected || []) : null;
  if (region && focus?.escalating) return `${head} · ${region} escalating`;
  if (region && highs.length) return `${head} · ${region} in focus`;
  return head;
}
