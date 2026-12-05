import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  Crosshair,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { CivicMapView, type MapMarkerSpec } from '../components/CivicMapView';
import { STATUS_LABELS } from '../types/models';

export function MapPage() {
  const { issues } = useData();
  const [searchParams] = useSearchParams();
  const [filter, setFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [searchText, setSearchText] = useState('');
  const [satellite, setSatellite] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('ticket'));
  const [clusterIssueIds, setClusterIssueIds] = useState<string[] | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const controlsRef = useRef<{ panTo: (lat: number, lng: number, zoom?: number) => void } | null>(
    null,
  );

  useEffect(
    () => () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    },
    [],
  );

  const showLocationNotice = (msg: string) => {
    setLocationNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setLocationNotice(null), 4000);
  };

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

  const clusterIssues = useMemo(() => {
    if (!clusterIssueIds || clusterIssueIds.length === 0) return [];
    const byId = new Map(filteredIssues.map((i) => [i.ticketId, i]));
    return clusterIssueIds.map((id) => byId.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [filteredIssues, clusterIssueIds]);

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
        title: issue.title,
        color: issue.status === 'Resolved' ? '#1b6d3b' : '#006874',
        resolved: issue.status === 'Resolved',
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
      setClusterIssueIds(null);
      setSelectedId(id);
      const hit = filteredIssues.find((i) => i.ticketId === id);
      if (hit) controlsRef.current?.panTo(hit.latitude, hit.longitude, 15);
    },
    [filteredIssues],
  );

  const handleClusterSelect = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    if (ids.length === 1) {
      setClusterIssueIds(null);
      setSelectedId(ids[0]);
      return;
    }
    setSelectedId(null);
    setClusterIssueIds(ids);
  }, []);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      showLocationNotice('Location is not supported by this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationNotice(null);
        controlsRef.current?.panTo(pos.coords.latitude, pos.coords.longitude, 16);
      },
      () => {
        showLocationNotice('Location unavailable. Check browser permissions.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const filterChips = [
    { id: 'all', label: `All (${issues.length})` },
    { id: 'active', label: `Active (${activeCount})`, dot: 'var(--primary)' },
    { id: 'resolved', label: `Resolved (${resolvedCount})`, dot: 'var(--positive)' },
  ] as const;

  return (
    <div className="mobile-map-frame flex overflow-hidden">
      {/* Desktop Minimal Side List (>= 1024px) */}
      {panelOpen && (
        <aside
          aria-label="Map issues"
          className="hidden lg:flex lg:flex-col w-[320px] xl:w-[350px] shrink-0 h-full"
          style={{
            backgroundColor: 'var(--surface)',
            borderInlineEnd: '1px solid var(--outline-variant)',
          }}
        >
          <div
            className="p-3.5 space-y-2.5"
            style={{ borderBottom: '1px solid var(--outline-variant)' }}
          >
            <div className="flex items-center gap-2">
              <div
                className="flex-1 flex items-center gap-2 rounded-full px-3 h-9"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--on-surface-variant)' }} aria-hidden="true" />
                <label htmlFor="map-side-search" className="visually-hidden">
                  Search map
                </label>
                <input
                  id="map-side-search"
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Search…"
                  className="w-full bg-transparent outline-none text-xs"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText('')}
                    aria-label="Clear"
                    className="p-0.5 cursor-pointer"
                    style={{ color: 'var(--on-surface-variant)' }}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                aria-label="Hide list"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full cursor-pointer"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  color: 'var(--on-surface-variant)',
                }}
              >
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="chip-row">
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setFilter(chip.id);
                      setClusterIssueIds(null);
                    }}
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
              <p className="py-10 text-center text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                No reports
              </p>
            ) : (
              filteredIssues.map((issue) => {
                const isSelected = issue.ticketId === selectedId;
                const isResolved = issue.status === 'Resolved';
                return (
                  <div
                    key={issue.ticketId}
                    className="flex items-center gap-2.5 rounded-2xl p-2 transition-colors"
                    style={{
                      backgroundColor: isSelected ? 'var(--secondary-container)' : 'var(--surface-low)',
                      color: isSelected ? 'var(--on-secondary-container)' : 'var(--on-surface)',
                      border: `1px solid ${isSelected ? 'var(--primary)' : 'transparent'}`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectIssue(issue.ticketId)}
                      className="flex items-center gap-2.5 flex-1 min-w-0 text-start cursor-pointer"
                    >
                      <div
                        className="h-12 w-12 rounded-xl overflow-hidden shrink-0"
                        style={{ backgroundColor: 'var(--surface-high)' }}
                      >
                        {issue.photoUri ? (
                          <img
                            src={issue.photoUri}
                            alt={issue.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>

                      <div className="flex-1 min-w-0 space-y-0.5">
                        <p className="text-sm font-medium truncate">{issue.title}</p>
                        <p
                          className="flex items-center gap-1.5 text-xs truncate"
                          style={{ color: 'var(--on-surface-variant)' }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)' }}
                          />
                          <span className="truncate">{STATUS_LABELS[issue.status]}</span>
                        </p>
                      </div>
                    </button>

                    <Link
                      to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                      aria-label={`Open ${issue.title}`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                      style={{ color: 'var(--on-surface-variant)' }}
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Map Canvas */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden">
        <CivicMapView
          center={initialView.center}
          zoom={initialView.zoom}
          satellite={satellite}
          enableClustering
          markers={markers}
          onMarkerClick={handleSelectIssue}
          onClusterSelect={handleClusterSelect}
          onMapClick={() => {
            setSelectedId(null);
            setClusterIssueIds(null);
          }}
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
            {!panelOpen && (
              <button
                type="button"
                onClick={() => setPanelOpen(true)}
                aria-label="Show list"
                className="hidden lg:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-sm backdrop-blur-md cursor-pointer"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--surface) 94%, transparent)',
                  color: 'var(--on-surface)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                {filteredIssues.length}
              </button>
            )}

            <div className={`flex items-center gap-1.5 ${panelOpen ? 'lg:hidden' : ''}`}>
              {filterChips.map((chip) => {
                const active = filter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setFilter(chip.id);
                      setClusterIssueIds(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold shadow-sm backdrop-blur-md transition-colors whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: active
                        ? 'var(--primary)'
                        : 'color-mix(in srgb, var(--surface) 92%, transparent)',
                      color: active ? 'var(--on-primary)' : 'var(--on-surface)',
                      border: `1px solid ${active ? 'var(--primary)' : 'var(--outline-variant)'}`,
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

        {/* Location Notice Toast */}
        {locationNotice && (
          <div
            role="status"
            className="absolute top-16 left-1/2 -translate-x-1/2 z-[410] rounded-full px-4 py-2 text-xs font-medium shadow-md backdrop-blur-md whitespace-nowrap"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--surface) 95%, transparent)',
              color: 'var(--on-surface)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            {locationNotice}
          </div>
        )}

        {/* My Location FAB */}
        <button
          type="button"
          onClick={handleLocateMe}
          aria-label="Center on my location"
          className={`absolute right-4 z-[400] inline-flex h-11 w-11 items-center justify-center rounded-full shadow-md transition-all cursor-pointer ${
            clusterIssues.length > 0 ? 'bottom-64' : selectedIssue ? 'bottom-32' : 'bottom-7'
          }`}
          style={{
            backgroundColor: 'var(--surface)',
            color: 'var(--primary)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <Crosshair className="h-5 w-5" aria-hidden="true" />
        </button>

        {/* Multi-Issue Cluster Picker Card (for overlapping / same-spot issues) */}
        {clusterIssues.length > 0 && (
          <div className="absolute bottom-7 inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[400]">
            <div
              className="rounded-[22px] p-3 shadow-lg space-y-2"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <div className="flex items-center justify-between px-1">
                <p className="text-xs font-semibold">
                  {clusterIssues.length} reports at this location
                </p>
                <button
                  type="button"
                  onClick={() => setClusterIssueIds(null)}
                  aria-label="Close list"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full cursor-pointer"
                  style={{ color: 'var(--on-surface-variant)' }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="scroll-pane max-h-44 space-y-1.5 pe-0.5">
                {clusterIssues.map((item) => (
                  <Link
                    key={item.ticketId}
                    to={`/issue/${encodeURIComponent(item.ticketId)}`}
                    className="flex items-center gap-2.5 rounded-2xl p-2 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: 'var(--surface-container)' }}
                  >
                    <div
                      className="h-11 w-11 rounded-xl overflow-hidden shrink-0"
                      style={{ backgroundColor: 'var(--surface-high)' }}
                    >
                      {item.photoUri ? (
                        <img
                          src={item.photoUri}
                          alt={item.title}
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <p className="text-xs font-semibold truncate">{item.title}</p>
                      <p
                        className="flex items-center gap-1.5 text-[11px] truncate"
                        style={{ color: 'var(--on-surface-variant)' }}
                      >
                        <span
                          className="h-1.5 w-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor:
                              item.status === 'Resolved' ? 'var(--positive)' : 'var(--primary)',
                          }}
                        />
                        <span className="truncate">
                          {STATUS_LABELS[item.status]} · #{item.ticketId}
                        </span>
                      </p>
                    </div>
                    <ChevronRight
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--on-surface-variant)', opacity: 0.65 }}
                      aria-hidden="true"
                    />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Compact Horizontal Preview Card */}
        {!clusterIssues.length && selectedIssue && (
          <div className="absolute bottom-7 inset-x-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[400]">
            <Link
              to={`/issue/${encodeURIComponent(selectedIssue.ticketId)}`}
              className="flex items-center gap-3 rounded-[22px] p-2.5 shadow-lg transition-transform hover:scale-[1.01]"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <div
                className="h-16 w-16 rounded-[14px] overflow-hidden shrink-0"
                style={{ backgroundColor: 'var(--surface-high)' }}
              >
                {selectedIssue.photoUri ? (
                  <img
                    src={selectedIssue.photoUri}
                    alt={selectedIssue.title}
                    className="h-full w-full object-cover"
                  />
                ) : null}
              </div>

              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="text-sm font-semibold truncate">{selectedIssue.title}</p>
                <p
                  className="flex items-center gap-1.5 text-xs truncate"
                  style={{ color: 'var(--on-surface-variant)' }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        selectedIssue.status === 'Resolved' ? 'var(--positive)' : 'var(--primary)',
                    }}
                  />
                  <span className="truncate">
                    {STATUS_LABELS[selectedIssue.status]} · {selectedIssue.locationName || selectedIssue.category}
                  </span>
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
