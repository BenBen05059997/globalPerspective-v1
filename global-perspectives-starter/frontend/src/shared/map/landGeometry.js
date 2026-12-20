import * as topojson from 'topojson-client';
import topoData from '@/shared/map/countries-110m.json';

export const land = topojson.feature(topoData, topoData.objects.countries);
export const FRAME = { type: 'Polygon', coordinates: [[[-180, -58], [180, -58], [180, 72], [-180, 72], [-180, -58]]] };
