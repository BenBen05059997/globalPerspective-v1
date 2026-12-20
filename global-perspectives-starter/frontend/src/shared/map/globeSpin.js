export function textureUrl(base = '/') {
  const b = String(base || '/').replace(/\/+$/, '');
  return `${b}/textures/earth-night.jpg`;
}

export function wrapLongitude(lon) {
  let l = lon % 360;
  if (l > 180) l -= 360;
  if (l <= -180) l += 360;
  return l;
}

export function spinStep(longitude, dtMs, degPerSec = 3) {
  if (!Number.isFinite(dtMs) || dtMs <= 0) return longitude;
  return wrapLongitude(longitude + (degPerSec * dtMs) / 1000);
}

export function defaultMapView(width, webglOk) {
  if (!webglOk) return 'radar';
  return width >= 900 ? 'globe' : 'radar';
}

export function normalizeStoredView(saved) {
  if (saved === 'globe') return 'globe';
  if (saved === 'radar' || saved === 'flat') return 'radar';
  return null;
}

export function spinControlState(reduceMotion, spinOn) {
  if (reduceMotion) return { disabled: true, pressed: false, label: 'Spin off (reduced motion)' };
  return { disabled: false, pressed: !!spinOn, label: spinOn ? 'Pause spin' : 'Resume spin' };
}

const GLOBE_TILE_SIZE = 512;
const GLOBE_DEFAULT_ZOOM = 0.55;

export function globeZoomForHeight(height, fraction = 0.8) {
  if (!Number.isFinite(height) || height <= 0) return GLOBE_DEFAULT_ZOOM;
  if (!Number.isFinite(fraction) || fraction <= 0) fraction = 0.8;
  const diameter = fraction * height;
  const zoom = Math.log2((diameter * Math.PI) / GLOBE_TILE_SIZE);
  return Number.isFinite(zoom) ? zoom : GLOBE_DEFAULT_ZOOM;
}

export const GLOBE_LIMB_FACTOR = 0.85;

export function globeFitFraction(width, height, visible = 0.78) {
  let v = visible;
  if (Number.isFinite(height) && height > 0 && Number.isFinite(width) && width > 0) {
    v = Math.min(visible, (0.92 * width) / height);
  }
  return v / GLOBE_LIMB_FACTOR;
}
