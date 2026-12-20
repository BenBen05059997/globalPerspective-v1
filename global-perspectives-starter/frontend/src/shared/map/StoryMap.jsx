import { useState, lazy, Suspense } from 'react';
import BootLoader from '@/shared/ui/boot/BootLoader.jsx';
import RadarMap from '@/shared/map/RadarMap.jsx';
import '@/shared/map/mapKit.css';

const SituationMap3D = lazy(() => import('@/shared/map/SituationMap3D.jsx'));

export const STORY_MAP_FALLBACK_HEIGHT = 460;

function canUse3D() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export default function StoryMap({ shading, storyFocusIso3, height, linkArcs = [] }) {
  const [use3D] = useState(() => canUse3D());
  const h = height || STORY_MAP_FALLBACK_HEIGHT;
  return (
    <div className="sm-mapwrap" style={{ height: h }}>
      {use3D ? (
        <Suspense fallback={<div className="sm-maploading" style={{ height: h }}><BootLoader variant="inline" className="gp-boot--tight" label="Loading map" text="Loading map" /></div>}>
          <SituationMap3D
            situations={[]} focusId={null}
            onSelect={() => {}} height={h} width={null}
            shading={shading} linkArcs={linkArcs} storyFocusIso3={storyFocusIso3}
            onSelectCountry={() => {}} onHoverCountry={() => {}} onFocusCountry={() => {}} onLeaveCountry={() => {}}
            countryRisk={[]} onSelectCountryRisk={() => {}} onHoverCountryRisk={() => {}} onFocusCountryRisk={() => {}} onLeaveCountryRisk={() => {}}
          />
        </Suspense>
      ) : (
        <RadarMap
          situations={[]} focusId={null}
          onSelect={() => {}} onScan={() => {}} height={h}
          shading={shading} linkArcs={linkArcs} storyFocusIso3={storyFocusIso3}
          onSelectCountry={() => {}} onHoverCountry={() => {}} onFocusCountry={() => {}} onLeaveCountry={() => {}}
          countryRisk={[]} onSelectCountryRisk={() => {}} onHoverCountryRisk={() => {}} onFocusCountryRisk={() => {}} onLeaveCountryRisk={() => {}}
        />
      )}
    </div>
  );
}
