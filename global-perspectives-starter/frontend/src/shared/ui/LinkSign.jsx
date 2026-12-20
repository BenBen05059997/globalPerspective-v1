import { crisisHueForCategory } from '@/shared/lib/crisisHue.js';
import '@/shared/ui/blocks.css';

export default function LinkSign({ dir = 'feeds', mineCategory = null, otherCategory = null, places = null, showMine = true }) {
  const mineHue = crisisHueForCategory(mineCategory);
  const otherHue = crisisHueForCategory(otherCategory);
  const mine = places?.mine || [];
  const other = places?.other || [];
  const otherText = other.length ? other.join(', ') : places?.same ? 'same places' : '';
  return (
    <span className="gp-sign" data-testid="link-sign">
      {showMine ? (
        <>
          <span className="gp-sign__sw gp-sign__sw--solid" style={{ '--h': mineHue }} aria-hidden="true" />
          {mine.length ? <span className="gp-sign__places"><span className="gp-sign__sr">This story: </span>{mine.join(', ')}</span> : null}
          <span className="gp-sign__arr" style={{ '--h': dir === 'feeds' ? mineHue : otherHue }} aria-hidden="true">{dir === 'feeds' ? '→' : '←'}</span>
        </>
      ) : null}
      <span className="gp-sign__sw gp-sign__sw--stripe" style={{ '--h': otherHue }} aria-hidden="true" />
      {otherText ? <span className="gp-sign__places"><span className="gp-sign__sr">The other story: </span>{otherText}</span>
        : <span className="gp-sign__places">places not given</span>}
    </span>
  );
}
