import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { CivicMapView, type MapMarkerSpec } from '../components/CivicMapView';
import { formatEventTime } from '../lib/utils';
import { STATUS_LABELS } from '../types/models';

export function MapPage() {
  const { issues } = useData();
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [searchText, setSearchText] = useState('');
  const [satellite, setSatellite] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('ticket'));

  const controlsRef = useRef<{ panTo: (lat: number, lng: number, zoom?: number) => void } | null>(
    null,
  );

  const filteredIssues = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return issues.filter((issue) => {
      if (filter === 'active' && issue.status === 'Resolved') return false;
      if (filter === 'resolved' && issue.status !== 'Resolved') return false;
      if (!q) return true;
      return (
        issue.title.toLowerCase().includes(q) ||
        issue.locationName.toLowerCase().includes(q) ||
        issue.ticketId.toLowerCase().includes(q) ||
        issue.category.toLowerCase().includes(q)
      );
    });
  }, [issues, filter, searchText]);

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

  const handleSelectIssue = useCallback(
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

  const filterChips = [
    { id: 'all', label: `All (${issues.length})` },
    { id: 'active', label: `Active (${activeCount})`, dot: 'var(--error)' },
    { id: 'resolved', label: `Resolved (${resolvedCount})`, dot: 'var(--positive)' },
  ] as const;

  return (
    <div className="mobile-map-frame flex overflow-hidden">
      {/* Desktop Adaptive Side List Panel (>= 1024px) */}
      {panelOpen && (
        <aside
          aria-label="Map issue explorer"
          className="hidden lg:flex lg:flex-col w-[340px] xl:w-[376px] shrink-0 h-full"
          style={{
            backgroundColor: 'var(--surface)',
            borderInlineEnd: '1px solid var(--outline-variant)',
          }}
        >
          <div
            className="p-4 space-y-3"
            style={{ borderBottom: '1px solid var(--outline-variant)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p
                  className="text-[11px] font-semibold uppercase tracking-widest"
                  style={{ color: 'var(--primary)' }}
                >
                  Civic Map
                </p>
                <h1 className="text-lg font-bold tracking-tight">Nearby Reports</h1>
              </div>

              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="Collapse issue list"
                title="Full-screen map"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  color: 'var(--on-surface-variant)',
                }}
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div
              className="flex items-center gap-2 rounded-full px-3.5 h-10"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--on-surface-variant)' }} aria-hidden="true" />
              <label htmlFor="map-side-search" className="visually-hidden">
                Filter map issues
              </label>
              <input
                id="map-side-search"
                type="search"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search title, area, #IG-…"
                className="w-full bg-transparent outline-none text-xs"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label="Clear filter"
                  className="p-0.5 cursor-pointer"
                  style={{ color: 'var(--on-surface-variant)' }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="chip-row">
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(chip.id)}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? 'var(--primary)' : 'var(--surface-low)',
                      color: active ? 'var(--on-primary)' : 'var(--on-surface)',
                      border: `1px solid ${active ? 'var(--primary)' : 'var(--outline-variant)'}`,
                    }}
                  >
                    {'dot' in chip && (
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: active ? 'var(--on-primary)' : chip.dot }}
                        aria-hidden="true"
                      />
                    )}
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="scroll-pane flex-1 p-3 space-y-2">
            {filteredIssues.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-1">
                <p className="text-sm font-semibold">No matching issues</p>
                <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                  Try switching filters or clearing the search box.
                </p>
              </div>
            ) : (
              filteredIssues.map((issue) => {
                const isSelected = issue.ticketId === selectedId;
                const isResolved = issue.status === 'Resolved';
                return (
                  <div
                    key={issue.ticketId}
                    className="rounded-2xl p-2.5 transition-colors"
                    style={{
                      backgroundColor: isSelected ? 'var(--secondary-container)' : 'var(--surface-low)',
                      border: `1px solid ${isSelected ? 'var(--primary)' : 'var(--outline-variant)'}`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectIssue(issue.ticketId)}
                      className="w-full flex items-center gap-3 text-start cursor-pointer"
                    >
                      <div
                        className="h-14 w-14 rounded-xl overflow-hidden shrink-0"
                        style={{ backgroundColor: 'var(--surface-high)' }}
                      >
                        {issue.photoUri ? (
                          <img
                            src={issue.photoUri}
                            alt={issue.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-[10px]">
                            No photo
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium">
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)' }}
                          />
                          <span className="truncate" style={{ color: 'var(--on-surface-variant)' }}>
                            {STATUS_LABELS[issue.status]} · {issue.category}
                          </span>
                        </div>
                        <p className="text-sm font-semibold truncate">{issue.title}</p>
                        <p
                          className="flex items-center gap-1 text-xs truncate"
                          style={{ color: 'var(--on-surface-variant)' }}
                        >
                          <MapPin className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                          <span className="truncate">{issue.locationName || 'Pinned location'}</span>
                        </p>
                      </div>
                    </button>

                    {isSelected && (
                      <div className="pt-2 mt-2 flex items-center justify-between text-xs" style={{ borderTop: '1px solid var(--outline-variant)' }}>
                        <span style={{ color: 'var(--on-surface-variant)' }}>
                          #{issue.ticketId} · {formatEventTime(issue.createdAt)}
                        </span>
                        <Link
                          to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                          className="inline-flex items-center gap-1 font-semibold hover:underline"
                          style={{ color: 'var(--primary)' }}
                        >
                          Details
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Interactive Map Canvas */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden">
        <CivicMapView
          center={initialView.center}
          zoom={initialView.zoom}
          satellite={satellite}
          markers={markers}
          onMarkerClick={handleSelectIssue}
          onMapClick={() => setSelectedId(null)}
          onReady={(c) => {
            controlsRef.current = c;
            if (!centeredOnceRef.current && issues.length > 0 && !searchParams.get('lat')) {
              c.panTo(issues[0].latitude, issues[0].longitude, 13);
              centeredOnceRef.current = true;
            }
          }}
        />

        {/* Top Floating Controls */}
        <div className="absolute top-3 inset-x-3 z-[400] flex items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-1.5 overflow-x-auto pointer-events-auto">
            {/* Desktop Re-open Panel Pill */}
            {!panelOpen && (
              <button
                type="button"
                onClick={() => setPanelOpen(true)}
                aria-label="Show issue list"
                className="hidden lg:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-sm backdrop-blur-md cursor-pointer"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--surface) 94%, transparent)',
                  color: 'var(--on-surface)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                List ({filteredIssues.length})
              </button>
            )}

            {/* Floating Filter Chips (Mobile/Tablet, or Desktop when side panel is collapsed) */}
            <div className={`flex items-center gap-1.5 ${panelOpen ? 'lg:hidden' : ''}`}>
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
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
                        aria-hidden="true"
                      />
                    )}
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSatellite((s) => !s)}
            aria-pressed={satellite}
            aria-label="Toggle satellite view"
            title={satellite ? 'Switch to street map' : 'Switch to satellite map'}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-sm backdrop-blur-md pointer-events-auto cursor-pointer"
            style={{
              backgroundColor: satellite
                ? 'var(--primary-container)'
                : 'color-mix(in srgb, var(--surface) 94%, transparent)',
              color: satellite ? 'var(--on-primary-container)' : 'var(--on-surface)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* My Location FAB */}
        <button
          type="button"
          onClick={handleLocateMe}
          aria-label="Center on my location"
          className={`absolute right-4 z-[400] inline-flex h-11 w-11 items-center justify-center rounded-full shadow-md transition-all cursor-pointer ${
            selectedIssue ? 'bottom-36' : 'bottom-7'
          }`}
          style={{
            backgroundColor: 'var(--surface)',
            color: 'var(--primary)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <Crosshair className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Compact Horizontal Preview Card (lifted clear of Google attribution strip) */}
        {selectedIssue && (
          <div className="absolute bottom-7 inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[400]">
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
                  <MapPin className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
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
                aria-hidden="true"
              />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
