// MapLegend — the "Key" panel (L2: collapsed by default, toggled by the Key button). R4a: it now
// describes exactly the approved token channels the globe and radar draw (shared/map/legend.js)
// and nothing else — shape = kind, hue = crisis type, size + double ring = HIGH,
// brightness = freshness, motion budget, GDACS level as text. Items with nothing on
// the map right now are dimmed with "none now" rather than hidden, so the key never changes shape.
import { CRISIS_HUE } from '@/shared/lib/crisisHue.js';
import { TOKENS } from '@/shared/styles/tokens.js';
import { TIER_LABEL } from '@/shared/lib/situationLabels.js';
import { AXES, AXIS_LABELS } from '@/shared/lib/riskTiers.js';
import { tierSize, TIERS, markerHex, shadeStrength } from '@/shared/map/legend.js';
import { outlineForTier } from '@/shared/map/countryRiskLayer.js';
import { MOTION_BUDGET } from '@/shared/map/pulse.js';
import Button from '@/shared/ui/Button.jsx';
import KindKey from '@/shared/ui/KindKey.jsx';

const SW = 22; // swatch box (px)
const C = SW / 2;
const GREY = TOKENS['text-muted'];

function Swatch({ children, w = SW }) {
  return <svg className="lg-sw" width={w} height={SW} viewBox={`0 0 ${w} ${SW}`} aria-hidden="true">{children}</svg>;
}

function DiamondMark({ color = CRISIS_HUE.humanitarian, k = 6 }) {
  return <Swatch><path d={`M${C} ${C - k}L${C + k} ${C}L${C} ${C + k}L${C - k} ${C}Z`} fill={color} stroke={TOKENS.bg} strokeWidth="1" /></Swatch>;
}
function SoftDotMark({ color = CRISIS_HUE.political }) {
  return (
    <Swatch>
      <circle cx={C} cy={C} r="10" fill={color} fillOpacity="0.16" />
      <circle cx={C} cy={C} r="6.5" fill={color} fillOpacity="0.3" />
      <circle cx={C} cy={C} r="3" fill={color} />
    </Swatch>
  );
}
// A country wash; `strength` ('strong' | 'faint') draws it with the maps' own multipliers (legend.shadeStrength), so the key and
// the lit lead story agree.
function WashMark({ color = CRISIS_HUE.political, strength = null }) {
  const k = shadeStrength(strength);
  return (
    <Swatch>
      <path d="M3 7L9 3L17 4L20 11L16 19L7 19L3 13Z" fill={color} fillOpacity={Math.min(1, 0.22 * k.fill)} stroke={color} strokeOpacity={Math.min(1, 0.5 * k.line)} strokeWidth={k.width} />
    </Swatch>
  );
}
function BracketsMark() {
  return (
    <Swatch>
      <path d="M2 7V2H7M15 2H20V7M20 15V20H15M7 20H2V15" fill="none" stroke={TOKENS['text-head']} strokeWidth="1.6" />
      <circle cx={C} cy={C} r="6" fill="none" stroke={TOKENS.accent} strokeWidth="1.5" />
      <circle cx={C} cy={C} r="3.5" fill={CRISIS_HUE.conflict} />
    </Swatch>
  );
}
function TierMark({ tier }) {
  const { r, ringR } = tierSize(tier);
  // Scaled to fit the swatch while keeping the real steps' proportions.
  const k = 0.62;
  return (
    <Swatch>
      <circle cx={C} cy={C} r={r * k} fill={GREY} />
      {ringR ? <circle cx={C} cy={C} r={ringR * k} fill="none" stroke={GREY} strokeWidth="1.3" /> : null}
    </Swatch>
  );
}
function FreshMark({ state }) {
  const base = CRISIS_HUE.political;
  if (state === 'hidden') return <Swatch><circle cx={C} cy={C} r="5" fill="none" stroke={TOKENS['text-dim']} strokeDasharray="2 2" /></Swatch>;
  return (
    <Swatch>
      {state === 'live' ? <circle cx={C} cy={C} r="9.5" fill={base} fillOpacity="0.28" /> : null}
      <circle cx={C} cy={C} r="5" fill={markerHex(base, state)} opacity={state === 'older' ? 0.85 : 1} />
    </Swatch>
  );
}

function Item({ on = true, mark, children, note }) {
  return (
    <span className={`sh-leg${on ? '' : ' sh-leg-off'}`}>
      {mark}{children}{note ? <i>{note}</i> : null}
    </span>
  );
}

function OutlineMark({ width, double }) {
  return (
    <Swatch>
      <circle cx={C} cy={C} r="7" fill="none" stroke={GREY} strokeWidth={width} />
      {double ? <circle cx={C} cy={C} r="10" fill="none" stroke={GREY} strokeWidth={1} /> : null}
    </Swatch>
  );
}

/**
 * lead: { hue, on } — the lead story's crisis hue and whether the map lights it now (nothing selected); null: the row is dimmed.
 * controls: on a phone, the map's Globe | Radar and layer switches, drawn at the top of the key (they do not float on the map).
 * present: { kinds:Set('alert'|'situation'|'story'), tiers:Set, fresh:Set(state),
 *            axes:Set, neutral:boolean }
 * layer: 'situations' (default) | 'risk' — in COUNTRY RISK mode the Key describes exactly that
 * layer's channels (hue = worst axis, weight = tier, brightness = briefing age) and nothing else;
 * it never mixes in the situations-layer tokens the map isn't drawing right now.
 */
export default function MapLegend({
  id = 'sh-legend-panel', present, hiddenCount = 0, storiesOlderLabel = null, onClose,
  layer = 'situations', riskHiddenOld = 0, linksNow = 0, kinds = false, lead = null, controls = null,
}) {
  const has = (set, k) => !!set && set.has(k);

  if (layer === 'risk') {
    return (
      <div id={id} className="sh-legend sh-legend-open" role="region" aria-label="How to read the country risk map">
        <Button variant="icon" className="sh-legend-close" onClick={onClose} label="Close">×</Button>
        {controls ? <div className="sh-legend-controls">{controls}</div> : null}
        <div className="sh-legrow">
          <b>Colour = worst-axis crisis type</b>
          {AXES.map((a) => (
            <Item key={a} mark={<span className="sh-leg-dot" style={{ background: CRISIS_HUE[a] }} />}>{AXIS_LABELS[a]}</Item>
          ))}
          <span className="sh-leg"><i>never a red/amber/green severity scale — the tier is the number and the word</i></span>
        </div>
        <div className="sh-legrow">
          <b>Outline weight = tier</b>
          {['low', 'moderate', 'elevated', 'high'].map((t) => {
            const o = outlineForTier(t);
            return (
              <Item key={t} mark={<OutlineMark width={o.width} double={o.double} />} note={o.double ? 'double outline' : undefined}>
                {TIER_LABEL[t]}
              </Item>
            );
          })}
        </div>
        <div className="sh-legrow">
          <b>Brightness = briefing age</b>
          <Item mark={<FreshMark state="plain" />}>Briefed within 14 days · full</Item>
          <Item mark={<FreshMark state="older" />}>14–30 days · faded, “older”</Item>
          <Item on={riskHiddenOld > 0} mark={<FreshMark state="hidden" />} note={riskHiddenOld ? `${riskHiddenOld} hidden` : undefined}>30+ days · not shown</Item>
        </div>
        <div className="sh-legrow">
          <b>Not tinted</b>
          <span className="sh-leg"><i>a country with no briefing at all is left blank — never guessed</i></span>
        </div>
      </div>
    );
  }

  return (
    <div id={id} className="sh-legend sh-legend-open" role="region" aria-label="How to read the map">
      <Button variant="icon" className="sh-legend-close" onClick={onClose} label="Close">×</Button>
      {controls ? <div className="sh-legend-controls">{controls}</div> : null}
      {/* `kinds`: on a phone the Map box is the sentence only, so the kind chips are read here (design round 8). */}
      {kinds ? <div className="sh-legrow"><b>Story kinds</b><KindKey /></div> : null}
      <div className="sh-legrow">
        <b>Shape = what it is</b>
        <Item on={has(present?.kinds, 'alert')} mark={<DiamondMark />}>Official disaster alert (GDACS)</Item>
        <Item on={has(present?.kinds, 'situation')} mark={<SoftDotMark />}>News situation · approximate place</Item>
        <Item on={has(present?.kinds, 'story')} mark={<WashMark />} note={storiesOlderLabel || undefined}>Shaded country · story with no exact place</Item>
        <Item mark={<BracketsMark />}>Selected</Item>
      </div>
      <div className="sh-legrow">
        <b>Lead story</b>
        <Item on={!!lead?.on} mark={<WashMark color={lead?.hue || GREY} strength="strong" />}>Strong · where its newest step happened</Item>
        <Item on={!!lead?.on} mark={<WashMark color={lead?.hue || GREY} strength="faint" />}>Faint · its other countries</Item>
        <span className="sh-leg"><i>other stories are dimmed while it is shown</i></span>
      </div>
      <div className="sh-legrow">
        <b>Colour = crisis type</b>
        {AXES.map((a) => (
          <Item key={a} on={has(present?.axes, a)} mark={<span className="sh-leg-dot" style={{ background: CRISIS_HUE[a] }} />}>{AXIS_LABELS[a]}</Item>
        ))}
        {present?.neutral ? <Item mark={<span className="sh-leg-dot" style={{ background: CRISIS_HUE.neutral }} />}>Other topic</Item> : null}
      </div>
      <div className="sh-legrow">
        <b>Size = severity</b>
        {TIERS.map((t) => (
          <Item key={t} on={has(present?.tiers, t)} mark={<TierMark tier={t} />} note={t === 'high' ? 'double ring' : undefined}>
            {TIER_LABEL[t]}
          </Item>
        ))}
      </div>
      <div className="sh-legrow">
        <b>Brightness = freshness</b>
        <Item on={has(present?.fresh, 'live')} mark={<FreshMark state="live" />}>Under 24h · glows</Item>
        <Item on={has(present?.fresh, 'plain')} mark={<FreshMark state="plain" />}>1–7 days</Item>
        <Item on={has(present?.fresh, 'older')} mark={<FreshMark state="older" />}>7–30 days · faded, “older”</Item>
        <Item on={hiddenCount > 0} mark={<FreshMark state="hidden" />} note={hiddenCount ? `${hiddenCount} hidden` : undefined}>30+ days · not drawn</Item>
      </div>
      <div className="sh-legrow">
        <b>Line = judged link</b>
        <Item on={linksNow > 0} mark={<Swatch w={34}><path d="M2 11H32" stroke={TOKENS.accent} strokeWidth="2.2" strokeDasharray="9 5" fill="none" /></Swatch>} note="approx. place">Strong · long dashes</Item>
        <Item on={linksNow > 0} mark={<Swatch w={34}><path d="M2 11H32" stroke={TOKENS.accent} strokeWidth="1.5" strokeDasharray="3 5" fill="none" /></Swatch>} note="approx. place">Medium · short dashes</Item>
        <span className="sh-leg"><i>only for the selected story · model judgment, weak links are list-only</i></span>
      </div>
      <div className="sh-legrow">
        <b>Motion</b>
        <span className="sh-leg"><i>budget: at most {MOTION_BUDGET.movers} moving, {MOTION_BUDGET.pulses} breathing · a soft breathing light marks what is happening now (changed in the last 12h) · the radar sweeps once when it opens or new items arrive, with a short card on each lit item it passes (“Scan again” for another lap); the globe spins · reduced motion keeps everything still</i></span>
      </div>
      <div className="sh-legrow">
        <b>Alert level</b>
        <span className="sh-leg"><i>GDACS alerts carry their own level as text (e.g. “ORANGE ALERT”); colour still means crisis type</i></span>
      </div>
    </div>
  );
}
