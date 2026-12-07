// The map's pins as real buttons (first screen SPEC §3d-f): every plotted pin is keyboard-reachable here or in its story's row.
//   PinFold        "N alerts on the map ▾" under a story's row or card: one button per pin, each selects it (?focus=).
//   AlertRow       one pin that belongs to no story of today's list: kind, the tracker's tier, place, age, label.
//   OtherAlerts    those rows, most severe first: a closed fold "Other alerts on the map (N)" under the list (desktop, phone
//                  MAP), or open under its own header (phone ALERTS). Then the paused note and the "hidden from the map" count.
//   RedAlertLines  one line per official alert at GDACS level Red, above the list. The level is text, never a colour.
import { useState } from 'react';
import { CRISIS_HUE } from '@/shared/lib/crisisHue.js';
import { iso3Name } from '@/shared/lib/situationLabels.js';
import { AXIS_LABELS, TIER_ORDER } from '@/shared/lib/riskTiers.js';
import { statusGlyph } from '@/shared/lib/statusGlyph.js';
import TierChip from '@/shared/ui/TierChip.jsx';
import { NewestStepLine, StoryName, storyName } from '@/shared/ui/StoryCard.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';
import FoldRow from '@/shared/ui/FoldRow.jsx';
import { gdacsLevelBadge } from '@/shared/map/gdacsLevel.js';
import { markerKind, kindLabel, situationFreshness, markerHex } from '@/shared/map/legend.js';
import { ageShort, alertRows, alertStoryId, lastActivity } from '@/features/map/lib/alertStack.js';

function placeOf(s) {
  if (s.affected_names?.length) return s.affected_names[0];
  if (s.iso3_affected?.length) return iso3Name(s.iso3_affected[0]);
  return null;
}

const alertsWord = (n) => `${n} ${n === 1 ? 'alert' : 'alerts'} on the map`;

/** The fold of a story's pins: closed, one button per pin (label + place), each selects its pin. No pins: nothing. `storyId`
 *  marks the toggle (`data-pins-of`), so focus can come back to it when a pin's detail closes. */
export function PinFold({ pins, focusId = null, onSelect, storyId = null }) {
  const [open, setOpen] = useState(false);
  if (!pins?.length) return null;
  return (
    <>
      <button type="button" className="al-more" aria-expanded={open} data-pins-of={storyId || undefined} onClick={() => setOpen((o) => !o)}>
        {alertsWord(pins.length)} {open ? '▴' : '▾'}
      </button>
      {open ? (
        <ul className="al-sub">
          {pins.map((a) => (
            <li key={a.id}>
              <button type="button" className="al-sub-btn" aria-pressed={a.id === focusId} data-situation-id={a.id} onClick={() => onSelect && onSelect(a.id)}>
                <span className="al-sub-label">{a.verb_label}</span>
                {placeOf(a) ? <span className="al-sub-place">{placeOf(a)}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

// The row's story line: the kind of the story's newest step, its date and step count from the builder's stamp; an official
// disaster alert with no story says so. No stamp: no chip and no step text (the age still shows).
function StoryLine({ s, story, kind, age }) {
  return (
    <span className="al-story">
      {!story && kind === 'alert' && !alertStoryId(s) ? <span className="gp-kind" data-kind="alert">Official alert</span> : <NewestStepLine story={story} />}
      {age ? <span className="al-age">{age}</span> : null}
    </span>
  );
}

const placesOf = (alerts) => [...new Set(alerts.map(placeOf).filter(Boolean))];

// One row per story id (alertRows). Headline = the story title (stamp), else the best-ranked alert's label. Tier = the highest
// among the alerts; trend = escalating if any is; age = the newest activity. Row click selects the best-ranked pin.
export function AlertRow({ row, story = null, focusId = null, newIds = null, scannedIds = null, onSelect, now = Date.now() }) {
  const { alerts } = row;
  const s = alerts[0];
  const kind = markerKind(s);
  const fresh = situationFreshness(s, now);
  const top = alerts.reduce((a, b) => ((TIER_ORDER[b.tier] ?? 9) < (TIER_ORDER[a.tier] ?? 9) ? b : a));
  const glyph = statusGlyph(alerts.find((a) => statusGlyph(a)?.key === 'escalating') || s);
  const newest = alerts.reduce((a, b) => (lastActivity(b) > lastActivity(a) ? b : a));
  const level = gdacsLevelBadge(s);
  const places = placesOf(alerts);
  const pin = markerHex(CRISIS_HUE[s.axis] || CRISIS_HUE.neutral, fresh);
  const selected = alerts.some((a) => a.id === focusId);
  const headline = story?.title || s.verb_label;
  const name = storyName(story?.name, headline);
  return (
    <li className={`al-item${selected ? ' al-item-on' : ''}`} style={{ '--pin': pin }}>
      <button
        type="button"
        className={`al-card al-fresh-${fresh}`}
        aria-pressed={selected}
        data-situation-id={s.id}
        onClick={() => onSelect && onSelect(s.id)}
      >
        <span className={`al-mark al-mark-${kind}`} aria-hidden="true" />
        <span className="al-body">
          <StoryLine s={s} story={story} kind={kind} age={ageShort(newest, now)} />
          <span className="al-title">{name ? <StoryName name={name} interactive={false} small /> : headline}</span>
          <span className="al-top">
            <span className="al-kind">{kind === 'alert' ? 'GDACS' : (AXIS_LABELS[s.axis] || s.axis)}</span>
            {places.length ? <span className="al-place" title={places.join(' · ')}>{places.join(' · ')}</span> : null}
          </span>
          <span className="al-tags">
            <TierChip tier={top.tier} />
            {level ? <span className="sh-gdacs-badge">{level}</span> : null}
            {glyph ? (
              <span className="al-glyph">
                <span aria-hidden="true">{glyph.glyph}</span> {glyph.label}
              </span>
            ) : null}
            {fresh === 'older' ? <span className="sh-older">older</span> : null}
            {alerts.some((a) => newIds?.has(a.id)) ? <span className="sh-new">◇ new</span> : null}
            {alerts.some((a) => scannedIds?.has(a.id)) ? <span className="hud-scanned" aria-label="just scanned by the radar sweep">◉ scanned</span> : null}
            <span className="sh-sr-only">{kindLabel(kind)}</span>
          </span>
        </span>
      </button>
      {alerts.length > 1 ? <PinFold pins={alerts} focusId={focusId} onSelect={onSelect} /> : null}
    </li>
  );
}

/** The paused note and the "hidden from the map" count, under the other alerts (as the alert stack said them). */
function Notes({ note, hiddenCount }) {
  return (
    <>
      {note ? <p className="al-note">{note}</p> : null}
      {hiddenCount ? (
        <p className="al-note">
          {hiddenCount} open situation{hiddenCount === 1 ? '' : 's'} not updated in 30+ days — hidden from the map.
        </p>
      ) : null}
    </>
  );
}

export const NOT_LINKED_HINT = 'not linked to a story in this list';

/**
 * The pins that belong to no story of today's list. `folded` (desktop column): a closed fold, absent when there are none; its
 * hint says what the page knows (the map file links them to no listed story). `failed` (the stories feed failed, so no pin can be
 * matched): "Alerts on the map (N)", no hint, open. Open (phone ALERTS): its own h2 header, then the rows; with none, only
 * `emptyText` (no header).
 */
export default function OtherAlerts({
  items = [], hiddenCount = 0, note = null, emptyText = null, folded = true, failed = false, focusId = null, newIds = null,
  scannedIds = null, onSelect, storyOf = null,
}) {
  const now = Date.now();
  const rows = alertRows(items);
  const list = rows.length ? (
    <ul className="al-list">
      {rows.map((row) => (
        <AlertRow key={row.key} row={row} story={storyOf ? storyOf(row.alerts[0]) : null} focusId={focusId} newIds={newIds} scannedIds={scannedIds} onSelect={onSelect} now={now} />
      ))}
    </ul>
  ) : null;
  if (folded) {
    if (!items.length) return null;
    return (
      <FoldRow
        className="sh-otheralerts" title={`${failed ? 'Alerts' : 'Other alerts'} on the map (${items.length})`}
        hint={failed ? null : NOT_LINKED_HINT} hintBelow defaultOpen={failed}
      >
        {list}
        <Notes note={note} hiddenCount={hiddenCount} />
      </FoldRow>
    );
  }
  if (!items.length) {
    return (
      <>
        {emptyText ? <p className="al-empty">{emptyText}</p> : null}
        <Notes note={note} hiddenCount={hiddenCount} />
      </>
    );
  }
  return (
    <section className="sh-otheralerts sh-otheralerts-open" aria-label="Other alerts on the map">
      <SectionHeader as="h2" label="Other alerts on the map" count={items.length} />
      {list}
      <Notes note={note} hiddenCount={hiddenCount} />
    </section>
  );
}

/** One line per Red official alert (above the list): a button that selects it. None: nothing. */
export function RedAlertLines({ alerts = [], focusId = null, onSelect }) {
  if (!alerts.length) return null;
  return (
    <ul className="sh-redlines">
      {alerts.map((s) => (
        <li key={s.id}>
          <button type="button" className="sh-redline" aria-pressed={s.id === focusId} data-situation-id={s.id} onClick={() => onSelect && onSelect(s.id)}>
            <span className="gp-kind" data-kind="alert">◆ Official alert</span>
            <span className="sh-gdacs-badge">{gdacsLevelBadge(s)}</span>
            <span className="sh-redline-label">{s.verb_label}</span>
            {placeOf(s) ? <span className="al-sub-place">{placeOf(s)}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}
