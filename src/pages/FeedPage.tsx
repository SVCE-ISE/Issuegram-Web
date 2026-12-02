import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BookOpen, Search, ThumbsUp, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { toggleIssueLike } from '../lib/firestore';
import { IssuegramWordmark } from '../components/IssuegramWordmark';
import type { Issue } from '../types/models';

export function FeedPage() {
  const { profile, signInWithGoogle } = useAuth();
  const { issues, issuesLoading, issuesError, unreadCount } = useData();
  const [searchOpen, setSearchOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [likingId, setLikingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return issues;
    return issues.filter(
      (issue) =>
        issue.title.toLowerCase().includes(q) ||
        issue.description.toLowerCase().includes(q) ||
        issue.locationName.toLowerCase().includes(q) ||
        issue.ticketId.toLowerCase().includes(q) ||
        issue.category.toLowerCase().includes(q),
    );
  }, [issues, queryText]);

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

  const userInitials = (profile?.displayName || 'CR')
    .split(' ')
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-3 pb-6 space-y-4">
      {/* Android-matching Top App Bar: Alerts (Left), Issuegram Wordmark (Center), Profile (Right) */}
      <header className="flex items-center justify-between h-14">
        <div className="flex items-center gap-2">
          <Link
            to="/alerts"
            aria-label="Alerts"
            className="relative inline-flex h-12 w-12 items-center justify-center rounded-full transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--surface-high)',
              color: 'var(--on-surface)',
            }}
          >
            <Bell className="h-5 w-5" />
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
            className="inline-flex h-12 w-12 items-center justify-center rounded-full transition-colors cursor-pointer"
            style={{
              backgroundColor: searchOpen ? 'var(--secondary-container)' : 'var(--surface-high)',
              color: searchOpen ? 'var(--on-secondary-container)' : 'var(--on-surface)',
            }}
          >
            <Search className="h-5 w-5" />
          </button>
        </div>

        <Link to="/" className="flex items-center" style={{ color: 'var(--primary)' }}>
          <IssuegramWordmark className="h-7 w-auto" />
        </Link>

        <Link
          to="/profile"
          aria-label="Profile"
          className="inline-flex h-12 w-12 items-center justify-center rounded-full overflow-hidden text-sm font-semibold"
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

      {/* Collapsible Minimalist Search */}
      {searchOpen && (
        <search>
          <div
            className="flex items-center gap-2.5 rounded-full px-4 h-12"
            style={{
              backgroundColor: 'var(--surface-high)',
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
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </search>
      )}

      {issuesError && (
        <div
          role="alert"
          className="rounded-2xl p-4 text-sm"
          style={{ backgroundColor: 'var(--error-container)', color: 'var(--on-error-container)' }}
        >
          {issuesError}
        </div>
      )}

      {/* Feed Cards (matching Android FeedScreenV6) */}
      {issuesLoading && issues.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="rounded-[28px] overflow-hidden animate-pulse"
              style={{ backgroundColor: 'var(--surface-low)' }}
            >
              <div className="h-[320px]" style={{ backgroundColor: 'var(--surface-high)' }} />
              <div className="p-4 space-y-3">
                <div className="h-6 w-3/4 rounded" style={{ backgroundColor: 'var(--surface-high)' }} />
                <div className="h-4 w-1/2 rounded" style={{ backgroundColor: 'var(--surface-high)' }} />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div
          className="rounded-[28px] py-20 px-6 text-center space-y-2"
          style={{ backgroundColor: 'var(--surface-low)' }}
        >
          <p className="text-base font-semibold">No reports yet</p>
          <p className="text-sm max-w-xs mx-auto" style={{ color: 'var(--on-surface-variant)' }}>
            {issues.length === 0
              ? 'Civic issues reported in your community will appear here.'
              : 'No matching issues found.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((issue, index) => {
            const isLiked = Boolean(profile && issue.confirmedUserIds.includes(profile.id));
            const captionText = issue.description.trim() || issue.locationName;

            return (
              <article
                key={issue.ticketId}
                className="group rounded-[28px] overflow-hidden flex flex-col"
                style={{ backgroundColor: 'var(--surface-low)' }}
              >
                <Link
                  to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                  className="block h-[320px] overflow-hidden"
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
                      className="h-full w-full flex items-center justify-center text-xs"
                      style={{ color: 'var(--on-surface-variant)' }}
                    >
                      No photo attached
                    </div>
                  )}
                </Link>

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <Link
                      to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                      className="block text-[21px] font-light leading-[27px] line-clamp-2 hover:underline"
                    >
                      {issue.title}
                    </Link>

                    {captionText && (
                      <p
                        className="text-sm truncate"
                        style={{ color: 'var(--on-surface-variant)' }}
                      >
                        {captionText}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <Link
                      to={`/issue/${encodeURIComponent(issue.ticketId)}`}
                      className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition-opacity hover:opacity-90"
                      style={{
                        backgroundColor: 'var(--secondary-container)',
                        color: 'var(--on-secondary-container)',
                      }}
                    >
                      <BookOpen className="h-4 w-4" />
                      <span>View report</span>
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleLike(issue)}
                      disabled={likingId === issue.ticketId}
                      aria-pressed={isLiked}
                      aria-label={isLiked ? `Unlike ${issue.title}` : `Like ${issue.title}`}
                      className="inline-flex h-12 w-12 items-center justify-center rounded-2xl transition-transform active:scale-90 cursor-pointer"
                      style={{
                        backgroundColor: isLiked ? 'var(--primary)' : 'var(--primary-container)',
                        color: isLiked ? 'var(--on-primary)' : 'var(--on-primary-container)',
                      }}
                    >
                      <ThumbsUp className="h-5 w-5" />
                    </button>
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
