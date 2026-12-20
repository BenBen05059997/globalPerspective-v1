import '@/features/analysis-studio/components/AnalysisVisuals.css';

export function ScenarioBars({ scenarios }) {
  if (!Array.isArray(scenarios) || scenarios.length === 0) return null;
  return (
    <div className="av-block av-scenarios">
      <div className="av-label">Scenario probabilities</div>
      <div className="av-sbar-list">
        {scenarios.map((s, i) => (
          <div className="av-sbar-row" key={i}>
            <span className="av-sbar-name">{s.name}</span>
            <span className="av-sbar-track">
              <span
                className="av-sbar-fill"
                style={{ left: `${s.pLow}%`, width: `${Math.max(1, s.pHigh - s.pLow)}%` }}
              />
            </span>
            <span className="av-sbar-range">{s.pLow}–{s.pHigh}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function IndicatorMatrix({ indicators }) {
  if (!Array.isArray(indicators) || indicators.length === 0) return null;
  return (
    <div className="av-block av-indicators">
      <div className="av-label">Indicators &amp; warnings</div>
      <table className="av-itable">
        <thead>
          <tr>
            <th>Indicator to watch</th>
            <th>Confirms</th>
            <th>Kills</th>
          </tr>
        </thead>
        <tbody>
          {indicators.map((ind, i) => (
            <tr key={i}>
              <td className="av-isignal">{ind.signal}</td>
              <td className="av-iconfirm">{ind.confirms ? `✓ ${ind.confirms}` : '—'}</td>
              <td className="av-ikill">{ind.kills ? `✗ ${ind.kills}` : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DIR_GLYPH = { up: '▲', down: '▼', mixed: '◆' };
const MAG_DOTS = { small: '●', moderate: '●●', large: '●●●' };

export function RippleTable({ ripples }) {
  if (!Array.isArray(ripples) || ripples.length === 0) return null;
  return (
    <div className="av-block av-ripples">
      <div className="av-label">Economic ripple</div>
      <ul className="av-rlist">
        {ripples.map((r, i) => (
          <li className="av-rrow" key={i}>
            <span className="av-rinst">{r.instrument}</span>
            <span className={`av-rdir av-rdir-${r.direction}`} aria-hidden>{DIR_GLYPH[r.direction] || '—'}</span>
            <span className="av-rmag">{MAG_DOTS[r.magnitude] || ''}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
