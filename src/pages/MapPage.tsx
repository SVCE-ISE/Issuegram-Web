import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import { ChevronRight, Crosshair, Layers, MapPin } from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { formatEventTime } from '../lib/utils';
import { STATUS_LABELS } from '../types/models';

export function MapPage() {
  const { issues } = useData();
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [satellite, setSatellite] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('ticket'));

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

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

  // Initialize Leaflet map once
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const paramLat = Number(searchParams.get('lat'));
    const paramLng = Number(searchParams.get('lng'));
    const hasParamCoords = Number.isFinite(paramLat) && Number.isFinite(paramLng) && paramLat !== 0;

    const initialCenter: [number, number] = hasParamCoords
      ? [paramLat, paramLng]
      : issues.length > 0
        ? [issues[0].latitude, issues[0].longitude]
        : [13.0827, 80.2707];

    const map = L.map(el, {
      center: initialCenter,
      zoom: hasParamCoords ? 16 : 13,
      zoomControl: false,
    });

    map.on('click', () => setSelectedId(null));

    const markersGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Swap street / satellite tile layer cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const url = satellite
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution = satellite ? 'Tiles &copy; Esri' : '&copy; OpenStreetMap contributors';
    tileLayerRef.current = L.tileLayer(url, { maxZoom: 19, attribution }).addTo(map);
  }, [satellite]);

  // Render markers whenever filtered issues or selection changes
  useEffect(() => {
    const group = markersLayerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();

    for (const issue of filteredIssues) {
      const isResolved = issue.status === 'Resolved';
      const isSelected = issue.ticketId === selectedId;
      const marker = L.circleMarker([issue.latitude, issue.longitude], {
        radius: isSelected ? 11 : 8,
        color: '#ffffff',
        weight: isSelected ? 3.5 : 2.5,
        fillColor: isResolved ? '#1b6d3b' : '#a8330f',
        fillOpacity: 0.95,
      });

      marker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setSelectedId(issue.ticketId);
        map.flyTo([issue.latitude, issue.longitude], Math.max(map.getZoom(), 15), {
          duration: 0.45,
        });
      });

      marker.addTo(group);
    }
  }, [filteredIssues, selectedId]);

  // Center on first loaded issue if map started with default fallback
  const centeredOnceRef = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || centeredOnceRef.current || issues.length === 0) return;
    if (searchParams.get('lat')) {
      centeredOnceRef.current = true;
      return;
    }
    map.setView([issues[0].latitude, issues[0].longitude], 13);
    centeredOnceRef.current = true;
  }, [issues, searchParams]);

  const handleLocateMe = () => {
    const map = mapRef.current;
    if (!map || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        map.flyTo([pos.coords.latitude, pos.coords.longitude], 16, { duration: 0.6 });
      },
      () => {},
    );
  };

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div ref={mapContainerRef} className="h-full w-full" />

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
          aria-label="Toggle satellite layer"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full shadow-sm backdrop-blur-md pointer-events-auto cursor-pointer"
          style={{
            backgroundColor: satellite
              ? 'var(--primary-container)'
              : 'color-mix(in srgb, var(--surface) 92%, transparent)',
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

      {/* Compact Horizontal Preview Card (matches redesigned Android MapSelectedIssueCard) */}
      {selectedIssue && (
        <div className="absolute bottom-4 inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[400]">
          <Link
            to={`/issue/${encodeURIComponent(selectedIssue.ticketId)}`}
            className="flex items-center gap-3 rounded-3xl p-3 shadow-lg transition-transform hover:scale-[1.01]"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <div
              className="h-[72px] w-[72px] rounded-2xl overflow-hidden shrink-0"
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

              <p className="text-sm font-semibold truncate">{selectedIssue.title}</p>

              <p
                className="flex items-center gap-1 text-xs truncate"
                style={{ color: 'var(--on-surface-variant)' }}
              >
                <MapPin className="h-3 w-3 shrink-0" />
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
