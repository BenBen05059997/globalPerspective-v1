const BOOT_SENSOR_LABELS = { news: 'News desk', disaster: 'Disaster alerts', map: 'Map' };

export const WAITING_SENSORS = [
  { id: 'news', label: BOOT_SENSOR_LABELS.news, state: 'wait' },
  { id: 'disaster', label: BOOT_SENSOR_LABELS.disaster, state: 'wait' },
  { id: 'map', label: BOOT_SENSOR_LABELS.map, state: 'wait' },
];

export function deriveBootSensors({ topics, topicsSettled, topicsError, world, worldLoading, worldError, mapDrawn, mapFailed }) {
  let news = 'wait';
  if (topicsSettled) news = (topicsError && !(topics && topics.length)) ? 'fail' : 'ok';

  let disaster = 'wait';
  if (world) disaster = world.sources?.gdacs ? 'ok' : 'fail';
  else if (worldError || !worldLoading) disaster = 'fail';

  let map = 'wait';
  if (mapDrawn) map = 'ok';
  else if (mapFailed) map = 'fail';

  return [
    { id: 'news', label: BOOT_SENSOR_LABELS.news, state: news },
    { id: 'disaster', label: BOOT_SENSOR_LABELS.disaster, state: disaster },
    { id: 'map', label: BOOT_SENSOR_LABELS.map, state: map },
  ];
}
