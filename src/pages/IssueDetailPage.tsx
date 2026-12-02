import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  ExternalLink,
  Lock,
  MapPin,
  Share2,
  ThumbsUp,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  advanceIssueStatus,
  postIssueReply,
  resolveUserDisplayName,
  subscribeIssueById,
  subscribeReplies,
  toggleIssueLike,
} from '../lib/firestore';
import { CivicMapView } from '../components/CivicMapView';
import {
  formatDateOnly,
  formatEventTime,
  formatShortTime,
  isGenericReporterName,
} from '../lib/utils';
import {
  CANONICAL_STATUSES,
  nextLinearStatus,
  STATUS_LABELS,
  statusTimelineIndex,
  type Issue,
  type IssueReply,
  type IssueStatus,
} from '../types/models';

const CHAT_GROUP_WINDOW_MS = 5 * 60 * 1000;
const CHAT_INITIAL_VISIBLE = 30;

interface ChatItem {
  reply: IssueReply;
  isMine: boolean;
  showSender: boolean;
  isGroupEnd: boolean;
  dayLabel: string | null;
}

function getDayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const yKey = `${y.getFullYear()}-${y.getMonth()}-${y.getDate()}`;
  const key = getDayKey(iso);
  if (key === todayKey) return 'Today';
  if (key === yKey) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function buildChatItems(replies: IssueReply[], viewerIsAdmin: boolean): ChatItem[] {
  const sorted = [...replies].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const isSideRight = (r: IssueReply) => (viewerIsAdmin ? r.isAdmin : !r.isAdmin);
  const sameGroup = (a: IssueReply, b: IssueReply) =>
    isSideRight(a) === isSideRight(b) &&
    a.senderId === b.senderId &&
    a.isAdmin === b.isAdmin &&
    Math.abs(new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()) <= CHAT_GROUP_WINDOW_MS;

  return sorted.map((reply, i) => {
    const prev = sorted[i - 1];
    const next = sorted[i + 1];
    const dayKey = getDayKey(reply.createdAt);
    const startsNewDay = !prev || getDayKey(prev.createdAt) !== dayKey;
    const joinsPrev = Boolean(prev && !startsNewDay && sameGroup(prev, reply));
    const joinsNext = Boolean(next && getDayKey(next.createdAt) === dayKey && sameGroup(reply, next));

    return {
      reply,
      isMine: isSideRight(reply),
      showSender: !joinsPrev,
      isGroupEnd: !joinsNext,
      dayLabel: startsNewDay ? formatDayLabel(reply.createdAt) : null,
    };
  });
}

function buildTimeline(issue: Issue): Array<{ status: IssueStatus; at: string | null }> {
  const completed = new Map<IssueStatus, string>();
  for (const m of issue.milestones) {
    if (!m.isCompleted) continue;
    const lower = m.title.toLowerCase();
    let st: IssueStatus = 'Open';
    if (lower.includes('resolved') || m.stepOrder >= 5) st = 'Resolved';
    else if (lower.includes('progress') || m.stepOrder === 4) st = 'InProgress';
    else if (lower.includes('assigned') || m.stepOrder === 3) st = 'Assigned';
    else if (lower.includes('acknowledged') || m.stepOrder === 2) st = 'Acknowledged';
    completed.set(st, m.timestamp);
  }
  const activeIdx = statusTimelineIndex(issue.status);
  return CANONICAL_STATUSES.map((status, idx) => {
    if (idx === 0) return { status, at: completed.get('Open') || issue.createdAt };
    if (completed.has(status)) return { status, at: completed.get(status) || issue.createdAt };
    if (idx <= activeIdx) return { status, at: issue.createdAt };
    return { status, at: null };
  });
}

function MiniMapPreview({ lat, lng }: { lat: number; lng: number }) {
  const markers = useMemo(
    () => [{ id: 'issue-pin', lat, lng, color: '#006874', selected: false }],
    [lat, lng],
  );
  return <CivicMapView center={{ lat, lng }} zoom={15} interactive={false} markers={markers} />;
}

export function IssueDetailPage() {
  const { ticketId = '' } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();

  const [issue, setIssue] = useState<Issue | null>(null);
  const [loading, setLoading] = useState(true);
  const [replies, setReplies] = useState<IssueReply[]>([]);
  const [resolvedReporterName, setResolvedReporterName] = useState<string | null>(null);

  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [showAllReplies, setShowAllReplies] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLoading(true);
    setResolvedReporterName(null);
    const unsubIssue = subscribeIssueById(ticketId, (docIssue) => {
      setIssue(docIssue);
      setLoading(false);
    });
    const unsubReplies = subscribeReplies(ticketId, setReplies);
    return () => {
      unsubIssue();
      unsubReplies();
    };
  }, [ticketId]);

  useEffect(() => {
    if (!issue || !profile) return;
    if (isGenericReporterName(issue.authorName) && issue.reporterId) {
      resolveUserDisplayName(issue.reporterId).then((name) => {
        if (name) setResolvedReporterName(name);
      });
    }
  }, [issue, profile]);

  const isAdmin = profile?.isAdmin === true;
  const isReporter = Boolean(profile && issue && issue.reporterId === profile.id);
  const canReply = isAdmin || isReporter;
  const isLiked = Boolean(profile && issue && issue.confirmedUserIds.includes(profile.id));

  const timeline = useMemo(() => (issue ? buildTimeline(issue) : []), [issue]);
  const activeStepIdx = issue ? statusTimelineIndex(issue.status) : 0;
  const nextStatus = issue ? nextLinearStatus(issue.status) : null;

  const chatItems = useMemo(() => buildChatItems(replies, isAdmin), [replies, isAdmin]);
  const hiddenCount = Math.max(0, chatItems.length - CHAT_INITIAL_VISIBLE);
  const visibleChatItems =
    showAllReplies || hiddenCount === 0 ? chatItems : chatItems.slice(-CHAT_INITIAL_VISIBLE);

  const handleLike = async () => {
    if (!issue || !profile) return;
    await toggleIssueLike(issue.ticketId, profile.id);
  };

  const handleShare = async () => {
    if (!issue) return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: issue.title, text: `Issue #${issue.ticketId}: ${issue.title}`, url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Cancelled
    }
  };

  const handleAdvanceStatus = async () => {
    if (!issue || !nextStatus || !profile || updatingStatus) return;
    setUpdatingStatus(true);
    setStatusError(null);
    try {
      await advanceIssueStatus(issue, nextStatus, profile.id);
    } catch (e) {
      setStatusError(e instanceof Error ? e.message : "Couldn't update status. Try again.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendReply = async () => {
    if (!issue || !profile || !draft.trim() || sendingReply) return;
    setSendingReply(true);
    setReplyError(null);
    try {
      await postIssueReply({ issue, user: profile, message: draft });
      setDraft('');
    } catch (e) {
      setReplyError(e instanceof Error ? e.message : 'Failed to send reply.');
    } finally {
      setSendingReply(false);
    }
  };

  if (loading) {
    return (
      <div
        className="max-w-[1360px] mx-auto py-12 text-center text-sm"
        style={{ paddingInline: 'var(--page-gutter)', color: 'var(--on-surface-variant)' }}
      >
        Loading issue…
      </div>
    );
  }

  if (!issue) {
    return (
      <div
        className="max-w-3xl mx-auto py-12 space-y-4"
        style={{ paddingInline: 'var(--page-gutter)' }}
      >
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--surface-container)' }}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </button>
        <div
          className="rounded-3xl p-10 text-center"
          style={{ backgroundColor: 'var(--surface-low)', border: '1px solid var(--outline-variant)' }}
        >
          <p className="text-base font-semibold">Issue not found</p>
          <p className="text-sm mt-1" style={{ color: 'var(--on-surface-variant)' }}>
            This report may have been deleted.
          </p>
        </div>
      </div>
    );
  }

  const reporterDisplay =
    resolvedReporterName ||
    (!isGenericReporterName(issue.authorName) ? issue.authorName : issue.authorUsername || 'Citizen');

  return (
    <div className="max-w-[1360px] mx-auto sm:px-6 lg:px-8 sm:py-6">
      {/*
        Adaptive Layout:
        - Mobile & Tablet (<1024px): Single-column vertical flow
        - Desktop (>=1024px): Balanced 2-pane split (Hero + Description + Map left, Sticky Status + Chat right)
      */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.18fr)_minmax(360px,0.82fr)] gap-5 lg:gap-8 items-start">
        {/* Primary Column: Hero Photo, Description, Map, Address & Metadata */}
        <div className="space-y-5 min-w-0">
          {/* Hero Photo Container — Top buttons scroll along with the page */}
          <div className="relative sm:rounded-[28px] overflow-hidden aspect-[4/3] sm:aspect-[16/10] max-h-[460px] w-full bg-black">
            {issue.photoUri ? (
              <img
                src={issue.photoUri}
                alt={issue.title}
                fetchPriority="high"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center text-sm text-white/70">
                No photo attached
              </div>
            )}

            {/* Attached Scroll-Along Header Row */}
            <div className="absolute top-0 inset-x-0 flex items-center justify-between p-4">
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
                aria-label="Go back"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/70 cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLike}
                  aria-pressed={isLiked}
                  aria-label={isLiked ? 'Unlike issue' : 'Like issue'}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/70 cursor-pointer"
                >
                  <ThumbsUp
                    className="h-4 w-4"
                    style={{ color: isLiked ? 'var(--primary-dark)' : '#ffffff' }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold tabular-nums">{issue.likes}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  aria-label="Share issue"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/70 cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Bottom Scrim & Title */}
            <div
              className="absolute bottom-0 inset-x-0 p-5 pt-20"
              style={{
                background:
                  'linear-gradient(to top, rgba(0,0,0,0.86) 0%, rgba(0,0,0,0.4) 60%, transparent 100%)',
              }}
            >
              <p className="text-xs font-semibold tracking-wider uppercase text-white/75 mb-1">
                #{issue.ticketId} · {issue.category}
              </p>
              <h1
                className="font-semibold text-white leading-snug"
                style={{ fontSize: 'var(--text-hero-title)' }}
              >
                {issue.title}
              </h1>
            </div>
          </div>

          <div className="px-4 sm:px-0 space-y-5">
            {/* Description */}
            <div
              className="rounded-3xl p-5"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <h2
                className="text-xs font-semibold uppercase tracking-widest mb-2"
                style={{ color: 'var(--primary)' }}
              >
                Details
              </h2>
              <p className="text-base leading-relaxed">
                {issue.description || 'No additional details provided.'}
              </p>

              {/* Reporter & Date Footer Pills */}
              <div className="flex flex-wrap items-center gap-2 pt-4 mt-4" style={{ borderTop: '1px solid var(--outline-variant)' }}>
                <span
                  className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                  }}
                >
                  <UserIcon className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  {reporterDisplay}
                </span>

                <span
                  className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium"
                  style={{
                    backgroundColor: 'var(--surface-container)',
                  }}
                >
                  <Calendar className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  {formatDateOnly(issue.createdAt)}
                </span>
              </div>
            </div>

            {/* Location Card + Full-Area Clickable Mini Map */}
            <section
              aria-label="Issue location"
              className="rounded-3xl overflow-hidden"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <div className="relative aspect-[16/9] max-h-[280px] w-full">
                <MiniMapPreview lat={issue.latitude} lng={issue.longitude} />
                <Link
                  to={`/map?lat=${issue.latitude}&lng=${issue.longitude}&ticket=${encodeURIComponent(issue.ticketId)}`}
                  aria-label="Open issue location on full map"
                  className="absolute inset-0 z-10 flex items-end justify-end p-3"
                >
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold shadow-sm"
                    style={{
                      backgroundColor: 'var(--surface)',
                      color: 'var(--primary)',
                      border: '1px solid var(--outline-variant)',
                    }}
                  >
                    Open on map
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              </div>

              <div className="p-4 flex items-center gap-3">
                <span
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                  style={{
                    backgroundColor: 'var(--primary-container)',
                    color: 'var(--on-primary-container)',
                  }}
                >
                  <MapPin className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{issue.locationName || 'Pinned Location'}</p>
                  <p className="text-xs tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                    {issue.latitude.toFixed(5)}, {issue.longitude.toFixed(5)}
                  </p>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Secondary Column (Sticky on Desktop): Status Timeline + Real-Time Conversation */}
        <div className="px-4 sm:px-0 space-y-5 min-w-0 lg:sticky lg:top-6">
          {/* Status Timeline + Integrated Admin Stepper */}
          <section
            aria-labelledby="status-heading"
            className="rounded-3xl p-5 space-y-4"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <h2
              id="status-heading"
              className="text-xs font-semibold uppercase tracking-widest"
              style={{ color: 'var(--primary)' }}
            >
              Status
            </h2>

            <ol className="space-y-0">
              {timeline.map((step, index) => {
                const isCurrent = index === activeStepIdx;
                const isFuture = index > activeStepIdx;
                const isLast = index === timeline.length - 1;
                return (
                  <li key={step.status} className="flex items-start gap-3">
                    <div className="flex flex-col items-center">
                      <span
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold"
                        style={{
                          backgroundColor: isFuture
                            ? 'var(--surface-highest)'
                            : step.status === 'Resolved'
                              ? 'var(--positive-container)'
                              : 'var(--primary-container)',
                          color: isFuture
                            ? 'var(--on-surface-variant)'
                            : step.status === 'Resolved'
                              ? 'var(--on-positive-container)'
                              : 'var(--on-primary-container)',
                        }}
                      >
                        {index + 1}
                      </span>
                      {!isLast && (
                        <span
                          className="w-0.5 h-5 my-0.5"
                          style={{
                            backgroundColor:
                              index < activeStepIdx ? 'var(--primary)' : 'var(--outline-variant)',
                            opacity: index < activeStepIdx ? 0.6 : 0.45,
                          }}
                        />
                      )}
                    </div>

                    <div className="flex-1 flex items-center justify-between gap-2 min-h-6 pb-2">
                      <span className="inline-flex items-center gap-2 text-sm">
                        {isCurrent && (
                          <span
                            className="h-2 w-2 rounded-full animate-pulse-dot"
                            style={{ backgroundColor: 'var(--primary)' }}
                          />
                        )}
                        <span
                          className={isCurrent ? 'font-semibold' : 'font-medium'}
                          style={{
                            color: isFuture ? 'var(--on-surface-variant)' : 'var(--on-surface)',
                            opacity: isFuture ? 0.55 : 1,
                          }}
                        >
                          {STATUS_LABELS[step.status]}
                        </span>
                      </span>
                      <span
                        className="text-xs tabular-nums"
                        style={{
                          color: 'var(--on-surface-variant)',
                          opacity: isFuture ? 0.4 : 0.85,
                        }}
                      >
                        {formatEventTime(step.at)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>

            {/* Admin Single-Step Linear Update Section (No Confirmation Dialog) */}
            {isAdmin && (
              <div
                className="pt-4 space-y-3"
                style={{ borderTop: '1px solid var(--outline-variant)' }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">Update status</span>
                  <span style={{ color: 'var(--on-surface-variant)' }}>
                    Step {activeStepIdx + 1} of {CANONICAL_STATUSES.length}
                  </span>
                </div>

                <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
                  {CANONICAL_STATUSES.map((st, idx) => (
                    <span
                      key={st}
                      className="h-1 rounded-full transition-colors"
                      style={{
                        backgroundColor:
                          idx <= activeStepIdx ? 'var(--primary)' : 'var(--outline-variant)',
                        opacity: idx <= activeStepIdx ? 1 : 0.45,
                      }}
                    />
                  ))}
                </div>

                {nextStatus ? (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={handleAdvanceStatus}
                    className="w-full h-12 rounded-2xl text-sm font-semibold transition-opacity disabled:opacity-60 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--primary)',
                      color: 'var(--on-primary)',
                    }}
                  >
                    {updatingStatus ? 'Updating…' : `Mark as ${STATUS_LABELS[nextStatus]}`}
                  </button>
                ) : (
                  <p
                    className="flex items-center gap-2 text-xs"
                    style={{ color: 'var(--on-surface-variant)' }}
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Issue resolved — status timeline is permanently locked.
                  </p>
                )}

                {statusError && (
                  <p role="alert" className="text-xs" style={{ color: 'var(--error)' }}>
                    {statusError}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* Two-Sided Real-Time Conversation Section */}
          <section
            aria-labelledby="conversation-heading"
            className="rounded-3xl p-5 space-y-3.5"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2
                id="conversation-heading"
                className="text-xs font-semibold uppercase tracking-widest"
                style={{ color: 'var(--primary)' }}
              >
                Conversation
              </h2>
              <span className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                {replies.length > 0 ? `Public · ${replies.length}` : 'Public'}
              </span>
            </div>

            {/* Scrollable Chat Canvas on Desktop */}
            <div
              className="scroll-pane rounded-2xl p-3 sm:p-4 lg:max-h-[380px]"
              style={{ backgroundColor: 'var(--surface)' }}
            >
              {chatItems.length === 0 ? (
                <p
                  className="text-center text-xs py-6"
                  style={{ color: 'var(--on-surface-variant)' }}
                >
                  {isAdmin
                    ? 'Ask the reporter for details or post an update.'
                    : isReporter
                      ? 'Updates from admins appear here.'
                      : 'No replies yet.'}
                </p>
              ) : (
                <div className="space-y-1">
                  {hiddenCount > 0 && !showAllReplies && (
                    <div className="text-center pb-2">
                      <button
                        type="button"
                        onClick={() => setShowAllReplies(true)}
                        className="text-xs font-semibold cursor-pointer"
                        style={{ color: 'var(--primary)' }}
                      >
                        Show {hiddenCount} earlier messages
                      </button>
                    </div>
                  )}

                  {visibleChatItems.map((item) => {
                    const isOwnSender = Boolean(profile && item.reply.senderId === profile.id);
                    const initial = item.reply.senderName.trim()[0]?.toUpperCase() || '?';
                    return (
                      <div key={item.reply.id}>
                        {item.dayLabel && (
                          <div className="text-center py-2">
                            <span
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--on-surface-variant)', opacity: 0.75 }}
                            >
                              {item.dayLabel}
                            </span>
                          </div>
                        )}

                        <div
                          className={`flex items-end gap-2 ${item.isMine ? 'justify-end' : 'justify-start'} ${
                            item.showSender ? 'mt-2.5' : 'mt-0.5'
                          }`}
                        >
                          {!item.isMine && (
                            <div className="w-7 shrink-0">
                              {item.isGroupEnd && (
                                <span
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold"
                                  style={{
                                    backgroundColor: item.reply.isAdmin
                                      ? 'var(--primary-container)'
                                      : 'var(--secondary-container)',
                                    color: item.reply.isAdmin
                                      ? 'var(--on-primary-container)'
                                      : 'var(--on-secondary-container)',
                                  }}
                                >
                                  {initial}
                                </span>
                              )}
                            </div>
                          )}

                          <div
                            className={`flex flex-col max-w-[82%] ${item.isMine ? 'items-end' : 'items-start'}`}
                          >
                            {item.showSender && (
                              <div className="flex items-center gap-1 px-1 mb-1 text-[11px]">
                                <span className="font-medium" style={{ color: 'var(--on-surface-variant)' }}>
                                  {isOwnSender ? 'You' : item.reply.senderName}
                                </span>
                                {item.reply.isAdmin && (
                                  <span className="font-semibold" style={{ color: 'var(--primary)' }}>
                                    · Admin
                                  </span>
                                )}
                              </div>
                            )}

                            <div
                              className="px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap break-words"
                              style={{
                                backgroundColor: item.isMine
                                  ? 'var(--primary)'
                                  : 'var(--surface-high)',
                                color: item.isMine ? 'var(--on-primary)' : 'var(--on-surface)',
                                borderRadius: item.isMine
                                  ? `18px 18px ${item.isGroupEnd ? '4px' : '18px'} 18px`
                                  : `18px 18px 18px ${item.isGroupEnd ? '4px' : '18px'}`,
                              }}
                            >
                              {item.reply.message}
                            </div>

                            {item.isGroupEnd && (
                              <span
                                className="px-1 mt-1 text-[10px]"
                                style={{ color: 'var(--on-surface-variant)', opacity: 0.65 }}
                              >
                                {formatShortTime(item.reply.createdAt)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {replyError && (
              <p role="alert" className="text-xs" style={{ color: 'var(--error)' }}>
                {replyError}
              </p>
            )}

            {canReply ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendReply();
                }}
                className="flex items-end gap-2"
              >
                <label htmlFor="reply-composer" className="visually-hidden">
                  Reply message
                </label>
                <textarea
                  id="reply-composer"
                  name="reply"
                  rows={1}
                  maxLength={500}
                  value={draft}
                  disabled={sendingReply}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    if (replyError) setReplyError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      handleSendReply();
                    }
                  }}
                  placeholder={isAdmin ? 'Ask for details or reply…' : 'Write a reply…'}
                  className="flex-1 resize-none rounded-3xl px-4 py-2.5 text-sm outline-none max-h-28"
                  style={{
                    backgroundColor: 'var(--surface-high)',
                    color: 'var(--on-surface)',
                  }}
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sendingReply}
                  aria-label="Send reply"
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-45 cursor-pointer"
                  style={{
                    backgroundColor: draft.trim() ? 'var(--primary)' : 'var(--surface-highest)',
                    color: draft.trim() ? 'var(--on-primary)' : 'var(--on-surface-variant)',
                  }}
                >
                  <ArrowUp className="h-5 w-5" aria-hidden="true" />
                </button>
              </form>
            ) : (
              <p className="text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                Public thread between admins and the reporter.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
