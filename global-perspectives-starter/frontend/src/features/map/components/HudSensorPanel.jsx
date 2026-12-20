import Card from '@/shared/ui/Card.jsx';
import SectionHeader from '@/shared/ui/SectionHeader.jsx';

export default function HudSensorPanel({ rows }) {
  if (!rows?.length) return null;
  return (
    <Card level="hud" pad="sm" className="hud-panel hud-sensor" role="region" aria-label="Sensor status">
      <div className="hud-panel-corner hud-panel-corner-tl" aria-hidden="true" />
      <div className="hud-panel-corner hud-panel-corner-br" aria-hidden="true" />
      <SectionHeader label="Sensor status" />
      <ul className="hud-sensor-list">
        {rows.map((row) => (
          <li key={row.key} className="hud-sensor-row">
            <span className={`hud-sensor-dot${row.ok ? '' : ' hud-sensor-dot-warn'}`} aria-hidden="true" />
            <span className="hud-sensor-name">{row.name}</span>
            <span className="hud-sensor-text">{row.text}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
