/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from 'react';
import { isResolvedDarkScheme, loadGoogleMaps, onGoogleMapsAuthFailure } from '../lib/googleMaps';

export interface MapMarkerSpec {
  id: string;
  lat: number;
  lng: number;
  title?: string;
  color: string;
  selected?: boolean;
}

interface CivicMapViewProps {
  center: { lat: number; lng: number };
  zoom: number;
  satellite?: boolean;
  interactive?: boolean;
  markers?: MapMarkerSpec[];
  onMarkerClick?: (id: string) => void;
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
  markers = [],
  onMarkerClick,
  onMapClick,
  onReady,
  className = 'h-full w-full',
}: CivicMapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [useFallback, setUseFallback] = useState(false);

  const onMarkerClickRef = useRef(onMarkerClick);
  onMarkerClickRef.current = onMarkerClick;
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
          colorScheme: isResolvedDarkScheme() ? 'DARK' : 'LIGHT',
          mapTypeId: satellite ? 'hybrid' : 'roadmap',
        });

        if (interactive) {
          map.addListener('click', (e: any) => {
            if (e.latLng) onMapClickRef.current?.(e.latLng.lat(), e.latLng.lng());
          });
        }

        gMapRef.current = map;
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
  }, [useFallback, interactive]);

  // Google Maps satellite toggle
  useEffect(() => {
    if (!useFallback && gMapRef.current && gReady) {
      gMapRef.current.setMapTypeId(satellite ? 'hybrid' : 'roadmap');
    }
  }, [satellite, gReady, useFallback]);

  // Google Maps markers
  useEffect(() => {
    const map = gMapRef.current;
    const gmaps = window.google?.maps;
    if (useFallback || !map || !gmaps || !gReady) return;

    gMarkersRef.current.forEach((m) => m.setMap(null));
    gMarkersRef.current = [];

    for (const m of markers) {
      const marker = new gmaps.Marker({
        position: { lat: m.lat, lng: m.lng },
        map,
        title: m.title,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: m.selected ? 11 : 8.5,
          fillColor: m.color,
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: m.selected ? 3.5 : 2.5,
        },
        zIndex: m.selected ? 999 : 10,
      });
      if (interactive && onMarkerClickRef.current) {
        marker.addListener('click', () => onMarkerClickRef.current?.(m.id));
      }
      gMarkersRef.current.push(marker);
    }
  }, [markers, gReady, useFallback, interactive]);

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
      }

      const group = L.layerGroup().addTo(map);
      lMapRef.current = { map, L };
      lGroupRef.current = group;
      setLReady(true);
      onReadyRef.current?.({
        panTo: (lat, lng, z) => {
          map.flyTo([lat, lng], z ?? map.getZoom(), { duration: 0.45 });
        },
      });
    });

    return () => {
      cancelled = true;
      lMapRef.current?.map?.remove();
      lMapRef.current = null;
      lTileRef.current = null;
      lGroupRef.current = null;
      setLReady(false);
    };
  }, [useFallback, interactive]);

  // Leaflet fallback tiles
  useEffect(() => {
    if (!useFallback || !lReady || !lMapRef.current) return;
    const { map, L } = lMapRef.current;
    if (lTileRef.current) map.removeLayer(lTileRef.current);
    const url = satellite
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    lTileRef.current = L.tileLayer(url, { maxZoom: 19 }).addTo(map);
  }, [useFallback, lReady, satellite]);

  // Leaflet fallback markers
  useEffect(() => {
    if (!useFallback || !lReady || !lMapRef.current || !lGroupRef.current) return;
    const { L } = lMapRef.current;
    const group = lGroupRef.current;
    group.clearLayers();

    for (const m of markers) {
      const marker = L.circleMarker([m.lat, m.lng], {
        radius: m.selected ? 11 : 8.5,
        color: '#ffffff',
        weight: m.selected ? 3.5 : 2.5,
        fillColor: m.color,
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
  }, [useFallback, lReady, markers, interactive]);

  return (
    <div
      ref={containerRef}
      className={`${className} ${interactive ? '' : 'pointer-events-none'}`}
      style={{ backgroundColor: 'var(--surface-container)' }}
    />
  );
}
