const LAYER_MODES = ['situations', 'risk'];
export const DEFAULT_LAYER = 'situations';

export function normalizeLayer(v) {
  return LAYER_MODES.includes(v) ? v : null;
}
