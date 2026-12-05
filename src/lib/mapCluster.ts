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
 * Generates a crisp, HiDPI SVG data URI for bottom-anchored teardrop cluster pins
 * with WCAG AA/AAA contrast in both Light and Dark color schemes.
 * Anchoring at the bottom tip keeps cluster counts cleanly above map coordinates and user dots.
 */
export function buildClusterSvgDataUri(
  count: number,
  allResolved: boolean,
  darkMode = false,
): {
  url: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
} {
  const label = formatClusterCount(count);
  const r = count >= 100 ? 21 : count >= 10 ? 19 : 17;
  const pointerExtend = 10;
  const pad = 4;
  const width = Math.ceil((r + pad) * 2);
  const cx = width / 2;
  const cy = pad + r;
  const d = r + pointerExtend;
  const tipY = cy + d;
  const height = Math.ceil(tipY + 4);

  // Smooth C1 tangent points where the two pointer legs meet the circular head
  const beta = Math.acos(r / d);
  const leftX = (cx - r * Math.sin(beta)).toFixed(2);
  const rightX = (cx + r * Math.sin(beta)).toFixed(2);
  const tangentY = (cy + r * Math.cos(beta)).toFixed(2);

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
  const fontSize = count >= 100 ? 11.5 : count >= 10 ? 13 : 14;

  const pinPath = `M ${leftX} ${tangentY} A ${r} ${r} 0 1 1 ${rightX} ${tangentY} L ${cx.toFixed(2)} ${tipY.toFixed(2)} Z`;

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<ellipse cx="${cx}" cy="${(tipY + 1.5).toFixed(2)}" rx="5.5" ry="2" fill="rgba(0,0,0,0.22)"/>`,
    `<path d="${pinPath}" fill="${fill}" stroke="${strokeColor}" stroke-width="2.4" stroke-linejoin="round"/>`,
    `<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" fill="${textColor}" font-family="Inter,system-ui,sans-serif" font-size="${fontSize}" font-weight="700">${label}</text>`,
    `</svg>`,
  ].join('');

  return {
    url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
    width,
    height,
    anchorX: cx,
    anchorY: tipY + 1,
  };
}
