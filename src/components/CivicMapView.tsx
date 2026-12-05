/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from 'react';
import { loadGoogleMaps, onGoogleMapsAuthFailure } from '../lib/googleMaps';
import {
  buildClusterSvgDataUri,
  clusterMapMarkers,
  formatClusterCount,
} from '../lib/mapCluster';
import { useResolvedDarkScheme } from '../lib/theme';

export interface MapMarkerSpec {
  id: string;
  lat: number;
  lng: number;
  title?: string;
  color: string;
  resolved?: boolean;
  selected?: boolean;
}

interface CivicMapViewProps {
  center: { lat: number; lng: number };
  zoom: number;
  satellite?: boolean;
  interactive?: boolean;
  enableClustering?: boolean;
  markers?: MapMarkerSpec[];
  onMarkerClick?: (id: string) => void;
  onClusterSelect?: (ids: string[]) => void;
  onMapClick?: (lat: number, lng: number) => void;
  onReady?: (controls: { panTo: (lat: number, lng: number, zoom?: number) => void }) => void;
  className?: string;
}

/**
 * Renders Google Maps JS API by default. If the project hasn't enabled
 * Maps JavaScript API yet (`gm_authFailure`), cleanly falls back to lazy-loaded
 * Leaflet tiles so the map stays 100% usable with zero broken error overlays.
 */
export function CivicMapView({
  center,
  zoom,
  satellite = false,
  interactive = true,
  enableClustering = false,
  markers = [],
  onMarkerClick,
  onClusterSelect,
  onMapClick,
  onReady,
  className = 'h-full w-full',
}: CivicMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [useFallback, setUseFallback] = useState(false);
  const [liveZoom, setLiveZoom] = useState(zoom);
  const isDark = useResolvedDarkScheme();

  const onMarkerClickRef = useRef(onMarkerClick);
  onMarkerClickRef.current = onMarkerClick;
  const onClusterSelectRef = useRef(onClusterSelect);
  onClusterSelectRef.current = onClusterSelect;
  const onMapClickRef = useRef(onMapClick);
  onMapClickRef.current = onMapClick;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  // Refs for Google Maps mode
  const gMapRef = useRef<any>(null);
  const gMarkersRef = useRef<any[]>([]);
  const [gReady, setGReady] = useState(false);

  // Refs for Leaflet fallback mode
  const lMapRef = useRef<any>(null);
  const lTileRef = useRef<any>(null);
  const lGroupRef = useRef<any>(null);
  const [lReady, setLReady] = useState(false);

  // Quantize zoom to 0.5 steps so panning stays effortless and smooth
  const zoomBucket = Math.round(liveZoom * 2) / 2;

  const renderedItems = useMemo(() => {
    if (!enableClustering) {
      return markers.map((marker) => ({ kind: 'pin' as const, marker }));
    }
    return clusterMapMarkers(markers, zoomBucket);
  }, [markers, enableClustering, zoomBucket]);

  // 1. Try Google Maps JS API first
  useEffect(() => {
    if (useFallback) return;
    let cancelled = false;
    const unsubFail = onGoogleMapsAuthFailure(() => {
      if (!cancelled) setUseFallback(true);
    });

    loadGoogleMaps()
      .then((gmaps) => {
        if (cancelled || !containerRef.current) return;
        const map = new gmaps.Map(containerRef.current, {
          center,
          zoom,
          disableDefaultUI: true,
          clickableIcons: false,
          gestureHandling: interactive ? 'greedy' : 'none',
          colorScheme: isDark ? 'DARK' : 'LIGHT',
          mapTypeId: satellite ? 'hybrid' : 'roadmap',
        });

        if (interactive) {
          map.addListener('click', (e: any) => {
            if (e.latLng) onMapClickRef.current?.(e.latLng.lat(), e.latLng.lng());
          });
          map.addListener('zoom_changed', () => {
            const nextZ = map.getZoom();
            if (typeof nextZ === 'number') setLiveZoom(nextZ);
          });
        }

        gMapRef.current = map;
        setLiveZoom(map.getZoom() ?? zoom);
        setGReady(true);
        onReadyRef.current?.({
          panTo: (lat, lng, z) => {
            map.panTo({ lat, lng });
            if (z != null) map.setZoom(z);
          },
        });
      })
      .catch(() => {
        if (!cancelled) setUseFallback(true);
      });

    return () => {
      cancelled = true;
      unsubFail();
      gMarkersRef.current.forEach((m) => m.setMap(null));
      gMarkersRef.current = [];
      gMapRef.current = null;
      setGReady(false);
    };
  }, [useFallback, interactive, isDark]);

  // Google Maps satellite toggle
  useEffect(() => {
    if (!useFallback && gMapRef.current && gReady) {
      gMapRef.current.setMapTypeId(satellite ? 'hybrid' : 'roadmap');
    }
  }, [satellite, gReady, useFallback]);

  // Google Maps markers & zoom-out area cluster circles
  useEffect(() => {
    const map = gMapRef.current;
    const gmaps = window.google?.maps;
    if (useFallback || !map || !gmaps || !gReady) return;

    gMarkersRef.current.forEach((m) => m.setMap(null));
    gMarkersRef.current = [];

    const pinStroke = isDark ? '#111819' : '#ffffff';

    for (const item of renderedItems) {
      if (item.kind === 'cluster') {
        const { url, size } = buildClusterSvgDataUri(item.count, item.allResolved, isDark);
        const marker = new gmaps.Marker({
          position: { lat: item.lat, lng: item.lng },
          map,
          title: `${item.count} ${item.count === 1 ? 'issue' : 'issues'} in this area`,
          icon: {
            url,
            scaledSize: new gmaps.Size(size, size),
            anchor: new gmaps.Point(size / 2, size / 2),
          },
          zIndex: 500 + Math.min(item.count, 400),
        });

        if (interactive) {
          marker.addListener('click', () => {
            if (item.markers.length === 1) {
              const only = item.markers[0];
              map.panTo({ lat: only.lat, lng: only.lng });
              map.setZoom(15);
              onMarkerClickRef.current?.(only.id);
              return;
            }
            const bounds = new gmaps.LatLngBounds();
            item.markers.forEach((pt) => bounds.extend({ lat: pt.lat, lng: pt.lng }));
            const ne = bounds.getNorthEast();
            const sw = bounds.getSouthWest();
            const isSameSpot =
              Math.abs(ne.lat() - sw.lat()) < 0.00015 && Math.abs(ne.lng() - sw.lng()) < 0.00015;
            const currentZ = map.getZoom() ?? 13;
            if (isSameSpot || currentZ >= 17) {
              map.panTo({ lat: item.lat, lng: item.lng });
              if (currentZ < 16) map.setZoom(16);
              onClusterSelectRef.current?.(item.markers.map((pt) => pt.id));
            } else {
              map.fitBounds(bounds, 72);
            }
          });
        }
        gMarkersRef.current.push(marker);
        continue;
      }

      const m = item.marker;
      const pinFill = m.resolved
        ? isDark
          ? '#7fd9a3'
          : '#1b6d3b'
        : isDark
          ? '#82d3de'
          : m.color || '#006874';
      const marker = new gmaps.Marker({
        position: { lat: m.lat, lng: m.lng },
        map,
        title: m.title,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: m.selected ? 11 : 8.5,
          fillColor: pinFill,
          fillOpacity: 1,
          strokeColor: pinStroke,
          strokeWeight: m.selected ? 3.5 : 2.5,
        },
        zIndex: m.selected ? 999 : 10,
      });
      if (interactive && onMarkerClickRef.current) {
        marker.addListener('click', () => onMarkerClickRef.current?.(m.id));
      }
      gMarkersRef.current.push(marker);
    }
  }, [renderedItems, gReady, useFallback, interactive, isDark]);

  // 2. Clean lazy-loaded Leaflet fallback if Google Maps JS API isn't activated yet
  useEffect(() => {
    if (!useFallback) return;
    let cancelled = false;

    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([leafletMod]) => {
      if (cancelled || !containerRef.current) return;
      const L = leafletMod.default;
      containerRef.current.innerHTML = '';

      const map = L.map(containerRef.current, {
        center: [center.lat, center.lng],
        zoom,
        zoomControl: false,
        attributionControl: interactive,
        dragging: interactive,
        scrollWheelZoom: interactive,
        doubleClickZoom: interactive,
        touchZoom: interactive,
      });

      if (interactive) {
        map.on('click', (e: any) => {
          onMapClickRef.current?.(e.latlng.lat, e.latlng.lng);
        });
        map.on('zoomend', () => {
          setLiveZoom(map.getZoom());
        });
      }

      const group = L.layerGroup().addTo(map);
      lMapRef.current = { map, L };
      lGroupRef.current = group;
      setLiveZoom(map.getZoom());
      setLReady(true);
      onReadyRef.current?.({
        panTo: (lat, lng, z) => {
          map.flyTo([lat, lng], z ?? map.getZoom(), { duration: 0.45 });
        },
      });
    });

    const el = containerRef.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        lMapRef.current?.map?.invalidateSize();
      });
      observer.observe(el);
    }

    return () => {
      cancelled = true;
      observer?.disconnect();
      lMapRef.current?.map?.remove();
      lMapRef.current = null;
      lTileRef.current = null;
      lGroupRef.current = null;
      setLReady(false);
    };
  }, [useFallback, interactive]);

  // Leaflet fallback tiles (adapt cleanly to Dark / Light / Satellite)
  useEffect(() => {
    if (!useFallback || !lReady || !lMapRef.current) return;
    const { map, L } = lMapRef.current;
    if (lTileRef.current) map.removeLayer(lTileRef.current);
    const url = satellite
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : isDark
        ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    lTileRef.current = L.tileLayer(url, { maxZoom: 19 }).addTo(map);
  }, [useFallback, lReady, satellite, isDark]);

  // Leaflet fallback markers & clusters
  useEffect(() => {
    if (!useFallback || !lReady || !lMapRef.current || !lGroupRef.current) return;
    const { map, L } = lMapRef.current;
    const group = lGroupRef.current;
    group.clearLayers();
    const pinStroke = isDark ? '#111819' : '#ffffff';

    for (const item of renderedItems) {
      if (item.kind === 'cluster') {
        const size = item.count >= 100 ? 54 : item.count >= 10 ? 48 : 42;
        const fill = item.allResolved
          ? isDark
            ? '#7fd9a3'
            : '#1b6d3b'
          : isDark
            ? '#82d3de'
            : '#006874';
        const textColor = item.allResolved
          ? isDark
            ? '#003919'
            : '#ffffff'
          : isDark
            ? '#00363d'
            : '#ffffff';
        const label = formatClusterCount(item.count);
        const icon = L.divIcon({
          className: '',
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};color:${textColor};border:2.5px solid ${pinStroke};box-shadow:0 0 0 6px ${fill}38;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;font-family:Inter,system-ui,sans-serif;">${label}</div>`,
        });
        const marker = L.marker([item.lat, item.lng], { icon });
        if (interactive) {
          marker.on('click', (e: any) => {
            L.DomEvent.stopPropagation(e);
            if (item.markers.length === 1) {
              const only = item.markers[0];
              map.flyTo([only.lat, only.lng], 15, { duration: 0.45 });
              onMarkerClickRef.current?.(only.id);
              return;
            }
            const bounds = L.latLngBounds(item.markers.map((pt) => [pt.lat, pt.lng]));
            const ne = bounds.getNorthEast();
            const sw = bounds.getSouthWest();
            const isSameSpot =
              Math.abs(ne.lat - sw.lat) < 0.00015 && Math.abs(ne.lng - sw.lng) < 0.00015;
            if (isSameSpot || map.getZoom() >= 17) {
              map.flyTo([item.lat, item.lng], Math.max(map.getZoom(), 16), { duration: 0.35 });
              onClusterSelectRef.current?.(item.markers.map((pt) => pt.id));
            } else {
              map.fitBounds(bounds.pad(0.25), { maxZoom: 16 });
            }
          });
        }
        marker.addTo(group);
        continue;
      }

      const m = item.marker;
      const pinFill = m.resolved
        ? isDark
          ? '#7fd9a3'
          : '#1b6d3b'
        : isDark
          ? '#82d3de'
          : m.color || '#006874';
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: m.selected ? 11 : 8.5,
        color: pinStroke,
        weight: m.selected ? 3.5 : 2.5,
        fillColor: pinFill,
        fillOpacity: 1,
      });
      if (interactive && onMarkerClickRef.current) {
        marker.on('click', (e: any) => {
          L.DomEvent.stopPropagation(e);
          onMarkerClickRef.current?.(m.id);
        });
      }
      marker.addTo(group);
    }
  }, [useFallback, lReady, renderedItems, interactive, isDark]);

  return (
    <div
      ref={containerRef}
      className={`${className} ${interactive ? '' : 'pointer-events-none'}`}
      style={{ backgroundColor: 'var(--surface-container)' }}
    />
  );
}
