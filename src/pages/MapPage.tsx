import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, Crosshair, Layers, MapPin } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { CivicMapView, type MapMarkerSpec } from '../components/CivicMapView';
import { formatEventTime } from '../lib/utils';
import { STATUS_LABELS } from '../types/models';

export function MapPage() {
  const { issues } = useData();
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [satellite, setSatellite] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('ticket'));

  const controlsRef = useRef<{ panTo: (lat: number, lng: number, zoom?: number) => void } | null>(
    null,
  );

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

  const initialView = useMemo(() => {
    const paramLat = Number(searchParams.get('lat'));
    const paramLng = Number(searchParams.get('lng'));
    const hasParam = Number.isFinite(paramLat) && Number.isFinite(paramLng) && paramLat !== 0;
    if (hasParam) return { center: { lat: paramLat, lng: paramLng }, zoom: 16 };
    if (issues.length > 0) return { center: { lat: issues[0].latitude, lng: issues[0].longitude }, zoom: 13 };
    return { center: { lat: 13.0827, lng: 80.2707 }, zoom: 13 };
  }, []);

  const markers = useMemo<MapMarkerSpec[]>(
    () =>
      filteredIssues.map((issue) => ({
        id: issue.ticketId,
        lat: issue.latitude,
        lng: issue.longitude,
        title: `#${issue.ticketId} — ${issue.title}`,
        color: issue.status === 'Resolved' ? '#1b6d3b' : '#006874',
        selected: issue.ticketId === selectedId,
      })),
    [filteredIssues, selectedId],
  );

  const centeredOnceRef = useRef(false);
  useEffect(() => {
    if (centeredOnceRef.current || issues.length === 0 || !controlsRef.current) return;
    if (searchParams.get('lat')) {
      centeredOnceRef.current = true;
      return;
    }
    controlsRef.current.panTo(issues[0].latitude, issues[0].longitude, 13);
    centeredOnceRef.current = true;
  }, [issues, searchParams]);

  const handleMarkerClick = useCallback(
    (id: string) => {
      setSelectedId(id);
      const hit = filteredIssues.find((i) => i.ticketId === id);
      if (hit) controlsRef.current?.panTo(hit.latitude, hit.longitude, 15);
    },
    [filteredIssues],
  );

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => controlsRef.current?.panTo(pos.coords.latitude, pos.coords.longitude, 16),
      () => {},
    );
  };

  return (
    <div className="fixed inset-x-0 top-0 bottom-16 md:relative md:inset-auto md:h-dvh md:w-full overflow-hidden">
      <CivicMapView
        center={initialView.center}
        zoom={initialView.zoom}
        satellite={satellite}
        markers={markers}
        onMarkerClick={handleMarkerClick}
        onMapClick={() => setSelectedId(null)}
        onReady={(c) => {
          controlsRef.current = c;
          if (!centeredOnceRef.current && issues.length > 0 && !searchParams.get('lat')) {
            c.panTo(issues[0].latitude, issues[0].longitude, 13);
            centeredOnceRef.current = true;
          }
        }}
      />

      {/* Top Filter Chips & Satellite Toggle */}
      <div className="absolute top-3 inset-x-3 z-[400] flex items-center justify-between gap-2 pointer-events-none">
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
        className={`absolute right-4 z-[400] inline-flex h-11 w-11 items-center justify-center rounded-full shadow-md transition-all cursor-pointer ${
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
        <div className="absolute bottom-3.5 inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[400]">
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
