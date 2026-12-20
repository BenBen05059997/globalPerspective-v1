import { CRISIS_HUE } from '@/shared/lib/crisisHue.js';
import { deriveHeadline, tierLabel as tierWord } from '@/shared/lib/riskTiers.js';
import { freshnessState, COUNTRY_OLDER_AFTER_DAYS } from '@/shared/lib/freshness.js';
import { TIER_LABEL } from '@/shared/lib/situationLabels.js';
import { resolveCountry } from '@/shared/lib/countries.js';

export const MAX_NAMES_PER_CALL = 15;
export const MAX_CONCURRENT_BATCHES = 3;

export function chunkNames(names = [], size = MAX_NAMES_PER_CALL) {
  const out = [];
  for (let i = 0; i < names.length; i += size) out.push(names.slice(i, i + size));
  return out;
}

export async function runPooled(items, limit, worker) {
  let i = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(runners);
}

const TIER_OUTLINE = {
  low: { width: 1, double: false },
  moderate: { width: 1.5, double: false },
  elevated: { width: 2.5, double: false },
  high: { width: 3, double: true },
};
export function outlineForTier(tier) {
  return TIER_OUTLINE[tier] || TIER_OUTLINE.low;
}

export function countryRiskEntry(name, intel, now = Date.now()) {
  if (!intel || typeof intel !== 'object') return null;
  const headline = deriveHeadline(intel);
  if (headline.score == null || headline.tier == null) return null;
  const iso3 = resolveCountry(name)?.iso3;
  if (!iso3) return null;

  const generatedAt = intel.generatedAt || null;
  const ageDays = generatedAt ? (now - new Date(generatedAt).getTime()) / 86400000 : null;
  const fresh = ageDays != null && Number.isFinite(ageDays) ? freshnessState(ageDays, COUNTRY_OLDER_AFTER_DAYS) : 'plain';
  if (fresh === 'hidden') return { iso3, name, hidden: true, generatedAt, ageDays };

  const leadAxis = headline.leadAxis;
  const hue = CRISIS_HUE[leadAxis] || CRISIS_HUE.neutral;
  const outline = outlineForTier(headline.tier);

  return {
    iso3,
    name,
    hidden: false,
    older: fresh === 'older',
    score: headline.score,
    tier: headline.tier,
    tierLabel: TIER_LABEL[headline.tier] || tierWord(headline.tier),
    leadAxis,
    leadLabel: headline.leadLabel,
    hue,
    outlineWidth: outline.width,
    doubleOutline: outline.double,
    generatedAt,
    ageDays,
  };
}

const TIER_RANK = { high: 0, elevated: 1, moderate: 2, low: 3 };
export function buildCountryRiskLayer(intelByName = {}, now = Date.now()) {
  const drawn = [];
  const hiddenOldDates = [];
  for (const [name, intel] of Object.entries(intelByName || {})) {
    const entry = countryRiskEntry(name, intel, now);
    if (!entry) continue;
    if (entry.hidden) { if (entry.generatedAt) hiddenOldDates.push(entry.generatedAt); continue; }
    drawn.push(entry);
  }
  drawn.sort((a, b) => {
    const t = (TIER_RANK[a.tier] ?? 9) - (TIER_RANK[b.tier] ?? 9);
    if (t) return t;
    if (b.score !== a.score) return b.score - a.score;
    return a.name.localeCompare(b.name);
  });
  hiddenOldDates.sort();
  return { drawn, hiddenOld: hiddenOldDates.length, hiddenOldDates };
}

export function riskPeekData(entry) {
  if (!entry) return null;
  const dateLabel = entry.generatedAt ? new Date(entry.generatedAt) : null;
  const dateOk = dateLabel && !Number.isNaN(dateLabel.getTime());
  const out = {
    headline: entry.name,
    category: `RISK ${entry.score} · ${entry.tierLabel}`,
    hue: entry.hue,
    primaryCountry: entry.leadLabel,
    hint: 'Click to open the country card',
  };
  if (dateOk) {
    const d = dateLabel.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    out.updatedLabel = `briefed ${d}${entry.older ? ' · older' : ''}`;
  }
  return out;
}
