import type { MapMarkerSpec } from '../components/CivicMapView';

export type ClusteredMapItem =
  | {
      kind: 'pin';
      marker: MapMarkerSpec;
    }
  | {
      kind: 'cluster';
      id: string;
      lat: number;
      lng: number;
      count: number;
      allResolved: boolean;
      markers: MapMarkerSpec[];
    };

const TILE_SIZE = 256;
const CLUSTER_RADIUS_PX = 68;
/** Below or at this zoom level, even a single issue renders as a numbered area circle */
export const AREA_SUMMARY_ZOOM_THRESHOLD = 11.5;
/** At or above this zoom level, nearby distinct pins expand to individual markers */
export const EXPAND_PINS_ZOOM_THRESHOLD = 15;

function latLngToWorldPx(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/**
 * Groups markers into numbered circular area clusters when zoomed out:
 * - zoom <= 11.5: all area buckets render as numbered circular totals (including 1)
 * - 11.5 < zoom < 15: 2+ nearby pins within 68px merge into a numbered circle
 * - zoom >= 15: pins render individually (only identical/overlapping pins < 24px merge)
 */
export function clusterMapMarkers(
  markers: MapMarkerSpec[],
  zoom: number,
): ClusteredMapItem[] {
  if (markers.length === 0) return [];

  const radiusPx = zoom >= EXPAND_PINS_ZOOM_THRESHOLD ? 24 : CLUSTER_RADIUS_PX;
  const radiusSq = radiusPx * radiusPx;
  const forceCircleSummary = zoom <= AREA_SUMMARY_ZOOM_THRESHOLD;

  const projected = markers.map((marker) => ({
    marker,
    pt: latLngToWorldPx(marker.lat, marker.lng, zoom),
  }));

  const visited = new Uint8Array(projected.length);
  const result: ClusteredMapItem[] = [];

  for (let i = 0; i < projected.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;

    const seed = projected[i];
    const group: MapMarkerSpec[] = [seed.marker];
    let sumLat = seed.marker.lat;
    let sumLng = seed.marker.lng;

    for (let j = i + 1; j < projected.length; j++) {
      if (visited[j]) continue;
      const dx = projected[j].pt.x - seed.pt.x;
      const dy = projected[j].pt.y - seed.pt.y;
      if (dx * dx + dy * dy <= radiusSq) {
        visited[j] = 1;
        group.push(projected[j].marker);
        sumLat += projected[j].marker.lat;
        sumLng += projected[j].marker.lng;
      }
    }

    if (group.length > 1 || forceCircleSummary) {
      const count = group.length;
      const allResolved = group.every((m) => m.resolved === true);
      result.push({
        kind: 'cluster',
        id: `cluster-${group.map((m) => m.id).sort().join('_')}`,
        lat: sumLat / count,
        lng: sumLng / count,
        count,
        allResolved,
        markers: group,
      });
    } else {
      result.push({
        kind: 'pin',
        marker: seed.marker,
      });
    }
  }

  return result;
}

export function formatClusterCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/**
 * Generates a crisp, HiDPI SVG data URI for circular numbered area badges
 * with WCAG AA/AAA contrast in both Light and Dark color schemes.
 */
export function buildClusterSvgDataUri(
  count: number,
  allResolved: boolean,
  darkMode = false,
): {
  url: string;
  size: number;
} {
  const label = formatClusterCount(count);
  const coreRadius = count >= 100 ? 24 : count >= 10 ? 21 : 18;
  const haloRadius = coreRadius + 7;
  const size = haloRadius * 2 + 4;
  const cx = size / 2;
  const fill = allResolved
    ? darkMode
      ? '#7fd9a3'
      : '#1b6d3b'
    : darkMode
      ? '#82d3de'
      : '#006874';
  const textColor = allResolved
    ? darkMode
      ? '#003919'
      : '#ffffff'
    : darkMode
      ? '#00363d'
      : '#ffffff';
  const strokeColor = darkMode ? '#111819' : '#ffffff';
  const fontSize = count >= 100 ? 12 : count >= 10 ? 13.5 : 14.5;

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<circle cx="${cx}" cy="${cx}" r="${haloRadius}" fill="${fill}" fill-opacity="0.24"/>`,
    `<circle cx="${cx}" cy="${cx}" r="${coreRadius}" fill="${fill}" stroke="${strokeColor}" stroke-width="2.5"/>`,
    `<text x="${cx}" y="${cx}" text-anchor="middle" dominant-baseline="central" fill="${textColor}" font-family="Inter,system-ui,sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>`,
    `</svg>`,
  ].join('');

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    size,
  };
}
