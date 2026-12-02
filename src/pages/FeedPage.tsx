import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BookOpen, MapPin, Plus, Search, ThumbsUp, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { toggleIssueLike } from '../lib/firestore';
import { formatRelativeTime } from '../lib/utils';
import { IssuegramWordmark } from '../components/IssuegramWordmark';
import { STATUS_LABELS, type Issue } from '../types/models';

export function FeedPage() {
  const { profile } = useAuth();
  const { issues, issuesLoading, issuesError, unreadCount } = useData();
  const [searchOpen, setSearchOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [likingId, setLikingId] = useState<string | null>(null);

  const activeCount = useMemo(() => issues.filter((i) => i.status !== 'Resolved').length, [issues]);
  const resolvedCount = useMemo(() => issues.filter((i) => i.status === 'Resolved').length, [issues]);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return issues.filter((issue) => {
      if (statusFilter === 'active' && issue.status === 'Resolved') return false;
      if (statusFilter === 'resolved' && issue.status !== 'Resolved') return false;
      if (!q) return true;
      return (
        issue.title.toLowerCase().includes(q) ||
        issue.description.toLowerCase().includes(q) ||
        issue.locationName.toLowerCase().includes(q) ||
        issue.ticketId.toLowerCase().includes(q) ||
        issue.category.toLowerCase().includes(q)
      );
    });
  }, [issues, queryText, statusFilter]);

  const handleLike = async (issue: Issue) => {
    if (!profile || likingId === issue.ticketId) return;
    setLikingId(issue.ticketId);
    try {
      await toggleIssueLike(issue.ticketId, profile.id);
    } finally {
      setLikingId(null);
    }
  };

  const userInitials = (profile?.displayName || 'CR')
    .split(' ')
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  const filterChips = [
    { id: 'all', label: `All (${issues.length})` },
    { id: 'active', label: `Active (${activeCount})`, dot: 'var(--error)' },
    { id: 'resolved', label: `Resolved (${resolvedCount})`, dot: 'var(--positive)' },
  ] as const;

  return (
    <div
      className="max-w-[1440px] mx-auto pt-3 md:pt-6 pb-6 space-y-4 md:space-y-6"
      style={{ paddingInline: 'var(--page-gutter)' }}
    >
      {/* Mobile Compact Header (matches Android Top App Bar) */}
      <header className="flex md:hidden items-center justify-between min-h-14 gap-2">
        <div className="flex items-center gap-2">
          <Link
            to="/alerts"
            aria-label="Alerts"
            className="relative inline-flex h-11 w-11 items-center justify-center rounded-full transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--surface-high)',
              color: 'var(--on-surface)',
            }}
          >
            <Bell className="h-5 w-5" aria-hidden="true" />
            {unreadCount > 0 && (
              <span
                className="absolute top-2.5 right-2.5 h-2.5 w-2.5 rounded-full animate-pulse-dot"
                style={{ backgroundColor: 'var(--error)' }}
                aria-label={`${unreadCount} unread alerts`}
              />
            )}
          </Link>

          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Toggle search"
            aria-expanded={searchOpen}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full transition-colors cursor-pointer"
            style={{
              backgroundColor: searchOpen ? 'var(--secondary-container)' : 'var(--surface-high)',
              color: searchOpen ? 'var(--on-secondary-container)' : 'var(--on-surface)',
            }}
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <Link to="/" className="flex items-center" style={{ color: 'var(--primary)' }}>
          <IssuegramWordmark className="h-7 w-auto" />
        </Link>

        <Link
          to="/profile"
          aria-label="Profile"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full overflow-hidden text-sm font-semibold"
          style={{
            backgroundColor: 'var(--primary-container)',
            color: 'var(--on-primary-container)',
          }}
        >
          {profile?.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={profile.displayName}
              className="h-full w-full object-cover"
            />
          ) : (
            <span>{userInitials}</span>
          )}
        </Link>
      </header>

      {/* Tablet / Desktop Adaptive Header */}
      <header className="hidden md:flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p
            className="text-xs font-semibold uppercase tracking-widest"
            style={{ color: 'var(--primary)' }}
          >
            Community Feed
          </p>
          <h1
            className="font-bold tracking-tight mt-0.5"
            style={{ fontSize: 'var(--text-page-title)' }}
          >
            Civic Reports
          </h1>
        </div>

        <div className="flex items-center gap-3 flex-1 justify-end max-w-xl">
          <search className="flex-1 max-w-sm">
            <div
              className="flex items-center gap-2.5 rounded-full px-4 h-11 transition-colors"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--on-surface-variant)' }} aria-hidden="true" />
              <label htmlFor="desktop-feed-search" className="visually-hidden">
                Search civic issues
              </label>
              <input
                id="desktop-feed-search"
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Search reports, locations, #IG-…"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                className="w-full bg-transparent outline-none text-sm"
              />
              {queryText && (
                <button
                  type="button"
                  onClick={() => setQueryText('')}
                  aria-label="Clear search"
                  className="p-1 cursor-pointer"
                  style={{ color: 'var(--on-surface-variant)' }}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </search>

          <Link
            to="/report"
            className="inline-flex items-center gap-2 rounded-full px-4 h-11 text-sm font-semibold shrink-0 transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--primary)',
              color: 'var(--on-primary)',
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Report Issue</span>
          </Link>
        </div>
      </header>

      {/* Mobile Collapsible Search */}
      {searchOpen && (
        <search className="md:hidden block">
          <div
            className="flex items-center gap-2.5 rounded-full px-4 h-12"
            style={{
              backgroundColor: 'var(--surface-high)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--on-surface-variant)' }} aria-hidden="true" />
            <label htmlFor="feed-search" className="visually-hidden">
              Search civic issues
            </label>
            <input
              id="feed-search"
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search reports, locations, or #IG-…"
              autoFocus
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full bg-transparent outline-none text-sm"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                aria-label="Clear search"
                className="p-1 cursor-pointer"
                style={{ color: 'var(--on-surface-variant)' }}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </search>
      )}

      {/* Adaptive Status Filter Pills */}
      <div className="chip-row items-center">
        {filterChips.map((chip) => {
          const active = statusFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={active}
              onClick={() => setStatusFilter(chip.id)}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--primary)' : 'var(--surface-low)',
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

      {issuesError && (
        <div
          role="alert"
          className="rounded-2xl p-4 text-sm"
          style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
        >
          {issuesError}
        </div>
      )}

      {/* Adaptive Auto-Fill Card Grid */}
      {issuesLoading && issues.length === 0 ? (
        <div className="adaptive-feed-grid">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="rounded-[28px] overflow-hidden animate-pulse"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <div className="aspect-[4/3]" style={{ backgroundColor: 'var(--surface-high)' }} />
              <div className="p-4 space-y-3">
                <div className="h-6 w-3/4 rounded" style={{ backgroundColor: 'var(--surface-high)' }} />
                <div className="h-4 w-1/2 rounded" style={{ backgroundColor: 'var(--surface-high)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-[28px] py-20 px-6 text-center space-y-2.5"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <p className="text-base font-semibold">No reports found</p>
          <p className="text-sm max-w-xs mx-auto" style={{ color: 'var(--on-surface-variant)' }}>
            {issues.length === 0
              ? 'Civic issues reported in your community will appear here.'
              : 'Try adjusting your search query or status filter.'}
          </p>
          {(queryText || statusFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                setStatusFilter('all');
              }}
              className="mt-2 inline-flex items-center rounded-full px-4 py-2 text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--secondary-container)',
                color: 'var(--on-secondary-container)',
              }}
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="adaptive-feed-grid">
          {filtered.map((issue, index) => {
            const isLiked = Boolean(profile && issue.confirmedUserIds.includes(profile.id));
            const isResolved = issue.status === 'Resolved';
            const captionText = issue.description.trim() || issue.locationName;

            return (
              <article
                key={issue.ticketId}
                className="issue-card group rounded-[28px] overflow-hidden flex flex-col"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <div
                  className="relative aspect-[4/3] overflow-hidden"
                  style={{ backgroundColor: 'var(--surface-container)' }}
                >
                  {issue.photoUri ? (
                    <img
                      src={issue.photoUri}
                      alt={issue.title}
                      fetchPriority={index === 0 ? 'high' : undefined}
                      loading={index === 0 ? undefined : 'lazy'}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div
                      className="h-full w-full flex items-center justify-center text-xs"
                      style={{ color: 'var(--on-surface-variant)' }}
                    >
                      No photo attached
                    </div>
                  )}

                  {/* Subtle Status Pill */}
                  <span
                    className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold backdrop-blur-md shadow-sm"
                    style={{
                      backgroundColor: isResolved
                        ? 'color-mix(in srgb, var(--positive-container) 92%, transparent)'
                        : 'color-mix(in srgb, var(--surface) 88%, transparent)',
                      color: isResolved ? 'var(--on-positive-container)' : 'var(--on-surface)',
                    }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)' }}
                      aria-hidden="true"
                    />
                    {STATUS_LABELS[issue.status]}
                  </span>
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div
                      className="flex items-center justify-between gap-2 text-[11px] font-medium"
                      style={{ color: 'var(--on-surface-variant)' }}
                    >
                      <span className="truncate">
                        #{issue.ticketId} · {issue.category}
                      </span>
                      <span className="shrink-0">{formatRelativeTime(issue.createdAt)}</span>
                    </div>

                    <h2 className="issue-card-title font-medium line-clamp-2">
                      <Link
                        to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                        className="card-link hover:underline"
                      >
                        {issue.title}
                      </Link>
                    </h2>

                    {captionText && (
                      <p
                        className="text-sm line-clamp-2"
                        style={{ color: 'var(--on-surface-variant)' }}
                      >
                        {captionText}
                      </p>
                    )}

                    {issue.locationName && (
                      <p
                        className="flex items-center gap-1 text-xs truncate pt-0.5"
                        style={{ color: 'var(--on-surface-variant)', opacity: 0.8 }}
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{issue.locationName}</span>
                      </p>
                    )}
                  </div>

                  <footer className="flex items-center justify-between gap-3 pt-1">
                    <span
                      className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs sm:text-sm font-medium"
                      style={{
                        backgroundColor: 'var(--secondary-container)',
                        color: 'var(--on-secondary-container)',
                      }}
                    >
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      <span>View report</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => handleLike(issue)}
                      disabled={likingId === issue.ticketId}
                      aria-pressed={isLiked}
                      aria-label={isLiked ? `Unlike ${issue.title}` : `Like ${issue.title}`}
                      className="inline-flex h-11 min-w-11 px-3 items-center justify-center gap-1.5 rounded-2xl transition-transform active:scale-90 cursor-pointer"
                      style={{
                        backgroundColor: isLiked ? 'var(--primary)' : 'var(--primary-container)',
                        color: isLiked ? 'var(--on-primary)' : 'var(--on-primary-container)',
                      }}
                    >
                      <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                      {issue.likes > 0 && (
                        <span className="text-xs font-semibold tabular-nums">{issue.likes}</span>
                      )}
                    </button>
                  </footer>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
