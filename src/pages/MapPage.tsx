/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, Crosshair, Layers, MapPin } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { isResolvedDarkScheme, loadGoogleMaps, onGoogleMapsAuthFailure } from '../lib/googleMaps';
import { formatEventTime } from '../lib/utils';
import { STATUS_LABELS } from '../types/models';

export function MapPage() {
  const { issues } = useData();
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [satellite, setSatellite] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('ticket'));
  const [mapError, setMapError] = useState<string | null>(null);
  const [mapsReady, setMapsReady] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);

  const filteredIssues = useMemo(() => {
    return issues.filter((issue) => {
      if (filter === 'active') return issue.status !== 'Resolved';
      if (filter === 'resolved') return issue.status === 'Resolved';
      return true;
    });
  }, [issues, filter]);

  const activeCount = useMemo(() => issues.filter((i) => i.status !== 'Resolved').length, [issues]);
  const resolvedCount = useMemo(() => issues.filter((i) => i.status === 'Resolved').length, [issues]);

  const selectedIssue = useMemo(
    () => filteredIssues.find((i) => i.ticketId === selectedId) || null,
    [filteredIssues, selectedId],
  );

  // Initialize Google Maps once
  useEffect(() => {
    let cancelled = false;
    const unsubAuthFail = onGoogleMapsAuthFailure(() => {
      setMapError(
        'Google Maps key rejected for this web origin. Add http://localhost:5173/* (and your Hosting URL) under HTTP referrers in Google Cloud Console.',
      );
    });

    loadGoogleMaps()
      .then((gmaps) => {
        if (cancelled || !mapContainerRef.current || mapRef.current) return;

        const paramLat = Number(searchParams.get('lat'));
        const paramLng = Number(searchParams.get('lng'));
        const hasParamCoords =
          Number.isFinite(paramLat) && Number.isFinite(paramLng) && paramLat !== 0;

        const center = hasParamCoords
          ? { lat: paramLat, lng: paramLng }
          : issues.length > 0
            ? { lat: issues[0].latitude, lng: issues[0].longitude }
            : { lat: 13.0827, lng: 80.2707 };

        const map = new gmaps.Map(mapContainerRef.current, {
          center,
          zoom: hasParamCoords ? 16 : 13,
          disableDefaultUI: true,
          clickableIcons: false,
          colorScheme: isResolvedDarkScheme() ? 'DARK' : 'LIGHT',
          mapTypeId: 'roadmap',
        });

        map.addListener('click', () => setSelectedId(null));
        mapRef.current = map;
        setMapsReady(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setMapError(err instanceof Error ? err.message : 'Failed to load Google Maps.');
        }
      });

    return () => {
      cancelled = true;
      unsubAuthFail();
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];
      mapRef.current = null;
    };
  }, []);

  // Toggle roadmap vs hybrid satellite
  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.setMapTypeId(satellite ? 'hybrid' : 'roadmap');
  }, [satellite, mapsReady]);

  // Update Google Maps markers
  useEffect(() => {
    const map = mapRef.current;
    const gmaps = window.google?.maps;
    if (!map || !gmaps || !mapsReady) return;

    markersRef.current.forEach((m) => m.setMap(null));
    markersRef.current = [];

    for (const issue of filteredIssues) {
      const isResolved = issue.status === 'Resolved';
      const isSelected = issue.ticketId === selectedId;

      const marker = new gmaps.Marker({
        position: { lat: issue.latitude, lng: issue.longitude },
        map,
        title: `#${issue.ticketId} — ${issue.title}`,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: isSelected ? 11 : 8.5,
          fillColor: isResolved ? '#1b6d3b' : '#006874',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: isSelected ? 3.5 : 2.5,
        },
        zIndex: isSelected ? 999 : 10,
      });

      marker.addListener('click', () => {
        setSelectedId(issue.ticketId);
        map.panTo({ lat: issue.latitude, lng: issue.longitude });
        if ((map.getZoom() || 13) < 15) {
          map.setZoom(15);
        }
      });

      markersRef.current.push(marker);
    }
  }, [filteredIssues, selectedId, mapsReady]);

  // Center on first loaded issue if started at default fallback
  const centeredOnceRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapsReady || centeredOnceRef.current || issues.length === 0) return;
    if (searchParams.get('lat')) {
      centeredOnceRef.current = true;
      return;
    }
    map.setCenter({ lat: issues[0].latitude, lng: issues[0].longitude });
    centeredOnceRef.current = true;
  }, [issues, mapsReady, searchParams]);

  const handleLocateMe = () => {
    const map = mapRef.current;
    if (!map || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        map.panTo({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        map.setZoom(16);
      },
      () => {},
    );
  };

  return (
    <div className="fixed inset-x-0 top-0 bottom-16 md:static md:h-dvh md:w-full overflow-hidden">
      <div ref={mapContainerRef} className="h-full w-full" />

      {mapError && (
        <div className="absolute inset-x-4 top-16 z-20 max-w-lg mx-auto">
          <div
            role="alert"
            className="rounded-2xl p-4 text-xs shadow-lg"
            style={{
              backgroundColor: 'var(--error-container)',
              color: 'var(--on-error-container)',
            }}
          >
            {mapError}
          </div>
        </div>
      )}

      {/* Top Filter Chips & Satellite Toggle */}
      <div className="absolute top-3 inset-x-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
        <div className="flex items-center gap-1.5 overflow-x-auto pointer-events-auto">
          {(
            [
              { id: 'all', label: `All (${issues.length})` },
              { id: 'active', label: `Active (${activeCount})`, dot: 'var(--error)' },
              { id: 'resolved', label: `Resolved (${resolvedCount})`, dot: 'var(--positive)' },
            ] as const
          ).map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFilter(chip.id)}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-sm backdrop-blur-md transition-colors whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: active
                    ? 'var(--primary)'
                    : 'color-mix(in srgb, var(--surface) 92%, transparent)',
                  color: active ? 'var(--on-primary)' : 'var(--on-surface)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                {'dot' in chip && (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: active ? 'var(--on-primary)' : chip.dot }}
                  />
                )}
                {chip.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setSatellite((s) => !s)}
          aria-pressed={satellite}
          aria-label="Toggle satellite view"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm backdrop-blur-md pointer-events-auto cursor-pointer"
          style={{
            backgroundColor: satellite
              ? 'var(--primary-container)'
              : 'color-mix(in srgb, var(--surface) 94%, transparent)',
            color: satellite ? 'var(--on-primary-container)' : 'var(--on-surface)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <Layers className="h-4 w-4" />
        </button>
      </div>

      {/* My Location FAB */}
      <button
        type="button"
        onClick={handleLocateMe}
        aria-label="Center on my location"
        className={`absolute right-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full shadow-md transition-all cursor-pointer ${
          selectedIssue ? 'bottom-32' : 'bottom-5'
        }`}
        style={{
          backgroundColor: 'var(--surface)',
          color: 'var(--primary)',
          border: '1px solid var(--outline-variant)',
        }}
      >
        <Crosshair className="h-5 w-5" />
      </button>

      {/* Compact Horizontal Preview Card (matches Android MapSelectedIssueCard) */}
      {selectedIssue && (
        <div className="absolute bottom-3.5 inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-10">
          <Link
            to={`/issue/${encodeURIComponent(selectedIssue.ticketId)}`}
            className="flex items-center gap-3 rounded-[22px] p-3 shadow-lg transition-transform hover:scale-[1.01]"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <div
              className="h-[72px] w-[72px] rounded-[14px] overflow-hidden shrink-0"
              style={{ backgroundColor: 'var(--surface-high)' }}
            >
              {selectedIssue.photoUri ? (
                <img
                  src={selectedIssue.photoUri}
                  alt={selectedIssue.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div
                  className="h-full w-full flex items-center justify-center text-[10px]"
                  style={{ color: 'var(--on-surface-variant)' }}
                >
                  No photo
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium">
                <span
                  className="h-1.5 w-1.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      selectedIssue.status === 'Resolved' ? 'var(--positive)' : 'var(--primary)',
                  }}
                />
                <span className="truncate" style={{ color: 'var(--on-surface-variant)' }}>
                  {STATUS_LABELS[selectedIssue.status]} · {selectedIssue.category}
                </span>
              </div>

              <p className="text-[15px] font-semibold truncate">{selectedIssue.title}</p>

              <p
                className="flex items-center gap-1 text-xs truncate"
                style={{ color: 'var(--on-surface-variant)' }}
              >
                <MapPin className="h-3 w-3 shrink-0 opacity-75" />
                <span className="truncate">{selectedIssue.locationName || 'Pinned location'}</span>
              </p>

              <p
                className="text-[11px] truncate"
                style={{ color: 'var(--on-surface-variant)', opacity: 0.72 }}
              >
                #{selectedIssue.ticketId} · {formatEventTime(selectedIssue.createdAt)}
              </p>
            </div>

            <ChevronRight
              className="h-5 w-5 shrink-0"
              style={{ color: 'var(--on-surface-variant)', opacity: 0.65 }}
            />
          </Link>
        </div>
      )}
    </div>
  );
}
