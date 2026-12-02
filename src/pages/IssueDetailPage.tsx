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

const SHORT_STATUS_LABELS: Record<IssueStatus, string> = {
  Open: 'Open',
  Acknowledged: 'Ack',
  Assigned: 'Assigned',
  InProgress: 'Active',
  Resolved: 'Resolved',
  Reopened: 'Reopened',
};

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
  const activeStepTime = timeline[activeStepIdx]?.at ?? issue?.updatedAt ?? issue?.createdAt ?? null;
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
        className="h-full flex items-center justify-center py-16 text-sm"
        style={{ color: 'var(--on-surface-variant)' }}
      >
        Loading…
      </div>
    );
  }

  if (!issue) {
    return (
      <div
        className="max-w-xl mx-auto py-12 space-y-4"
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
        </div>
      </div>
    );
  }

  const reporterDisplay =
    resolvedReporterName ||
    (!isGenericReporterName(issue.authorName) ? issue.authorName : issue.authorUsername || 'Citizen');
  const isResolved = issue.status === 'Resolved';

  return (
    <div className="lg:h-dvh lg:w-full lg:max-w-[1600px] lg:mx-auto sm:p-4 xl:p-5">
      {/*
        Clean 16:9 Bento Grid (>= 1024px) — 2 spacious columns, zero cramped strips:
        - Left (7/12):  [Hero Cinema Photo (62%)]
                        [Description (50%) | Live Map (50%) (38%)]
        - Right (5/12): [Horizontal 5-Step Status Stepper + Admin CTA]
                        [Full-Height Real-Time Conversation (flex-1)]
      */}
      <div className="flex flex-col gap-4 lg:h-full lg:grid lg:grid-cols-12 lg:gap-4">
        {/* LEFT BENTO COLUMN (7 cols): Hero Photo + Bottom 2-Card Pair */}
        <div className="flex flex-col gap-4 min-w-0 lg:col-span-7 lg:h-full">
          {/* BENTO 1: Cinema Hero Photo */}
          <article className="relative overflow-hidden bg-black h-[320px] sm:h-[380px] sm:rounded-[28px] lg:h-auto lg:flex-[1.35] lg:min-h-0">
            {issue.photoUri ? (
              <img
                src={issue.photoUri}
                alt={issue.title}
                fetchPriority="high"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full flex items-center justify-center text-sm text-white/65">
                No photo
              </div>
            )}

            {/* Floating Glass Controls */}
            <div className="absolute top-0 inset-x-0 flex items-center justify-between p-4">
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
                aria-label="Go back"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/70 cursor-pointer"
              >
                <ArrowLeft className="h-5 w-5" aria-hidden="true" />
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLike}
                  aria-pressed={isLiked}
                  aria-label={isLiked ? 'Unlike issue' : 'Like issue'}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/70 cursor-pointer"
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
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/70 cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {/* Bottom Title Scrim */}
            <div
              className="absolute bottom-0 inset-x-0 p-5 pt-20"
              style={{
                background:
                  'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.42) 55%, transparent 100%)',
              }}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-md"
                  style={{
                    backgroundColor: isResolved
                      ? 'color-mix(in srgb, var(--positive-container) 92%, transparent)'
                      : 'rgba(255,255,255,0.18)',
                    color: isResolved ? 'var(--on-positive-container)' : '#ffffff',
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary-dark)' }}
                  />
                  {STATUS_LABELS[issue.status]}
                </span>
                <span className="text-xs font-medium text-white/80">
                  #{issue.ticketId} · {issue.category}
                </span>
              </div>
              <h1 className="text-xl xl:text-2xl font-semibold text-white leading-snug line-clamp-2">
                {issue.title}
              </h1>
            </div>
          </article>

          {/* BOTTOM PAIR: Equal 50/50 Bento Tiles (Description + Live Map) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-4 sm:px-0 lg:flex-[0.65] lg:min-h-0">
            {/* BENTO 2: Description & Reporter/Date */}
            <section
              aria-label="Description"
              className="rounded-[28px] p-5 flex flex-col justify-between gap-3 min-h-[160px] lg:min-h-0 lg:h-full"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <div className="scroll-pane flex-1 min-h-0">
                <p className="text-sm sm:text-[15px] leading-relaxed">
                  {issue.description || issue.title}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 shrink-0">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium"
                  style={{ backgroundColor: 'var(--surface-container)' }}
                >
                  <UserIcon className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <span className="truncate max-w-[140px]">{reporterDisplay}</span>
                </span>

                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium tabular-nums"
                  style={{ backgroundColor: 'var(--surface-container)' }}
                >
                  <Calendar className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  {formatDateOnly(issue.createdAt)}
                </span>
              </div>
            </section>

            {/* BENTO 3: Full-Bleed Live Google Map Tile */}
            <section
              aria-label="Location"
              className="relative rounded-[28px] overflow-hidden min-h-[190px] lg:min-h-0 lg:h-full"
              style={{
                backgroundColor: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
              }}
            >
              <MiniMapPreview lat={issue.latitude} lng={issue.longitude} />

              <Link
                to={`/map?lat=${issue.latitude}&lng=${issue.longitude}&ticket=${encodeURIComponent(issue.ticketId)}`}
                aria-label="Open issue on map"
                className="absolute inset-0 z-10 flex flex-col justify-between px-3 pt-3 pb-7"
              >
                <div className="flex justify-end">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold shadow-sm backdrop-blur-md"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--surface) 92%, transparent)',
                      color: 'var(--primary)',
                      border: '1px solid var(--outline-variant)',
                    }}
                  >
                    Map
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </span>
                </div>

                <div
                  className="flex items-center gap-2 rounded-2xl px-3 py-2 shadow-sm backdrop-blur-md"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--surface) 92%, transparent)',
                    border: '1px solid var(--outline-variant)',
                  }}
                >
                  <MapPin className="h-4 w-4 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <p className="text-xs font-medium truncate">
                    {issue.locationName || `${issue.latitude.toFixed(4)}, ${issue.longitude.toFixed(4)}`}
                  </p>
                </div>
              </Link>
            </section>
          </div>
        </div>

        {/* RIGHT BENTO COLUMN (5 cols): Horizontal Status Stepper + Full-Height Conversation */}
        <div className="flex flex-col gap-4 px-4 sm:px-0 min-w-0 lg:col-span-5 lg:h-full">
          {/* BENTO 4: Sleek Horizontal 5-Step Status Card */}
          <section
            aria-labelledby="status-heading"
            className="rounded-[28px] p-4 sm:p-5 space-y-4 shrink-0"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${isResolved ? '' : 'animate-pulse-dot'}`}
                  style={{ backgroundColor: isResolved ? 'var(--positive)' : 'var(--primary)' }}
                />
                <h2 id="status-heading" className="text-sm font-semibold">
                  {STATUS_LABELS[issue.status]}
                </h2>
              </div>
              <span className="text-xs tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                {formatEventTime(activeStepTime)}
              </span>
            </div>

            {/* Horizontal Connected 5-Step Progress Track */}
            <ol className="grid grid-cols-5 gap-1.5" aria-label="Status timeline">
              {timeline.map((step, idx) => {
                const done = idx <= activeStepIdx;
                const current = idx === activeStepIdx;
                const resolvedStep = step.status === 'Resolved' && done;
                return (
                  <li key={step.status} className="flex flex-col items-center gap-1.5 min-w-0">
                    <span
                      className="w-full h-1.5 rounded-full transition-colors"
                      style={{
                        backgroundColor: resolvedStep
                          ? 'var(--positive)'
                          : done
                            ? 'var(--primary)'
                            : 'var(--surface-highest)',
                      }}
                    />
                    <span
                      className={`text-[11px] truncate max-w-full ${current ? 'font-semibold' : 'font-medium'}`}
                      style={{
                        color: done ? 'var(--on-surface)' : 'var(--on-surface-variant)',
                        opacity: done ? 1 : 0.5,
                      }}
                      title={`${STATUS_LABELS[step.status]} · ${formatEventTime(step.at)}`}
                    >
                      {SHORT_STATUS_LABELS[step.status]}
                    </span>
                  </li>
                );
              })}
            </ol>

            {/* Admin Single-Tap Progression Button */}
            {isAdmin && (
              <div>
                {nextStatus ? (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={handleAdvanceStatus}
                    className="w-full h-11 rounded-2xl text-sm font-semibold transition-opacity disabled:opacity-60 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--primary)',
                      color: 'var(--on-primary)',
                    }}
                  >
                    {updatingStatus ? 'Updating…' : `Mark as ${STATUS_LABELS[nextStatus]}`}
                  </button>
                ) : (
                  <p
                    className="flex items-center justify-center gap-1.5 rounded-2xl py-2 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--surface-container)',
                      color: 'var(--on-surface-variant)',
                    }}
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Resolved · Locked</span>
                  </p>
                )}

                {statusError && (
                  <p role="alert" className="text-xs mt-2" style={{ color: 'var(--error)' }}>
                    {statusError}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* BENTO 5: Spacious Real-Time Conversation (Fills Remaining Height) */}
          <section
            aria-labelledby="conversation-heading"
            className="rounded-[28px] p-4 sm:p-5 flex flex-col gap-3 min-h-[340px] lg:min-h-0 lg:flex-1"
            style={{
              backgroundColor: 'var(--surface-low)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            <div className="flex items-center justify-between shrink-0">
              <h2 id="conversation-heading" className="text-sm font-semibold">
                Conversation
              </h2>
              <span className="text-xs tabular-nums" style={{ color: 'var(--on-surface-variant)' }}>
                {replies.length}
              </span>
            </div>

            <div
              className="scroll-pane flex-1 min-h-0 rounded-2xl p-3.5"
              style={{ backgroundColor: 'var(--surface)' }}
            >
              {chatItems.length === 0 ? (
                <div className="h-full flex items-center justify-center py-8">
                  <p className="text-center text-xs" style={{ color: 'var(--on-surface-variant)' }}>
                    {isAdmin
                      ? 'Ask the reporter for details or post an update.'
                      : isReporter
                        ? 'Admin updates appear here.'
                        : 'No replies yet.'}
                  </p>
                </div>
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
                        Show {hiddenCount} earlier
                      </button>
                    </div>
                  )}

                  {visibleChatItems.map((item) => {
                    const isOwnSender = Boolean(profile && item.reply.senderId === profile.id);
                    const initial = item.reply.senderName.trim()[0]?.toUpperCase() || '?';
                    return (
                      <div key={item.reply.id}>
                        {item.dayLabel && (
                          <div className="text-center py-1.5">
                            <span
                              className="text-[11px] font-medium"
                              style={{ color: 'var(--on-surface-variant)', opacity: 0.7 }}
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
                            className={`flex flex-col max-w-[80%] ${item.isMine ? 'items-end' : 'items-start'}`}
                          >
                            {item.showSender && (
                              <div className="flex items-center gap-1 px-1 mb-0.5 text-[11px]">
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
                                className="px-1 mt-0.5 text-[10px]"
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
              <p role="alert" className="text-xs shrink-0" style={{ color: 'var(--error)' }}>
                {replyError}
              </p>
            )}

            {canReply ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendReply();
                }}
                className="flex items-end gap-2 shrink-0"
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
                  placeholder={isAdmin ? 'Reply…' : 'Write a reply…'}
                  className="flex-1 resize-none rounded-full px-4 py-2.5 text-sm outline-none max-h-24"
                  style={{
                    backgroundColor: 'var(--surface-high)',
                    color: 'var(--on-surface)',
                  }}
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sendingReply}
                  aria-label="Send reply"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-45 cursor-pointer"
                  style={{
                    backgroundColor: draft.trim() ? 'var(--primary)' : 'var(--surface-highest)',
                    color: draft.trim() ? 'var(--on-primary)' : 'var(--on-surface-variant)',
                  }}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            ) : (
              <p className="text-xs shrink-0" style={{ color: 'var(--on-surface-variant)' }}>
                Public thread between admins and reporter.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
