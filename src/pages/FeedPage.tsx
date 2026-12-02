import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  MapPin,
  Plus,
  Search,
  Share2,
  ThumbsUp,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { toggleIssueLike } from '../lib/firestore';
import { formatRelativeTime } from '../lib/utils';
import { ISSUE_CATEGORIES, STATUS_LABELS, type Issue } from '../types/models';

export function FeedPage() {
  const { profile, signInWithGoogle } = useAuth();
  const { issues, issuesLoading, issuesError } = useData();
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [likingId, setLikingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return issues.filter((issue) => {
      if (statusFilter === 'active' && issue.status === 'Resolved') return false;
      if (statusFilter === 'resolved' && issue.status !== 'Resolved') return false;
      if (categoryFilter !== 'All' && issue.category.toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        issue.title.toLowerCase().includes(q) ||
        issue.description.toLowerCase().includes(q) ||
        issue.locationName.toLowerCase().includes(q) ||
        issue.ticketId.toLowerCase().includes(q) ||
        issue.category.toLowerCase().includes(q)
      );
    });
  }, [issues, queryText, statusFilter, categoryFilter]);

  const handleLike = async (issue: Issue) => {
    if (!profile) {
      await signInWithGoogle().catch(() => {});
      return;
    }
    if (likingId === issue.ticketId) return;
    setLikingId(issue.ticketId);
    try {
      await toggleIssueLike(issue.ticketId, profile.id);
    } finally {
      setLikingId(null);
    }
  };

  const handleShare = async (issue: Issue) => {
    const url = `${window.location.origin}/issue/${encodeURIComponent(issue.ticketId)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: issue.title, text: `Issue #${issue.ticketId}: ${issue.title}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopiedId(issue.ticketId);
        setTimeout(() => setCopiedId((prev) => (prev === issue.ticketId ? null : prev)), 2000);
      }
    } catch {
      // Share cancelled
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-5">
      {/* Header */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <p
            className="text-xs font-semibold uppercase tracking-widest"
            style={{ color: 'var(--primary)' }}
          >
            Community Feed
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
            Civic Reports
          </h1>
        </div>
        <Link
          to="/report"
          className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
        >
          <Plus className="h-4 w-4" />
          <span>Report</span>
        </Link>
      </div>

      {/* Search & Filter Landmark */}
      <search className="space-y-3">
        <div
          className="flex items-center gap-2.5 rounded-2xl px-3.5 h-11"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--on-surface-variant)' }} />
          <label htmlFor="feed-search" className="visually-hidden">
            Search civic issues
          </label>
          <input
            id="feed-search"
            type="search"
            name="q"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search by title, location, category, or ticket ID…"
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
              className="p-1 rounded-full cursor-pointer"
              style={{ color: 'var(--on-surface-variant)' }}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'active', 'resolved'] as const).map((status) => {
            const active = statusFilter === status;
            const label = status === 'all' ? 'All' : status === 'active' ? 'Active' : 'Resolved';
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--primary)' : 'var(--surface-container)',
                  color: active ? 'var(--on-primary)' : 'var(--on-surface-variant)',
                }}
              >
                {label}
              </button>
            );
          })}

          <span
            className="h-4 w-px mx-1 hidden sm:inline-block"
            style={{ backgroundColor: 'var(--outline-variant)' }}
          />

          <label htmlFor="category-select" className="visually-hidden">
            Filter by category
          </label>
          <select
            id="category-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-full px-3 py-1.5 text-xs font-medium outline-none cursor-pointer"
            style={{
              backgroundColor: 'var(--surface-container)',
              color: 'var(--on-surface)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <option value="All">All categories</option>
            {ISSUE_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </search>

      {/* Feed States */}
      {issuesError && (
        <div
          role="alert"
          className="rounded-2xl p-4 text-sm"
          style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
        >
          {issuesError}
        </div>
      )}

      {issuesLoading && issues.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="rounded-3xl overflow-hidden animate-pulse"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <div className="aspect-[16/10]" style={{ backgroundColor: 'var(--surface-high)' }} />
              <div className="p-4 space-y-3">
                <div className="h-4 w-1/3 rounded" style={{ backgroundColor: 'var(--surface-high)' }} />
                <div className="h-5 w-3/4 rounded" style={{ backgroundColor: 'var(--surface-high)' }} />
                <div className="h-4 w-1/2 rounded" style={{ backgroundColor: 'var(--surface-high)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-3xl py-16 px-6 text-center space-y-3"
          style={{
            backgroundColor: 'var(--surface-low)',
            border: '1px solid var(--outline-variant)',
          }}
        >
          <p className="text-base font-semibold">No civic reports found</p>
          <p className="text-sm max-w-sm mx-auto" style={{ color: 'var(--on-surface-variant)' }}>
            {issues.length === 0
              ? 'Civic issues reported in your community will appear here in real time.'
              : 'Try adjusting your search or status filter.'}
          </p>
          {issues.length === 0 && (
            <Link
              to="/report"
              className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold mt-2"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--on-primary)' }}
            >
              <Plus className="h-4 w-4" />
              Post first report
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((issue, index) => {
            const isLiked = Boolean(profile && issue.confirmedUserIds.includes(profile.id));
            const isResolved = issue.status === 'Resolved';
            return (
              <article
                key={issue.ticketId}
                className="group rounded-3xl overflow-hidden flex flex-col transition-shadow hover:shadow-md"
                style={{
                  backgroundColor: 'var(--surface-low)',
                  border: '1px solid var(--outline-variant)',
                }}
              >
                <Link
                  to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                  className="block aspect-[16/10] overflow-hidden relative"
                  style={{ backgroundColor: 'var(--surface-container)' }}
                >
                  {issue.photoUri ? (
                    <img
                      src={issue.photoUri}
                      alt={issue.title}
                      fetchPriority={index === 0 ? 'high' : undefined}
                      loading={index === 0 ? undefined : 'lazy'}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div
                      className="h-full w-full flex items-center justify-center text-xs font-medium"
                      style={{ color: 'var(--on-surface-variant)' }}
                    >
                      No photo attached
                    </div>
                  )}
                </Link>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="inline-flex items-center gap-1.5 font-medium"
                        style={{ color: 'var(--on-surface-variant)' }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)',
                          }}
                        />
                        {STATUS_LABELS[issue.status]} · {issue.category}
                      </span>
                      <span style={{ color: 'var(--on-surface-variant)' }}>
                        {formatRelativeTime(issue.createdAt)}
                      </span>
                    </div>

                    <Link
                      to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                      className="block text-lg font-semibold leading-snug line-clamp-2 hover:underline"
                    >
                      {issue.title}
                    </Link>

                    {issue.description && (
                      <p
                        className="text-sm line-clamp-2"
                        style={{ color: 'var(--on-surface-variant)' }}
                      >
                        {issue.description}
                      </p>
                    )}

                    {issue.locationName && (
                      <p
                        className="flex items-center gap-1 text-xs pt-0.5 truncate"
                        style={{ color: 'var(--on-surface-variant)' }}
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{issue.locationName}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2">
                    <Link
                      to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                      className="inline-flex items-center rounded-full px-4 py-2 text-xs font-semibold transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--secondary-container)',
                        color: 'var(--on-secondary-container)',
                      }}
                    >
                      View report
                    </Link>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleShare(issue)}
                        aria-label={`Share issue ${issue.ticketId}`}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer"
                        style={{
                          backgroundColor: 'var(--surface-container)',
                          color: 'var(--on-surface-variant)',
                        }}
                      >
                        {copiedId === issue.ticketId ? (
                          <Check className="h-4 w-4" style={{ color: 'var(--positive)' }} />
                        ) : (
                          <Share2 className="h-4 w-4" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleLike(issue)}
                        disabled={likingId === issue.ticketId}
                        aria-pressed={isLiked}
                        aria-label={isLiked ? `Unlike ${issue.title}` : `Like ${issue.title}`}
                        className="inline-flex items-center gap-1.5 rounded-full px-3.5 h-10 text-xs font-semibold transition-colors cursor-pointer"
                        style={{
                          backgroundColor: isLiked ? 'var(--primary)' : 'var(--primary-container)',
                          color: isLiked ? 'var(--on-primary)' : 'var(--on-primary-container)',
                        }}
                      >
                        <ThumbsUp className="h-4 w-4" />
                        <span>{issue.likes}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
